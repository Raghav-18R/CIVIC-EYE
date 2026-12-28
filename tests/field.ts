import "dotenv/config";
import { compare } from "../server/intelligence";
import { resolve } from "node:path";
import "./field-data";
import type { EvidenceAsset } from "@prisma/client";
const dir = resolve("data/field");
const asset = (id: string) =>
  ({ path: resolve(dir, id + ".png"), mimeType: "image/png" }) as EvidenceAsset;
const cases = [
  ["wolverhampton", "w0", "w1", "RESOLVED"],
  ["suffolk", "r8", "r9", "RESOLVED"],
  ["opposite", "r10", "r11", "INCONCLUSIVE"],
  ["mismatch", "r8", "r11", "INCONCLUSIVE"],
  ["replay", "w0", "w0", "INCONCLUSIVE"],
];
const args = process.argv.slice(2);
let count = 0;
for (const [key, a, b, expected] of cases) {
  if (args.length && !args.includes(key)) continue;
  if (count++) await new Promise((r) => setTimeout(r, 16000));
  const v = await compare([asset(a)], [asset(b)], "POTHOLE", true, true);
  console.log(
    key,
    expected,
    v.modelVersion,
    v.outcome,
    v.confidenceLabel,
    v.rationale.slice(0, 400),
    v.limitations.slice(0, 220),
  );
  if (v.modelVersion === "none" || v.outcome !== expected) process.exitCode = 1;
}
if (!count) throw Error("Unknown field case");
