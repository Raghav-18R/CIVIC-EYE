import "dotenv/config";
import { compare, isGemini } from "../server/intelligence";
import { obscured, insufficientView } from "../server/redaction";
import { inspectViews } from "../server/alignment";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { strict as assert } from "node:assert";
import type { EvidenceAsset } from "@prisma/client";
const dir = "data/repairs/masked-v11/";
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex").toUpperCase();
const manifest = await readFile(dir + "manifest.json");
assert.equal(
  digest(manifest),
  "806B07333E0D98CEF3CB6BF13292DFC2F8F7934A2D27A90B2539D24B3785A27B",
);
assert(isGemini());
const send = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert(
    ["api.groq.com", "generativelanguage.googleapis.com"].includes(
      url.hostname,
    ),
  );
  const response = await send(input, init);
  if (response.status === 429) {
    const message = (await response.clone().json()).error?.message || "";
    console.log(
      url.hostname,
      response.headers.get("retry-after"),
      message.match(
        /(tokens|requests) per (day|minute)|try again in [0-9hms.]+|Limit [0-9]+|Used [0-9]+|Requested [0-9]+/gi,
      ),
    );
  }
  return response;
};
const selected = JSON.parse(
  await readFile("data/repairs/selected.json", "utf8"),
);
const out = [];
const reversed = process.argv.includes("--reverse");
const retry =
  process.argv.includes("--retry-reverse") || process.argv.includes("--resume");
if (retry) {
  assert(!process.argv.includes("--review"));
  assert(reversed || process.env.AI_VISION_MODEL === "gemini-3.1-flash-lite");
  const prior = JSON.parse(
    await readFile(dir + (reversed ? "reversed.json" : "lite.json"), "utf8"),
  );
  out.push(
    ...prior.filter(
      (v: any) =>
        v.promptVersion === "civic-11" &&
        (v.modelVersion !== "none" ||
          v.limitations.includes("privacy masking")),
    ),
  );
  if (
    reversed &&
    out.some((v) => ["RESOLVED", "PARTIALLY_RESOLVED"].includes(v.outcome))
  )
    process.exitCode = 1;
}
const forward = reversed
  ? JSON.parse(await readFile("data/repairs/masked-v8/reviewed.json", "utf8"))
  : null;
const saved = process.argv.includes("--review")
  ? JSON.parse(await readFile(dir + "lite.json", "utf8"))
  : null;
let count = 0;
for (const { id, category, hashes } of JSON.parse(manifest.toString())) {
  if (
    forward &&
    !forward.some((x: any) => x.id === id && x.outcome === "RESOLVED")
  )
    continue;
  if (retry && out.some((v) => v.id === id)) continue;
  const assets: EvidenceAsset[] = [],
    refs: string[] = [];
  const row = selected.find((s: any) => s.id === "2026-" + id);
  for (const [i, k] of ["a", "b"].entries()) {
    const path = resolve(dir + id + "-" + k + ".png");
    assert.equal(digest(await readFile(path)), hashes[i].toUpperCase());
    const ref = resolve("data/repairs/2026-" + id + "-" + k + ".jpg");
    assert.equal(digest(await readFile(ref)), row.hash[i].toUpperCase());
    refs.push(ref);
    assets.push({ path, mimeType: "image/png" } as EvidenceAsset);
  }
  if (saved) {
    const raw = saved.find((v: any) => v.id === id);
    assert(raw);
    const paths = assets.map((a) => a.path);
    const issue = (await insufficientView(paths))
      ? obscured
      : (
          await inspectViews([refs[0]], [refs[1]], undefined, [
            [paths[0]],
            [paths[1]],
          ])
        ).issue;
    if (issue?.includes("unavailable")) throw Error(issue);
    out.push(
      issue
        ? {
            id,
            outcome: "INCONCLUSIVE",
            modelVersion: "none",
            limitations: issue,
          }
        : raw,
    );
    console.log(id, raw.outcome, out.at(-1).outcome, issue || "passed");
    continue;
  }
  if (reversed) {
    assets.reverse();
    refs.reverse();
  }
  if (!(await insufficientView(assets.map((a) => a.path))) && count++)
    await new Promise((r) => setTimeout(r, 8500));
  const v = await compare([assets[0]], [assets[1]], category, true, true, {
    before: [refs[0]],
    after: [refs[1]],
  });
  out.push({ id, ...v });
  await writeFile(
    dir +
      (reversed
        ? "reversed.json"
        : process.env.AI_VISION_MODEL === "gemini-3.1-flash-lite"
          ? "lite.json"
          : "findings.json"),
    JSON.stringify(out, null, 2),
  );
  console.log(
    id,
    v.modelVersion,
    v.outcome,
    v.confidenceLabel,
    v.limitations.slice(0, 100),
  );
  if (reversed && ["RESOLVED", "PARTIALLY_RESOLVED"].includes(v.outcome))
    process.exitCode = 1;
  if (
    v.modelVersion === "none" &&
    v.limitations !== obscured &&
    !v.limitations.includes("privacy masking")
  ) {
    process.exitCode = 1;
    break;
  }
}
if (saved) await writeFile(dir + "reviewed.json", JSON.stringify(out, null, 2));
