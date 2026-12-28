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
const groq = process.argv.includes("--groq");
if (groq) {
  const { routes } = await import("../server/routing");
  routes.primary.retryAt = Date.now() + 600000;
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
import { chromium } from "@playwright/test";
async function video() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage();
    const bytes = await p.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 300;
      const ctx = canvas.getContext("2d")!;
      const recorder = new MediaRecorder(canvas.captureStream(10), {
        mimeType: "video/webm",
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      const ready = new Promise<number[]>(
        (done) =>
          (recorder.onstop = async () =>
            done(
              Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer())),
            )),
      );
      recorder.start();
      for (let i = 0; i < 30; i++) {
        ctx.fillStyle = "#414141";
        ctx.fillRect(0, 0, 480, 300);
        ctx.fillStyle = "white";
        ctx.fillRect(200, 0, 6, 300);
        ctx.fillStyle = "black";
        ctx.beginPath();
        ctx.ellipse(110, 170, 60, 40, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "yellow";
        ctx.fillRect(280, i * 2 + 45, 160, 100);
        ctx.fillStyle = "black";
        ctx.font = "bold 32px sans-serif";
        ctx.fillText("ZONE 47", 286, i * 2 + 103);
        await new Promise((r) => setTimeout(r, 100));
      }
      recorder.stop();
      return ready;
    });
    return new Uint8Array(bytes);
  } finally {
    await browser.close();
  }
}
try {
  const a = await login("citizen"),
    b = await login("neighbor"),
    r = await login("reviewer");
  async function clip(bytes: Uint8Array, type: string) {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type }), "fixture");
    return (await api("/evidence", a, form)).id;
  }
  const draft = {
    backupConsent: true,
    latitude: Math.random() * 45,
    longitude: 72.9,
    description:
      "See the reported surface damage. Include the spoken hazard details and visible sign number.",
    evidence: [
      await photo("original", a),
      await clip(
        await readFile("data/fixtures/music-7s-4421d8c641fa.wav"),
        "audio/wav",
      ),
      await clip(await video(), "video/webm"),
    ],
  };
  const fields = {
    title: "Test library road",
    priority: 2,
    category: "POTHOLE",
    semanticConsent: true,
  };
  const first = await api("/reports", a, {
    ...draft,
    ...fields,
    evidence: [await photo("original", a)],
    description: "A deep pothole is making cyclists swerve near the library.",
  });
  const other = await api("/reports", b, {
    ...draft,
    ...fields,
    description:
      "Bikes dodge a cavity in the pavement outside the public reading room.",
    latitude: draft.latitude + 0.0001,
    evidence: [await photo("unchanged", b)],
  });
  const candidate = (
    await api("/incidents/" + first.incidentId + "/duplicates", r)
  ).find((c: any) => c.id === other.incidentId);
  console.log("Semantic similarity", candidate?.semantic);
  const result = await api("/ai/analyze", a, draft);
  if (groq) {
    assert.equal(result.aiProvider, "groq");
    assert.ok(result.audioModel);
  }
  console.log(
    "Serving provider",
    result.aiProvider,
    result.aiModel,
    result.audioModel,
  );
  const content =
    result.observations + " " + result.summary + " " + result.transcript;
  assert.match(result.transcript, /cyclist|library/i);
  console.log("Media", content.slice(0, 750));
  assert.equal(typeof candidate?.semantic, "number");
  assert.match(content, /cyclist|bike|bicycle|library/i);
  assert.match(content, /47|forty.seven/i);
} finally {
  server.close();
  await db.$disconnect();
}
