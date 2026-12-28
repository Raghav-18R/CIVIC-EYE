import { readFile, writeFile } from "node:fs/promises";
const dir = "data/repairs/";
const data = JSON.parse(await readFile(dir + "results.json", "utf8"));
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const pairs = data.filter((r) => r.kind === "paired");
const stats = ["paired", "shuffled", "control"]
  .map((k, i) => {
    const a = data.filter((x) => x.kind === k);
    return (
      "<tr><td>" +
      ["Same ticket", "Shuffled tickets", "Edited copies"][i] +
      "</td><td>" +
      a.length +
      "</td><td>" +
      a.filter((r) => !r.issue).length +
      "</td><td>" +
      a.filter((r) => r.issue).length +
      "</td></tr>"
    );
  })
  .join("");
const cards = pairs
  .map((r, i) => {
    if (!/^\d{4}-[A-Z0-9]+$/.test(r.id)) throw Error("Invalid ID");
    return (
      '<article data-state="' +
      (r.issue ? "review" : "match") +
      '" data-split="' +
      esc(r.split) +
      '"><small>' +
      String(i + 1).padStart(3, "0") +
      " · " +
      r.id +
      " · " +
      esc(r.split) +
      "</small><h3>" +
      (r.issue ? "Manual review" : "Eligible for comparison") +
      "</h3><section>" +
      ["a", "b"]
        .map(
          (k, i) =>
            '<figure><img loading="lazy" src="' +
            r.id +
            "-" +
            k +
            '.jpg" alt="' +
            (i ? "Follow-up" : "Original") +
            '"><figcaption>' +
            (i ? "Follow-up" : "Original") +
            "</figcaption></figure>",
        )
        .join("") +
      "</section><p>" +
      esc(r.issue || "Matching features alone do not establish a repair.") +
      "</p></article>"
    );
  })
  .join("");
await writeFile(
  dir + "index.html",
  `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Civic Eye | Bangkok photo audit</title>
<style>body{background:#081723;color:#eaf6fb;font:17px/1.45 system-ui;margin:4vw auto;max-width:1040px;padding:0 3vw}small,figcaption{color:#79daca}table{width:100%;text-align:left;border-collapse:collapse}th,td{padding:8px;border-bottom:1px solid #35515e}article{margin:24px 0;padding:24px;background:#122939;border-radius:14px}section{display:flex;gap:2%}figure{margin:0;width:49%}img{background:#06111d;width:100%;height:clamp(165px,37vw,440px);object-fit:contain}select{font:inherit;padding:6px;margin:10px 0}nav{position:sticky;top:0;background:#081723}h3{margin:.4em 0}</style>
<small>CIVIC EYE / LOCAL REVIEW ONLY</small><h1>Bangkok repair evidence</h1><p>Public Traffy Fondue reports marked complete. Each row pairs reporter and follow-up images by ticket. Some show work in progress. These are alignment decisions only. Treat all photos as potentially identifying and keep this file private.</p>
<table><tr><th>Test</th><th>Pairs</th><th>Eligible</th><th>Review</th></tr>${stats}</table>
<nav><select aria-label="Decision" id="statusFilter"><option value="">All decisions</option><option value="review">Manual review</option><option value="match">Eligible for comparison</option></select> <select aria-label="Dataset" id="splitFilter"><option value="">All tickets</option><option value="development">Development</option><option value="holdout">Reserved</option></select> <span id="total"></span></nav>
${cards}
<script>function filter(){let n=0;for(const card of document.querySelectorAll('article')){card.hidden=!!((statusFilter.value&&card.dataset.state!==statusFilter.value)||(splitFilter.value&&card.dataset.split!==splitFilter.value));if(!card.hidden)n++}total.textContent=n+' tickets'}statusFilter.onchange=splitFilter.onchange=filter;filter()</script></html>`,
);
