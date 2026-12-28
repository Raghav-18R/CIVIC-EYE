import { app, db, expireDrafts } from "./app";
import { checkDeployment } from "./production";
import { register } from "./registration";
import { access, constants, mkdir } from "node:fs/promises";
import { folder } from "./intelligence";
import { resetMailer } from "./reset-mail";
if (process.env.RENDER === "true")
  process.env.WEB_ORIGIN ||= process.env.RENDER_EXTERNAL_URL;
checkDeployment(process.env);
if (process.env.NODE_ENV === "production") {
  await access("dist/index.html", constants.R_OK);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await access(folder, constants.R_OK | constants.W_OK);
  if (!resetMailer())
    throw Error("Configure password recovery mail before production startup");
  await register([], []);
  if (
    await db.user.count({ where: { email: { endsWith: "@demo.civic.eye" } } })
  )
    throw Error("Use a clean production database without demo users");
}
await db.$connect();
setInterval(
  () => expireDrafts().catch(() => console.warn("Draft cleanup failed")),
  3600000,
).unref();
const listener = app.listen(
  Number(process.env.PORT || 8799),
  process.env.NODE_ENV === "production"
    ? process.env.HOST || "0.0.0.0"
    : "127.0.0.1",
  () => console.log("CIVIC EYE API ready"),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    listener.close(() => void db.$disconnect());
    setTimeout(() => listener.closeAllConnections(), 25000).unref();
  });
