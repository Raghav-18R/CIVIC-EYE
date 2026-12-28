// Offline regression through the real worker with an intentionally optimistic provider stub.
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import type { EvidenceAsset } from "@prisma/client";
import { compare } from "../server/intelligence";
Object.assign(process.env, {
  AI_API_KEY: "offline",
  AI_BASE_URL: "https://example.invalid/v1",
  AI_VISION_MODEL: "local-test",
});
let uncertainty = "medium";
let intact = "SECOND";
let partial = false;
globalThis.fetch = async (_, init) =>
  Response.json({
    model: "local-test",
    choices: [
      {
        message: {
          content: JSON.stringify(
            String(init?.body).includes("Chronology unknown")
              ? { intact, uncertainty, rationale: "Blind check" }
              : {
                  outcome: partial ? "PARTIALLY_RESOLVED" : "RESOLVED",
                  comparable: true,
                  sameSite: true,
                  originalDefectVisible: true,
                  fullAreaVisible: true,
                  repairState: partial ? "PARTIAL" : "COMPLETE",
                  rationale: "Optimistic test response",
                  limitations: "Test only",
                  uncertainty,
                },
          ),
        },
      },
    ],
  });
const img = (id: string, k: string) =>
  ({
    path: resolve("data/repairs/2026-" + id + "-" + k + ".jpg"),
    mimeType: "image/jpeg",
  }) as EvidenceAsset;
async function check(a: string, b: string) {
  const v = await compare([img(a, "a")], [img(b, "b")], "DRAIN");
  assert.equal(v.modelVersion, a === b ? "local-test" : "none");
  return v;
}
const first = await check("8LE47P", "8LE47P");
assert.equal(first.outcome, "INCONCLUSIVE");
assert.match(first.limitations, /Uncertainty/);
uncertainty = "low";
assert.match((await check("9YRHMP", "9YRHMP")).limitations, /image-order/);
intact = "FIRST";
assert.equal((await check("9YRHMP", "9YRHMP")).outcome, "RESOLVED");
assert.equal((await check("8LE47P", "9YRHMP")).outcome, "INCONCLUSIVE");
partial = true;
intact = "SECOND_PARTIAL";
assert.equal((await check("9YRHMP", "9YRHMP")).outcome, "INCONCLUSIVE");
intact = "FIRST_PARTIAL";
assert.equal((await check("9YRHMP", "9YRHMP")).outcome, "PARTIALLY_RESOLVED");
console.log("Offline policy checks passed with simulated model findings");
