import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { routes, resetTime, backupReady } from "../server/routing";
import { batches } from "../server/groq";
import { classify, compare } from "../server/intelligence";
import type { EvidenceAsset } from "@prisma/client";
import { resolve } from "node:path";

const fresh = structuredClone(routes);
it("never sends a comparison when a privacy mask obscures the view", async () => {
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(Error("unexpected upload"));
  const { default: sharp } = await import("sharp");
  const { mkdtemp, unlink, rmdir } = await import("node:fs/promises");
  const dir = await mkdtemp(resolve("data", "mask-test-"));
  const path = resolve(dir, "covered.png");
  try {
    await sharp({
      create: { width: 100, height: 100, channels: 3, background: "#5c5c5c" },
    })
      .png()
      .toFile(path);
    const view = { path, mimeType: "image/png" } as EvidenceAsset;
    const result = await compare([view], [view], "DRAIN", true, true, {
      before: [path],
      after: [path],
    });
    expect(result.outcome).toBe("INCONCLUSIVE");
    expect(result.limitations).toContain("Privacy masks");
    await sharp({
      create: { width: 100, height: 100, channels: 3, background: "#eeeeee" },
    })
      .composite([
        {
          input: {
            create: {
              width: 36,
              height: 36,
              channels: 3,
              background: "#5c5c5c",
            },
          },
          left: 32,
          top: 32,
        },
      ])
      .png()
      .toFile(path);
    const hidden = await compare([view], [view], "DRAIN", true, true, {
      before: [path],
      after: [path],
    });
    expect(hidden.limitations).toContain("central region");
    expect(spy).not.toHaveBeenCalled();
  } finally {
    await unlink(path);
    await rmdir(dir);
  }
});
const img = (name: string) =>
  ({
    mimeType: "image/png",
    path: resolve("data/fixtures/" + name + ".png"),
  }) as EvidenceAsset;
const assessment = {
  category: "POTHOLE",
  summary: "Road damage",
  observations: "Surface defect",
  missing: [],
  uncertainty: "medium",
  hazard: false,
  transcript: "",
};
const groq = (content: any = assessment) =>
  Response.json(
    {
      model: "backup-model",
      choices: [{ message: { content: JSON.stringify(content) } }],
    },
    { headers: { "x-ratelimit-remaining-requests": "70" } },
  );
const primary = () =>
  Response.json({
    modelVersion: "primary-model",
    candidates: [
      { content: { parts: [{ text: JSON.stringify(assessment) }] } },
    ],
  });
const daily = () =>
  Response.json(
    {
      error: {
        details: [
          { violations: [{ quotaId: "GenerateRequestsPerDayPerProject" }] },
        ],
      },
    },
    { status: 429 },
  );
