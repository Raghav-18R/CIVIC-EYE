import { createServer } from "node:http";
import { execFileSync } from "node:child_process";

if (process.env.MAINTENANCE_MODE === "true") {
  // No database, file access, registration or external AI calls during provisioning.
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>CIVIC EYE · Setup in progress</title>
  <style>body{margin:0;background:#081820;color:#eff9fa;font:18px/1.65 system-ui;display:grid;place-items:center;min-height:100vh}main{max-width:36rem;padding:2rem}section{color:#50dec8;letter-spacing:.15em;font-weight:700;font-size:1rem}h1{font-size:clamp(2rem,6vw,3.6rem);line-height:1.1;letter-spacing:-.04em}p{color:#c6d7de}a{color:#50dec8}</style></head>
  <body><main><section>CIVIC EYE</section><h1>Reporting will open soon.</h1>
  <p>CIVIC EYE helps residents report local infrastructure problems and follow repairs. We’re setting up secure storage and account recovery. Sign-ups and uploads are currently closed.</p>
  <a href="https://github.com/Raghav-18R/CIVIC-EYE">Explore the project on GitHub</a></main></body></html>`;
  createServer((req, res) => {
    const health = req.url === "/healthz";
    const home = req.url === "/";
    res.writeHead(health || home ? 200 : 503, {
      "Cache-Control": "no-store",
      "Content-Type": home ? "text/html; charset=utf-8" : "application/json",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    });
    res.end(health ? '{"maintenance":true}' : home ? page : '{"ready":false}');
  }).listen(Number(process.env.PORT || 8799), process.env.HOST || "0.0.0.0");
} else {
  const { tsImport } = await import("tsx/esm/api");
  const { checkDeployment } = await tsImport(
    "./production.ts",
    import.meta.url,
  );
  process.env.WEB_ORIGIN ||= process.env.RENDER_EXTERNAL_URL;
  checkDeployment(process.env);
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { stdio: "inherit" },
  );
  await import("tsx/esm");
  await import("./index.ts");
}
