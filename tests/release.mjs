import "dotenv/config";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
const url = new URL(
  process.env.TEST_DATABASE_URL || process.env.DATABASE_URL + "_test",
);
assert.ok(
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.pathname.endsWith("_test"),
);
Object.assign(process.env, {
  DATABASE_URL: url.href,
  WEB_ORIGIN: "https://civic.example",
  NODE_ENV: "production",
  JWT_SECRET: randomBytes(32).toString("hex"),
  DEMO_MODE: "false",
  AI_API_KEY: "",
  AI_FALLBACK_ENABLED: "false",
  TRUSTED_PROXY: "",
});
const { app, db } = await import("../server/app.ts");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const get = (path, options) =>
  fetch("http://127.0.0.1:" + server.address().port + path, options);
try {
  assert.deepEqual(await (await get("/readyz")).json(), { ready: true });
  const html = await (await get("/")).text();
  for (const path of [
    "/reset-password",
    "/login",
    "/forgot-password",
    "/report",
    "/reports",
    "/dashboard",
    "/incidents",
    "/incidents/123",
    "/settings",
    "/map",
  ]) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.match(
      response.headers.get("content-security-policy"),
      /frame-ancestors 'none'/,
    );
    assert.equal(await response.text(), html);
  }
  const js = html.match(/src="(\/assets\/[^"]+\.js)"/)[1];
  const asset = await get(js);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get("cache-control"), /immutable/);
  assert.ok(!(await asset.text()).includes("localhost:8799"));
  for (const path of [
    "/.env",
    "/data/disk.onnx",
    "/data/media/test",
    "/server/app.ts",
    "/prisma/schema.prisma",
  ])
    assert.ok((await get(path)).status >= 400);
  assert.equal((await get("/api/admin/health")).status, 401);
  assert.equal(
    (await get("/api/health", { headers: { Origin: "https://other.example" } }))
      .status,
    403,
  );
  assert.equal((await (await get("/api/health")).json()).demo, false);
  console.log(
    "Production pages, assets, database readiness, origin and privacy checks passed",
  );
} finally {
  server.close();
  await db.$disconnect();
}
