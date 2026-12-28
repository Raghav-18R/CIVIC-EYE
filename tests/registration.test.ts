import { expect, it, vi } from "vitest";
import { checkDeployment } from "../server/production";
import { geometryIssue } from "../server/registration";
import { inspectViews } from "../server/alignment";
import { policy, illustrationChange } from "../server/intelligence";
it("measures diagram openings and rejects reversed repairs", async () => {
  const img = (n: string) => "data/fixtures/" + n + ".png";
  for (const [file, expected] of [
    ["partial", "PARTIALLY_RESOLVED"],
    ["repaired", "RESOLVED"],
    ["unchanged", "UNRESOLVED"],
  ]) {
    expect(
      (await illustrationChange(img("original"), img(file)))?.outcome,
    ).toBe(expected);
    if (file !== "unchanged")
      expect(await illustrationChange(img(file), img("original"))).toBeNull();
  }
});
it("requires landmarks that remain visible to the provider", async () => {
  const a = ["data/fixtures/original.png"],
    b = ["data/fixtures/repaired.png"];
  for (const visible of [
    null,
    { ...pose, inliers: 6 },
    { ...pose, spread: 0.003 },
  ]) {
    const v = await inspectViews(a, b, [[{ ...pose, visible }]], [a, b]);
    expect(v.issue).toContain("privacy masking");
  }
  expect(
    (await inspectViews(a, b, [[{ ...pose, visible: pose }]], [a, b])).issue,
  ).toBeNull();
});
it("withholds uncertain repair recommendations on perspective matches", () => {
  const v = {
    sameSite: true,
    originalDefectVisible: true,
    fullAreaVisible: true,
    repairState: "COMPLETE",
    comparable: true,
    outcome: "RESOLVED",
    uncertainty: "medium",
    rationale: "Visible patch",
    limitations: "Different distance",
  } as const;
  expect(policy(v)).toBe("INCONCLUSIVE");
  expect(policy({ ...v, uncertainty: "low" })).toBe("RESOLVED");
  expect(policy({ ...v, uncertainty: "low", sameSite: false })).toBe(
    "INCONCLUSIVE",
  );
  expect(
    policy({ ...v, outcome: "UNRESOLVED", repairState: "UNCHANGED" }),
  ).toBe("UNRESOLVED");
});
const pose = {
  inliers: 42,
  rotation: 8,
  scale: 1.2,
  ratio: 0.7,
  spread: 0.29,
  contrast: 130,
  light: 65,
};
it.each([
  { originalDefectVisible: false },
  { fullAreaVisible: false },
  { repairState: "PARTIAL" as const },
  { repairState: "UNCHANGED" as const },
  { repairState: "UNCLEAR" as const },
  { comparable: false },
  { uncertainty: "medium" as const },
])(
  "rejects a positive recommendation with contradictory evidence %o",
  (patch) => {
    expect(
      policy({
        originalDefectVisible: true,
        fullAreaVisible: true,
        repairState: "COMPLETE",
        sameSite: true,
        comparable: true,
        uncertainty: "low",
        outcome: "RESOLVED",
        rationale: "Apparently patched",
        limitations: "Assessment only",
        ...patch,
      }),
    ).toBe("INCONCLUSIVE");
  },
);
it("requires forward and normalized reverse agreement for sparse perspective matches", () => {
  const learned = { ...pose, inliers: 13, spread: 0.025, ratio: 0.22 };
  const weak = { ...pose, inliers: 0 };
  expect(geometryIssue({ ...weak, learned })).toBeTruthy();
  const confirmed = { ...learned, perspectiveConfirmed: true };
  expect(geometryIssue({ ...weak, learned: confirmed })).toBeNull();
  for (const change of [
    { inliers: 11 },
    { rotation: 26 },
    { scale: 3 },
    { ratio: 0.17 },
    { spread: 0.01 },
  ])
    expect(
      geometryIssue({ ...weak, learned: { ...confirmed, ...change } }),
    ).toBeTruthy();
});
it("requires perspective confirmation for wider views and enforces bounds", () => {
  const weak = { ...pose, inliers: 0 };
  const wide = { ...pose, scale: 0.49 };
  expect(geometryIssue({ ...weak, learned: wide })).toBeTruthy();
  expect(
    geometryIssue({ ...weak, learned: { ...wide, zoomConfirmed: true } }),
  ).toBeNull();
  for (const change of [
    { rotation: 36 },
    { scale: 0.28 },
    { ratio: 0.15 },
    { spread: 0.003 },
  ])
    expect(
      geometryIssue({
        ...weak,
        learned: { ...wide, zoomConfirmed: true, ...change },
      }),
    ).toBeTruthy();
});
it("requires adequate exposure, distributed landmarks and bounded motion", () => {
  expect(geometryIssue(pose)).toBeNull();
  for (const change of [
    { rotation: 42 },
    { scale: 0.23 },
    { inliers: 4 },
    { spread: 0.003 },
    { contrast: 6 },
  ])
    expect(geometryIssue({ ...pose, ...change })).toBeTruthy();
  expect(geometryIssue({ ...pose, inliers: 0, learned: pose })).toBeNull();
});
it("withholds decisions on copied photos and unavailable registration", async () => {
  const a = ["data/fixtures/original.png"],
    b = ["data/fixtures/repaired.png"];
  expect(
    (await inspectViews(a, b, [[{ ...pose, copy: true }]])).issue,
  ).toContain("copy");
  vi.stubEnv("CIVIC_PYTHON", "unavailable-civic-python");
  try {
    expect((await inspectViews(a, b)).issue).toContain("unavailable");
  } finally {
    vi.unstubAllEnvs();
  }
});
it("rejects unsafe production configuration", () => {
  const env = {
    NODE_ENV: "production",
    JWT_SECRET: "x".repeat(48),
    WEB_ORIGIN: "https://civic.example",
    DATABASE_URL: "mysql://localhost/civic",
  };
  expect(() => checkDeployment(env)).not.toThrow();
  for (const patch of [
    { DEMO_MODE: "true" },
    { JWT_SECRET: "short" },
    { TRUSTED_PROXY: "0.0.0.0/0" },
    { RESET_FROM_EMAIL: "onboarding@resend.dev" },
    { AI_FALLBACK_ENABLED: "true" },
    { DRAFT_HOURS: "bad" },
    {
      AI_FALLBACK_ENABLED: "true",
      GROQ_BASE_URL: "http://invalid",
      GROQ_API_KEY: "key",
      AI_API_KEY: "key",
      AI_BASE_URL: "https://example.org",
      AI_VISION_MODEL: "example",
    },
    { WEB_ORIGIN: "http://localhost" },
    { DATABASE_URL: "mysql://localhost/example_test" },
    { AI_API_KEY: "example", AI_BASE_URL: "http://invalid" },
  ])
    expect(() => checkDeployment({ ...env, ...patch })).toThrow();
});
