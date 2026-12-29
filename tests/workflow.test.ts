import "dotenv/config";
import { it, expect, afterAll, vi } from "vitest";
import sharp from "sharp";
import { alignment } from "../server/alignment";
import { randomUUID } from "node:crypto";
import { policy, match, compare } from "../server/intelligence";
const url = new URL(
  process.env.TEST_DATABASE_URL || process.env.DATABASE_URL + "_test",
);
if (
  !url.pathname.endsWith("_test") ||
  !["127.0.0.1", "localhost"].includes(url.hostname)
)
  throw Error("Use a local _test database");
process.env.DATABASE_URL = url.href;
process.env.AI_API_KEY = "";
const { app, db } = await import("../server/app");
const server = app.listen(0, "127.0.0.1");
afterAll(async () => {
  server.close();
  await db.$disconnect();
});
async function req(path: string, token = "", data?: unknown, code = 200) {
  const multipart = data instanceof FormData;
  const r = await fetch(
    "http://127.0.0.1:" + (server.address() as any).port + "/api" + path,
    {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        ...(!multipart ? { "Content-Type": "application/json" } : {}),
      },
      body: multipart ? data : JSON.stringify(data),
    },
  );
  const body = r.headers.get("content-type")?.includes("json")
    ? await r.json()
    : null;
  expect(r.status, JSON.stringify(body)).toBe(code);
  return body;
}
async function account(reviewer = false) {
  const fields = {
    name: "Test",
    email: randomUUID() + "@example.org",
    password: randomUUID(),
  };
  const u = await req("/auth/register", "", fields, 201);
  if (reviewer)
    await db.user.update({ where: { id: u.id }, data: { role: "REVIEWER" } });
  return (await req("/auth/login", "", fields)).token;
}
async function upload(token: string, color: string) {
  const form = new FormData();
  const b = color
    ? await sharp({
        create: { width: 128, height: 128, channels: 3, background: color },
      })
        .png()
        .toBuffer()
    : Buffer.from("invalid");
  form.append(
    "file",
    new Blob([new Uint8Array(b)], { type: "image/png" }),
    "photo.png",
  );
  return (await req("/evidence", token, form, color ? 201 : 400)).id;
}
it("blocks public registration during private launch checks", async () => {
  vi.stubEnv("REGISTRATION_INVITE", randomUUID());
  try {
    await req("/auth/register", "", {}, 503);
  } finally {
    vi.unstubAllEnvs();
  }
});
it("checks privacy, grouping, human override, status propagation, challenge and revocation", async () => {
  const a = await account(),
    b = await account(),
    r = await account(true);
  await req("/incidents", a, undefined, 403);
  expect((await req("/health")).routing.routes).toBeUndefined();
  await req("/admin/health", a, undefined, 403);
  expect((await req("/admin/health", r)).routing.routes.primary).toBeDefined();
  await req("/reports", "", undefined, 401);
  await req("/reports", a, {}, 400);
  await upload(a, "");
  const photo = await upload(a, "red");
  await req("/evidence/" + photo, b, undefined, 403);
  const data = {
    title: "Broken lane",
    category: "POTHOLE",
    description: "Large crater on road",
    latitude: Math.random() * 50,
    longitude: 2,
    priority: 2,
    evidence: [photo],
  };
  const first = await req("/reports", a, data, 201);
  await req("/reports/" + first.report.id, b, undefined, 404);
  const path = "/incidents/" + first.incidentId;
  const amend = (token: string) =>
    fetch(
      "http://127.0.0.1:" +
        (server.address() as any).port +
        "/api/reports/" +
        first.report.id,
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: "Updated title" }),
      },
    );
  expect((await amend(b)).status).toBe(404);
  expect((await amend(a)).status).toBe(200);
  expect((await req(path, r)).title).toBe("Updated title");
  await req(path + "/status", r, {
    status: "REQUEST_EVIDENCE",
    note: "Show the curb",
  });
  expect(
    (await req("/reports/" + first.report.id, a)).links[0].incident.history.at(
      -1,
    ).note,
  ).toContain("Evidence requested");
  expect((await amend(a)).status).toBe(409);
  const others = [];
  for (const who of [b, await account(), await account()]) {
    const other = await req(
      "/reports",
      who,
      { ...data, evidence: [await upload(who, "yellow")] },
      201,
    );
    others.push(other.report.id);
  }
  expect((await req(path + "/duplicates", r)).length).toBe(3);
  for (const reportId of others)
    await req(path + "/links", r, { reportId, action: "link" });
  await req(path + "/links", r, { reportId: others[2], action: "unlink" });
  await req(
    path + "/status",
    r,
    { status: "RESOLVED_VERIFIED", note: "No bypass" },
    400,
  );
  await req(path + "/status", r, {
    status: "IN_PROGRESS",
    note: "Started work",
  });
  await req(path + "/verify", r, { evidence: [await upload(r, "red")] }, 400);
  const evidence = [await upload(r, "green")];
  const v = await req(path + "/verify", r, { evidence });
  expect(v.outcome).toBe("INCONCLUSIVE");
  expect(v.limitations).toContain("Manual review only");
  const choice = {
    outcome: "RESOLVED",
    rationale: "Manual fixture comparison",
    verificationId: v.id,
    comparable: true,
  };
  await req(path + "/verification/decision", a, choice, 403);
  await req(
    path + "/verification/decision",
    r,
    { ...choice, comparable: false },
    400,
  );
  await req(path + "/verification/decision", r, choice);
  await req(path + "/verification/decision", r, choice, 409);
  expect((await req(path, r)).verifications[0].reviewState).toBe("OVERRIDDEN");
  expect((await req("/reports/" + others[0], b)).status).toBe(
    "RESOLVED_VERIFIED",
  );
  await req("/reports/" + others[0] + "/follow-up", b, {
    evidence: [await upload(b, "blue")],
    challenge: true,
    note: "Still broken",
  });
  expect((await req(path, r)).status).toBe("RESOLUTION_DISPUTED");
  await req("/auth/logout", a, {});
  await req("/reports", a, undefined, 401);
}, 60000);
it("measures duplicate ranking on small labeled pairs", () => {
  const p = {
    latitude: 40,
    longitude: 3,
    description: "large road crater",
    createdAt: new Date(),
    category: "POTHOLE",
    evidence: [],
  };
  const cases = [
    { latitude: 40.0001 },
    { latitude: 40.0002 },
    { latitude: 40.0003 },
    { latitude: 41 },
    { category: "WASTE" },
    { createdAt: new Date(0) },
  ];
  const found = cases
    .map((d, i) => (match(p, { ...p, ...d }) ? i : -1))
    .filter((i) => i >= 0);
  const tp = found.filter((i) => i < 3).length;
  console.log({ precision: tp / found.length, recall: tp / 3 });
  expect(found).toEqual([0, 1, 2]);
});
it("gates simulated findings across six labeled scenarios", () => {
  const cases = [
    "RESOLVED",
    "PARTIALLY_RESOLVED",
    "UNRESOLVED",
    "INCONCLUSIVE",
    "INCONCLUSIVE",
    "INCONCLUSIVE",
  ] as const;
  const results = cases.map((outcome, i) =>
    policy({
      outcome: i > 2 ? "RESOLVED" : outcome,
      sameSite: i !== 5,
      originalDefectVisible: true,
      fullAreaVisible: true,
      repairState: i === 1 ? "PARTIAL" : i === 2 ? "UNCHANGED" : "COMPLETE",
      comparable: i !== 3,
      uncertainty: i === 4 ? "high" : "low",
      rationale: "test",
      limitations: "test",
    }),
  );
  console.log(
    "Policy-only false resolution rate",
    results.slice(1).filter((x) => x === "RESOLVED").length / 5,
  );
  expect(results).toEqual(cases);
});
it("sends the actual paired image bytes and validates provider output", async () => {
  const a = await account();
  const first = await upload(a, "black"),
    last = await upload(a, "white");
  const find = (id: string) =>
    db.evidenceAsset.findUniqueOrThrow({ where: { id } });
  const before = [await find(first)],
    after = [await find(last)];
  vi.stubEnv("AI_API_KEY", "unit-test");
  vi.stubEnv("AI_BASE_URL", "https://provider.invalid");
  vi.stubEnv("AI_VISION_MODEL", "mock");
  const reply = {
    sameSite: true,
    originalDefectVisible: true,
    fullAreaVisible: true,
    repairState: "COMPLETE",
    comparable: true,
    outcome: "UNRESOLVED",
    uncertainty: "medium",
    rationale: "Test observation",
    limitations: "Fixture only",
  };
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        model: "fixture-v1",
        choices: [{ message: { content: JSON.stringify(reply) } }],
      }),
    )
    .mockResolvedValueOnce(Response.json({ choices: [] }));
  try {
    const blocked = await compare(before, after, "POTHOLE");
    expect(blocked.modelVersion).toBe("none");
    expect(blocked.outcome).toBe("INCONCLUSIVE");
    expect(blocked.limitations).toContain("Too few clear edges");
    expect(spy).not.toHaveBeenCalled();
    const { resolve } = await import("node:path");
    before[0].path = resolve("data/fixtures/original.png");
    after[0].path = resolve("data/fixtures/repaired.png");
    const response = await compare(before, after, "POTHOLE");
    expect(response.modelVersion).toBe("fixture-v1");
    expect(response.outcome).toBe("INCONCLUSIVE");
    const parts = JSON.parse(String(spy.mock.calls[0][1]?.body)).messages[1]
      .content;
    expect(parts[1].image_url.url).toMatch(/^data:image\/jpeg;base64,/);
    expect(parts[1].image_url.url).not.toBe(parts[2].image_url.url);
    expect((await compare(before, after, "POTHOLE")).outcome).toBe(
      "INCONCLUSIVE",
    );
  } finally {
    spy.mockRestore();
    vi.unstubAllEnvs();
  }
}, 30000);
it("checks framing, landmark conflicts, poor quality and true repair controls from pixels", async () => {
  const fixture = (name: string) => "data/fixtures/" + name + ".png";
  for (const name of ["angle", "poor", "elsewhere"])
    expect(
      await alignment([fixture("original")], [fixture(name)]),
    ).toBeTruthy();
  for (const name of ["unchanged", "partial", "repaired"])
    expect(await alignment([fixture("original")], [fixture(name)])).toBeNull();
  expect(
    await alignment(
      [fixture("original")],
      [fixture("repaired"), fixture("elsewhere")],
    ),
  ).toBeTruthy();
}, 150000);
it("submits Gemini media with an explicit schema and safely handles quota exhaustion", async () => {
  const a = await account();
  const photo = await db.evidenceAsset.findUniqueOrThrow({
    where: { id: await upload(a, "orange") },
  });
  const { classify, visionStatus } = await import("../server/intelligence");
  vi.stubEnv(
    "AI_BASE_URL",
    "https://generativelanguage.googleapis.com/v1beta/openai",
  );
  vi.stubEnv("AI_API_KEY", "placeholder");
  vi.stubEnv("AI_VISION_MODEL", "gemini-test");
  const result = {
    summary: "Synthetic incident",
    category: "OTHER",
    observations: "Fixture",
    transcript: "A cyclist swerved.",
    missing: [],
    uncertainty: "high",
    hazard: false,
  };
  const spy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        modelVersion: "served-version",
        candidates: [
          { content: { parts: [{ text: JSON.stringify(result) }] } },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(
      Response.json(
        {
          error: {
            details: [
              {
                violations: [
                  {
                    quotaId:
                      "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
                  },
                ],
              },
            ],
          },
        },
        { status: 429 },
      ),
    );
  try {
    const value = await classify("Test fixture", [
      photo,
      { ...photo, mimeType: "video/webm" },
      { ...photo, mimeType: "audio/wav" },
    ]);
    expect(value.modelVersion).toBe("served-version");
    expect(value.result.transcript).toBe("A cyclist swerved.");
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent",
    );
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseJsonSchema.required).toContain(
      "category",
    );
    expect(
      body.contents[0].parts.slice(0, 3).map((p: any) => p.inlineData.mimeType),
    ).toEqual(["image/jpeg", "video/webm", "audio/wav"]);
    expect((await compare([photo], [photo], "OTHER")).outcome).toBe(
      "INCONCLUSIVE",
    );
    expect(spy).toHaveBeenCalledTimes(1);
    const { resolve } = await import("node:path");
    const original = { ...photo, path: resolve("data/fixtures/original.png") };
    const repaired = { ...photo, path: resolve("data/fixtures/repaired.png") };
    const v = await compare([original], [repaired], "OTHER");
    expect(v.outcome).toBe("INCONCLUSIVE");
    expect(visionStatus.lastError).toBe("Provider HTTP 429");
    expect(spy).toHaveBeenCalledTimes(2);
    const { routes } = await import("../server/routing");
    routes.primary.retryAt = 0;
    const daily = await compare([original], [repaired], "OTHER");
    expect(daily.outcome).toBe("INCONCLUSIVE");
    expect(daily.limitations).toBe("Daily AI quota reached");
    expect((await compare([photo], [photo], "OTHER", false)).modelVersion).toBe(
      "none",
    );
    expect(spy).toHaveBeenCalledTimes(3);
  } finally {
    spy.mockRestore();
    vi.unstubAllEnvs();
  }
}, 30000);
