import { app, db, expireDrafts } from "./app";
import { checkDeployment } from "./production";
import { register } from "./registration";
import { access, constants, mkdir } from "node:fs/promises";
import { folder } from "./intelligence";
import { resetMailer } from "./reset-mail";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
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
  if (process.env.REVIEWER_EMAIL) {
    const email = z
      .string()
      .email()
      .max(180)
      .toLowerCase()
      .parse(process.env.REVIEWER_EMAIL);
    const existing = await db.user.findUnique({ where: { email } });
    if (existing?.role === "CITIZEN")
      throw Error("Reviewer address already belongs to a citizen");
    if (!existing) {
      // First sign-in normally uses email recovery. Never reset an existing account.
      const passwordHash = process.env.INITIAL_REVIEWER_HASH
        ? z
            .string()
            .regex(/^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/)
            .parse(process.env.INITIAL_REVIEWER_HASH)
        : await bcrypt.hash(randomBytes(32).toString("hex"), 12);
      await db.user.create({
        data: { email, name: "Civic Reviewer", role: "REVIEWER", passwordHash },
      });
    }
  }
  if (process.env.ARCHIVE_LAUNCH_INCIDENT) {
    const id = z.string().cuid().parse(process.env.ARCHIVE_LAUNCH_INCIDENT);
    await db.$transaction(async (tx) => {
      const { count } = await tx.civicIncident.updateMany({
        where: {
          id,
          archived: false,
          title: "Synthetic launch test",
          latitude: 0,
          longitude: 0,
          links: {
            some: { confirmed: true },
            every: {
              report: { reporter: { email: { endsWith: "@example.invalid" } } },
            },
          },
        },
        data: { archived: true },
      });
      if (count)
        await tx.auditLog.create({
          data: {
            entityId: id,
            entityType: "CivicIncident",
            action: "Archived synthetic launch test",
          },
        });
    });
  }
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
