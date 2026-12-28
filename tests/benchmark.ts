import { readFile, writeFile } from "node:fs/promises";
import { inspectViews } from "../server/alignment";
import { geometryIssue } from "../server/registration";
const perspective = process.argv.includes("--perspective");
const file = perspective
  ? "data/repairs/results-perspective.json"
  : "data/repairs/results.json";
const results = JSON.parse(await readFile(file, "utf8"));
if (perspective) {
  const controls = JSON.parse(
    await readFile("data/repairs/lookalikes-perspective.json", "utf8"),
  );
  if (controls.length !== 14 || results.length !== 330)
    throw Error("Incomplete benchmark");
  for (const r of controls) {
    if (!(await inspectViews([r.before], [r.after], [[r.geometry]])).issue)
      throw Error("Lookalike accepted");
  }
  console.log("14 lookalikes rejected");
}
if (process.argv.includes("--zoom")) {
  const fresh = JSON.parse(await readFile("data/repairs/zoom.json", "utf8"));
  if (fresh.length !== results.length) throw Error("Unexpected case count");
  for (const [i, r] of results.entries()) {
    if (r.before !== fresh[i].before || r.after !== fresh[i].after)
      throw Error("Mismatched evaluation inputs");
    r.geometry = fresh[i].geometry;
  }
  const negatives = JSON.parse(
    await readFile("data/repairs/lookalikes.json", "utf8"),
  );
  if (negatives.length !== 14) throw Error("Missing lookalike controls");
  for (const r of negatives) {
    const view = await inspectViews([r.before], [r.after], [[r.geometry]]);
    if (!view.issue)
      throw Error("Lookalike accepted: " + r.before + " " + r.after);
  }
  console.log("14 lookalike controls rejected");
}
if (process.argv.includes("--merge")) {
  const records = (await readFile("data/repairs/learned.jsonl", "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  for (const r of results) {
    if (
      r.kind === "control" ||
      r.geometry.inliers >= 15 ||
      r.geometry.contrast < 25
    )
      continue;
    const match = records.find(([id, kind]) => id === r.id && kind === r.kind);
    if (!match) throw Error("Incomplete learned evaluation");
    r.geometry.learned = match[2];
  }
}
const groups: Record<
  string,
  { n: number; legacy: number; registered: number; eligible: number }
> = {};
for (const row of results) {
  const { before, after, geometry } = row;
  const g = (groups[row.split + " " + row.kind] ??= {
    n: 0,
    legacy: 0,
    registered: 0,
    eligible: 0,
  });
  g.n++;
  const baseline = await inspectViews([before], [after], null);
  const current = await inspectViews([before], [after], [[geometry]]);
  row.issue = current.issue;
  g.legacy += Number(!baseline.issue);
  g.registered += Number(!geometryIssue(geometry));
  g.eligible += Number(!current.issue);
}
console.table(groups);
await writeFile(file, JSON.stringify(results));
if (results.some((r: any) => r.kind !== "paired" && !r.issue))
  throw Error(
    "A shuffled or replayed view passed alignment. Review source cases.",
  );
