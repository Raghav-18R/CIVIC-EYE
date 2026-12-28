import "./field-data";
import { inspectViews } from "../server/alignment";
import assert from "node:assert/strict";
const paths = (id: string) => ["data/field/" + id + ".png"];
for (const [a, b, reason] of [
  ["w0", "w1", null],
  ["r10", "r11", /switches sides/],
  ["r8", "r11", /yellow feature/],
  ["w0", "w0", /same image/],
] as const) {
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    const { issue } = await inspectViews(paths(from), paths(to));
    if (reason) assert.match(issue || "", reason);
    else assert.equal(issue, null);
  }
}
console.log("Eight field alignment checks passed");
