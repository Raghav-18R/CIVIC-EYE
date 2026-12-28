import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const dir = "data/repairs/masked-v11/";
const read = async (n) => JSON.parse(await readFile(dir + n + ".json", "utf8"));
const cases = await read("lite"),
  raw = cases;
const reverse = await read("reversed");
assert.equal(reverse.length, 4);
assert.equal(new Set(cases.map((c) => c.id)).size, 12);
assert(
  reverse.every(
    (r) => r.promptVersion === "civic-11" && cases.some((c) => c.id === r.id),
  ),
);
assert.equal(cases.length, 12);
assert(raw.length === 12 && raw.every((r) => r.promptVersion === "civic-11"));
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const cards = cases
  .map((v) => {
    assert(/^[A-Z0-9]{6}$/.test(v.id));
    const r = raw.find((x) => x.id === v.id);
    const passed = v.outcome !== "INCONCLUSIVE";
    return (
      '<article data-review="' +
      Number(!passed) +
      '"><small>' +
      v.id +
      " · " +
      (r.modelVersion === "none" ? "Withheld locally" : esc(r.modelVersion)) +
      "</small><h2>" +
      (passed
        ? "Suggested " + esc(v.outcome.toLowerCase())
        : "Inconclusive · review required") +
      "</h2><p>Reversed control · " +
      esc(reverse.find((r) => r.id === v.id)?.outcome ?? "Not tested") +
      "</p><section>" +
      ["a", "b"]
        .map(
          (k, i) =>
            "<figure><figcaption>" +
            (i ? "Follow-up" : "Original") +
            '</figcaption><img alt="Masked road evidence" src="' +
            v.id +
            "-" +
            k +
            '.png"></figure>',
        )
        .join("") +
      "</section><p>" +
      esc(passed ? v.rationale : v.limitations) +
      "</p>" +
      (passed
        ? "<p>" + esc(v.confidenceLabel) + " · " + esc(v.limitations) + "</p>"
        : r.modelVersion === "none"
          ? "<p>No provider assessment available.</p>"
          : "<details><summary>Withheld model output · " +
            esc(r.outcome) +
            "</summary><p>Unverified. May cite features hidden by the masks.</p><p>" +
            esc(r.rationale) +
            "</p></details>") +
      "</article>"
    );
  })
  .join("");
const resolved = cases.filter((v) => v.outcome === "RESOLVED").length;
await writeFile(
  dir + "index.html",
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name=viewport content="width=device-width,initial-scale=1"><title>Civic Eye | Masked repair assessments</title>
<style>body{max-width:940px;padding:3vw;margin:auto;background:#091824;color:#edf8ff;font:17px/1.55 system-ui}small,summary,figcaption,b{color:#8edcd0}article{background:#102738;border-radius:12px;padding:22px;margin:24px 0}summary{cursor:pointer}figure{flex:1;margin:0}section{display:flex;gap:14px}img{display:block;width:100%;height:clamp(160px,38vw,430px);object-fit:contain;background:#07131e}h2{margin-top:8px}article[data-review="1"] h2{color:#ffcc8a} @media(max-width:550px){section{display:block}img{height:auto}}</style>
<small>CIVIC EYE / BANGKOK · CIVIC-11</small><h1>Masked repair assessments</h1><p><b>110</b> tickets · <b>${cases.length}</b> site matches · <b>${raw.filter((r) => r.modelVersion !== "none").length}</b> masked assessments · <b>${resolved}</b> retained resolution suggestions</p><p>No incident was closed. Gray rectangles cover identifying details. Positive suggestions require a second visual check with image order reversed and chronology withheld. Some pairs were withheld before any provider call.</p><p>The 12 masked cases were selected using the original site gate. These photographs cannot establish long-term repair quality. Results are uncalibrated and require human confirmation.</p>${cards}</html>`,
);
