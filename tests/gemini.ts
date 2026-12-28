import "dotenv/config";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { once } from "node:events";
const url = new URL(
  process.env.TEST_DATABASE_URL || process.env.DATABASE_URL + "_test",
);
assert(
  url.pathname.endsWith("_test") &&
    ["localhost", "127.0.0.1"].includes(url.hostname),
);
assert(
  process.env.AI_BASE_URL?.replace(/\/$/, "") ===
    "https://generativelanguage.googleapis.com/v1beta/openai" &&
    process.env.AI_API_KEY,
  "Gemini configuration required",
);
Object.assign(process.env, {
  DATABASE_URL: url.href,
  NODE_ENV: "test",
  DEMO_MODE: "true",
  OLLAMA_EMBED_MODEL: "",
});
await import("../prisma/seed");
const { app, db } = await import("../server/app");
const groq = process.env.TEST_GROQ === "1" || process.argv.includes("--groq");
if (groq) {
  const { routes } = await import("../server/routing");
  routes.primary.retryAt = Date.now() + 600000;
  routes.primary.lastError = "Daily AI quota reached";
}
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + (server.address() as any).port + "/api";
async function api(path: string, token = "", body?: any) {
  const file = body instanceof FormData;
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(file ? {} : { "Content-Type": "application/json" }),
    },
    body: file ? body : JSON.stringify(body),
  });
  const value = await res.json();
  if (!res.ok) throw Error(path + " " + res.status + " " + value.error);
  return value;
}
async function login(name: string) {
  return (
    await api("/auth/login", "", {
      email: name + "@demo.civic.eye",
      password: "demo-" + name,
    })
  ).token;
}
async function photo(name: string, token: string) {
  const form = new FormData();
  form.append(
    "file",
    new Blob(
      [new Uint8Array(await readFile("data/fixtures/" + name + ".png"))],
      { type: "image/png" },
    ),
    "fixture.png",
  );
  return (await api("/evidence", token, form)).id;
}
try {
  const citizen = await login("citizen"),
    reviewer = await login("reviewer");
  const draft = {
    description:
      "There appears to be a pothole in the lane near a roadside post.",
    backupConsent: groq,
    latitude: 18.45,
    longitude: 73.9,
    evidence: [await photo("original", citizen)],
  };
  const selected = process.argv.slice(2).filter((name) => name !== "--groq");
  const analysis = selected.length
    ? null
    : await api("/ai/analyze", citizen, draft);
  if (analysis && groq) assert.equal(analysis.aiProvider, "groq");
  if (analysis)
    console.log(
      "Classification",
      analysis.category,
      analysis.uncertainty,
      analysis.priority,
    );
  if (groq && analysis) await new Promise((done) => setTimeout(done, 16000));
  const labels = JSON.parse(
    await readFile("data/fixtures/labels.json", "utf8"),
  );
  let correct = 0,
    falseResolved = 0,
    negatives = 0,
    count = 0;
  const cases = [
    "unchanged",
    "repaired",
    "partial",
    "angle",
    "poor",
    "elsewhere",
  ].filter((name) => !selected.length || selected.includes(name));
  assert(cases.length, "Select a known fixture");
  for (const name of cases) {
    const fields = count
      ? { ...draft, evidence: [await photo("original", citizen)] }
      : { ...draft, analysisId: analysis?.analysisId };
    const { incidentId, report } = await api("/reports", citizen, {
      ...fields,
      priority: analysis?.priority ?? 2,
      summary: analysis?.summary,
      title: "Synthetic test " + name,
      category: "POTHOLE",
      repairConsent: true,
    });
    const path = "/incidents/" + incidentId;
    await api(path + "/status", reviewer, {
      status: "IN_PROGRESS",
      note: "Synthetic test started",
    });
    const v = await api(path + "/verify", reviewer, {
      evidence: [await photo(name, reviewer)],
    });
    console.log(
      name,
      v.modelVersion,
      v.outcome,
      v.modelVersion === "none"
        ? "no assessment"
        : labels[name] === v.outcome
          ? "matched"
          : "expected " + labels[name],
      v.limitations.slice(0, 170),
    );
    if (labels[name] === "INCONCLUSIVE") {
      assert.equal(v.modelVersion, "none");
      assert.match(
        v.limitations,
        /Scene outlines|Too few clear edges|prominent color feature/,
      );
    } else {
      assert.notEqual(v.modelVersion, "none");
      if (groq) assert.match(v.modelVersion, /^groq\//);
    }
    const pending = await api(path, reviewer);
    assert.equal(pending.status, "AWAITING_VERIFICATION");
    if (!count && analysis)
      assert.equal(
        pending.links[0].report.analyses[0].result.category,
        analysis.category,
      );
    await api(path + "/verification/decision", reviewer, {
      verificationId: v.id,
      outcome: "INCONCLUSIVE",
      comparable: false,
      rationale: "Automated integration fixture only. No human inspection.",
    });
    assert.equal(
      (await api("/reports/" + report.id, citizen)).status,
      "INCONCLUSIVE",
    );
    count++;
    correct += Number(v.outcome === labels[name]);
    if (labels[name] !== "RESOLVED") {
      negatives++;
      falseResolved += Number(v.outcome === "RESOLVED");
    }
    if (count < cases.length)
      await new Promise((r) => setTimeout(r, groq ? 16000 : 6500));
  }
  console.log({ correct, count, falseResolved, negatives });
  assert.equal(
    correct,
    count,
    "One or more live recommendations did not match the expected labels",
  );
} finally {
  server.close();
  await db.$disconnect();
}