beforeEach(() => {
  Object.assign(routes, structuredClone(fresh));
  for (const [k, v] of Object.entries({
    AI_API_KEY: "primary-key",
    AI_VISION_MODEL: "gemini-test",
    AI_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai",
    GROQ_API_KEY: "backup-key",
    GROQ_BASE_URL: "https://api.groq.com/openai/v1",
    AI_FALLBACK_ENABLED: "true",
  }))
    vi.stubEnv(k, v);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
it("retries a transport failure once without sharing with a non-approved backup", async () => {
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(primary());
  expect((await classify("Test", [img("original")], false)).provider).toBe(
    "gemini",
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[0][0]).toEqual(fetcher.mock.calls[1][0]);
});
it("routes a daily limit, skips repeated attempts, and resumes Gemini at Pacific midnight", async () => {
  let time = Date.parse("2026-12-23T22:00:00Z");
  vi.spyOn(Date, "now").mockImplementation(() => time);
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(daily())
    .mockResolvedValueOnce(groq())
    .mockResolvedValueOnce(groq())
    .mockResolvedValueOnce(primary());
  const analyze = () =>
    classify("Pothole near a gate", [img("original")], true);
  expect((await analyze()).provider).toBe("groq");
  expect(routes.primary.retryAt).toBe(Date.parse("2026-12-24T08:00:00Z"));
  expect(resetTime(Date.parse("2026-06-22T23:00Z"))).toBe(
    Date.parse("2026-06-23T07:00Z"),
  );
  expect((await analyze()).provider).toBe("groq");
  expect(routes.primary.calls).toBe(1);
  expect(routes.groq.remainingRequests).toBe(70);
  time = routes.primary.retryAt + 5;
  expect((await analyze()).provider).toBe("gemini");
  expect(routes.primary.retryAt).toBe(0);
  for (const [url, init] of fetcher.mock.calls) {
    const headers = JSON.stringify(init?.headers);
    expect(headers).not.toContain(
      String(url).includes("groq.com") ? "primary-key" : "backup-key",
    );
  }
});
it.each([503, 502, 504, 429])("switches on HTTP %s", async (status) => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response(null, { status }))
    .mockResolvedValueOnce(groq());
  expect(
    (await classify("Road damage", [img("original")], true)).provider,
  ).toBe("groq");
});
it("does not disclose evidence without consent, when disabled or on blocked responses", async () => {
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(daily());
  await expect(
    classify("Road damage", [img("original")], true),
  ).rejects.toThrow("403");
  await expect(classify("Road damage", [img("original")])).rejects.toThrow(
    "Daily",
  );
  vi.stubEnv("AI_FALLBACK_ENABLED", "false");
  await expect(
    classify("Road damage", [img("original")], true),
  ).rejects.toThrow("Daily");
  vi.stubEnv("AI_FALLBACK_ENABLED", "true");
  vi.stubEnv("GROQ_BASE_URL", "https://example.invalid");
  expect(backupReady()).toBe(false);
  expect(spy).toHaveBeenCalledTimes(2);
});
it("falls back on timeout, fails closed if both providers are down", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  const v = await compare(
    [img("original")],
    [img("repaired")],
    "POTHOLE",
    true,
    true,
  );
  expect(v.outcome).toBe("INCONCLUSIVE");
  expect(v.modelVersion).toBe("none");
  expect(routes.groq.calls).toBe(1);
});
it.each([
  ["partial", "FIRST_PARTIAL", "PARTIALLY_RESOLVED"],
  ["partial", "SECOND_PARTIAL", "INCONCLUSIVE"],
  ["repaired", "FIRST", "INCONCLUSIVE"],
])(
  "checks medium uncertainty for %s and %s",
  async (name, intact, expected) => {
    const partial = name === "partial";
    const finding = {
      sameSite: true,
      comparable: true,
      originalDefectVisible: true,
      fullAreaVisible: true,
      repairState: partial ? "PARTIAL" : "COMPLETE",
      outcome: partial ? "PARTIALLY_RESOLVED" : "RESOLVED",
      uncertainty: "low",
      rationale: "Fixture observation",
      limitations: "Synthetic",
    };
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(daily())
      .mockResolvedValueOnce(groq(finding))
      .mockResolvedValueOnce(
        groq({ intact, uncertainty: "medium", rationale: "Fixture order" }),
      );
    const result = await compare(
      [img("original")],
      [img(name)],
      "POTHOLE",
      true,
      true,
    );
    expect(result.outcome).toBe(expected);
    if (expected === "PARTIALLY_RESOLVED")
      expect(result.confidenceLabel).toContain("medium");
  },
);
it("covers every repair pair and rejects conflicting outcomes", async () => {
  expect(batches([4, 5, 1, 2, 3], 2)).toEqual(
    [1, 2, 3].map((i) => ({ images: [4, 5, i], count: 2 })),
  );
  expect(batches([1, 2, 3, 4, 5], 3).map((g) => g.images)).toEqual([
    [1, 4, 5],
    [2, 4, 5],
    [3, 4, 5],
  ]);
  expect(batches([1, 2, 3, 4, 5], 0).map((g) => g.images)).toEqual([
    [1, 2, 3],
    [4, 5],
  ]);
  const f = {
    sameSite: true,
    originalDefectVisible: true,
    fullAreaVisible: true,
    repairState: "COMPLETE",
    comparable: true,
    uncertainty: "low",
    rationale: "Test observation",
    limitations: "Test only",
  };
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(daily())
    .mockResolvedValueOnce(groq({ ...f, outcome: "RESOLVED" }))
    .mockResolvedValueOnce(groq({ ...f, outcome: "UNRESOLVED" }));
  const a = img("original");
  const v = await compare([a, a, a], [img("repaired")], "POTHOLE", true, true);
  expect(v.outcome).toBe("INCONCLUSIVE");
  expect(v.modelVersion).toBe("groq/backup-model");
});
it.each(["unchanged", "partial"])(
  "blocks false resolutions on %s evidence",
  async (name) => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(daily())
      .mockResolvedValueOnce(
        groq({
          sameSite: true,
          originalDefectVisible: true,
          fullAreaVisible: true,
          repairState: "COMPLETE",
          comparable: true,
          uncertainty: "low",
          rationale: "Surface looks repaired",
          limitations: "Test only",
          outcome: "RESOLVED",
        }),
      );
    const v = await compare(
      [img("original")],
      [img(name)],
      "POTHOLE",
      true,
      true,
    );
    expect(v.modelVersion).toBe("groq/backup-model");
    expect(v.outcome).toBe("INCONCLUSIVE");
  },
);
