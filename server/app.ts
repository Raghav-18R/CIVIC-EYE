import { routingStatus } from "./routing";
import { recovery } from "./recovery";
import "dotenv/config";
import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import cors from "cors";
import {
  PrismaClient,
  Prisma,
  IssueCategory,
  VerificationOutcome,
  type IncidentStatus,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import multer from "multer";
import sharp from "sharp";
import {
  saveMedia,
  removeMedia,
  fetchMedia,
  withMedia,
  remote,
} from "./storage";
import { randomUUID, createHash } from "node:crypto";
import { resolve } from "node:path";
import {
  pathFor,
  configured,
  isGemini,
  visionStatus,
  classify,
  compare,
  match,
  embed,
} from "./intelligence";
export const db = new PrismaClient();
export const app = express();
const secret = z
  .string()
  .min(32)
  .refine((s) => !s.startsWith("replace-"))
  .parse(process.env.JWT_SECRET);
const demo =
  process.env.NODE_ENV !== "production" && process.env.DEMO_MODE === "true";
const fail = (status: number, message: string): never => {
  throw Object.assign(Error(message), { status });
};
type Handler = (r: Request, s: Response, n: NextFunction) => Promise<unknown>;
const run = (fn: Handler) => (r: Request, s: Response, n: NextFunction) => {
  fn(r, s, n).catch(n);
};
const origin =
  process.env.WEB_ORIGIN ||
  process.env.RENDER_EXTERNAL_URL ||
  "http://localhost:5174";
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api",
};
const cookieName =
  "civic_session_" + (process.env.NODE_ENV === "test" ? "test" : "app");
app.disable("x-powered-by");
if (process.env.NODE_ENV === "production" && process.env.TRUSTED_PROXY)
  app.set("trust proxy", process.env.TRUSTED_PROXY);
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "private, no-store",
  });
  if (req.headers.origin && req.headers.origin !== origin)
    return res.status(403).json({ error: "Origin not allowed" });
  next();
});
if (process.env.NODE_ENV === "production") {
  app.use((_req, res, next) => {
    res.set({
      "Content-Security-Policy":
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; media-src 'self' blob:; style-src 'self' 'unsafe-inline'",
      "Permissions-Policy":
        "camera=(self), microphone=(self), geolocation=(self)",
      "X-Frame-Options": "DENY",
    });
    next();
  });
  app.use(
    "/assets",
    express.static(resolve("dist/assets"), {
      setHeaders(res) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );
  app.get(
    [
      "/",
      "/login",
      "/forgot-password",
      "/reset-password",
      "/dashboard",
      "/report",
      "/reports",
      "/incidents",
      "/incidents/:id",
      "/settings",
      "/map",
    ],
    (_req, res) => res.sendFile(resolve("dist/index.html")),
  );
}
app.get(
  ["/readyz", "/healthz"],
  run(async (_, s) => {
    await db.$queryRaw`SELECT 1`;
    s.json({ ready: true });
  }),
);
app.use(cors({ origin, credentials: true }), express.json({ limit: "64kb" }));
const counts = new Map<string, number>();
setInterval(() => counts.clear(), 60000).unref();
app.use((r, s, n) => {
  const key =
    r.ip +
    "|" +
    (r.method === "GET"
      ? "read"
      : r.path.startsWith("/api/auth/")
        ? "auth"
        : "write");
  const count = (counts.get(key) || 0) + 1;
  counts.set(key, count);
  if (count > (key.endsWith("auth") ? 30 : key.endsWith("write") ? 60 : 600))
    return s.status(429).json({ error: "Try again in a minute" });
  s.set("Cache-Control", "private, no-store");
  n();
});
app.get("/api/health", (_, s) =>
  s.json({
    demo,
    aiConfigured: configured(),
    multimodal: isGemini(),
    routing: { enabled: routingStatus().enabled },
  }),
);
const diagnostics = (_: Request, s: Response) =>
  s.json({
    demo,
    aiConfigured: configured(),
    multimodal: isGemini(),
    visionStatus,
    routing: routingStatus(),
    model: process.env.AI_VISION_MODEL || null,
    persistence: "MySQL",
  });
const login = z.object({
  email: z.string().email().max(180).toLowerCase(),
  password: z
    .string()
    .min(8)
    .max(72)
    .refine((p) => Buffer.byteLength(p) <= 72),
});
const safe = { id: true, email: true, name: true, role: true, session: true };
const reset = recovery(db, secret, origin);
app.post(
  "/api/auth/forgot-password",
  run(async (r, s) => {
    const { email } = login.pick({ email: true }).parse(r.body);
    if (!reset.request(email))
      return s.status(503).json({
        error:
          "Password reset email is not configured. Contact the site administrator.",
      });
    s.status(202).json({ ok: true });
  }),
);
app.post(
  "/api/auth/reset-password",
  run(async (r, s) => {
    const { token, password } = login
      .pick({ password: true })
      .extend({ token: z.string().min(1).max(2048) })
      .parse(r.body);
    const claims = reset.verify(token);
    const invalid =
      "This reset link is invalid or expired. Request a new link.";
    if (!claims) return fail(400, invalid);
    const passwordHash = await bcrypt.hash(password, 12);
    if (claims.exp * 1000 <= Date.now()) return fail(400, invalid);
    // Atomic session comparison also prevents simultaneous redemption.
    const result = await db.user.updateMany({
      where: { id: claims.sub, email: claims.email, session: claims.session },
      data: { passwordHash, session: { increment: 1 } },
    });
    if (result.count !== 1) return fail(400, invalid);
    s.clearCookie(cookieName, cookieOptions);
    s.json({ ok: true });
  }),
);
app.post(
  "/api/auth/register",
  run(async (r, s) => {
    if (process.env.REGISTRATION_INVITE && r.get("X-Registration-Invite") !== process.env.REGISTRATION_INVITE)
      return fail(503, "Registration is temporarily closed for launch checks.");
    const { password, ...fields } = login
      .extend({ name: z.string().trim().min(2).max(80) })
      .parse(r.body);
    if (fields.email.endsWith("@demo.civic.eye"))
      return fail(400, "Reserved demo address");
    const user = await db.user.create({
      data: { ...fields, passwordHash: await bcrypt.hash(password, 12) },
      select: safe,
    });
    s.status(201).json(user);
  }),
);
app.post(
  "/api/auth/login",
  run(async (r, s) => {
    const { email, password } = login.parse(r.body);
    const user = await db.user.findUnique({ where: { email } });
    if (
      !user ||
      (!demo && email.endsWith("@demo.civic.eye")) ||
      !(await bcrypt.compare(password, user.passwordHash))
    )
      return fail(401, "Invalid login");
    const { passwordHash, ...profile } = user;
    const token = jwt.sign({ sub: user.id, session: user.session }, secret, {
      expiresIn: "8h",
    });
    if (r.headers.origin) {
      s.cookie(cookieName, token, {
        ...cookieOptions,
        maxAge: 8 * 3600000,
      }).json({ user: profile });
    } else s.json({ user: profile, token });
  }),
);
app.use(
  "/api",
  run(async (r, s, n) => {
    let token: jwt.JwtPayload;
    try {
      const cookie = r.headers.cookie
        ?.split(/;\s*/)
        .find((c) => c.startsWith(cookieName + "="))
        ?.slice(cookieName.length + 1);
      if (
        !r.headers.authorization &&
        r.method !== "GET" &&
        r.headers.origin !== origin
      )
        return fail(403, "Origin required");
      token = jwt.verify(
        r.headers.authorization?.replace(/^Bearer /, "") || cookie || "",
        secret,
        { algorithms: ["HS256"] },
      ) as jwt.JwtPayload;
    } catch {
      return fail(401, "Please sign in");
    }
    const user = await db.user.findUnique({
      where: { id: token.sub },
      select: safe,
    });
    if (
      !user ||
      user.session !== token.session ||
      (!demo && user.email.endsWith("@demo.civic.eye"))
    )
      return fail(401, "Session expired");
    s.locals.user = user;
    n();
  }),
);
app.get("/api/auth/me", (_, s) => s.json(s.locals.user));
app.post(
  "/api/auth/logout",
  run(async (_, s) => {
    s.clearCookie(cookieName, cookieOptions);
    await db.user.update({
      where: { id: s.locals.user.id },
      data: { session: { increment: 1 } },
    });
    s.json({ ok: true });
  }),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 12 * 1024 * 1024, fields: 0, parts: 2 },
});
app.post(
  "/api/evidence",
  upload.single("file"),
  run(async (r, s) => {
    const f = r.file;
    if (!f) return fail(400, "Missing media");
    const b = f.buffer;
    let mimeType = f.mimetype;
    let metadata: Record<string, string | number> = {
      bytes: b.length,
      digest: createHash("sha256").update(b).digest("hex"),
    };
    if (["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      try {
        const img = sharp(b, { limitInputPixels: 24000000 });
        const info = await img.metadata();
        if ("image/" + info.format !== mimeType || (info.pages || 1) > 1)
          throw Error();
        const pixels = await img
          .rotate()
          .resize(8, 8, { fit: "fill" })
          .greyscale()
          .raw()
          .toBuffer();
        const mean = pixels.reduce((a, b) => a + b, 0) / pixels.length;
        metadata = {
          ...metadata,
          width: info.width,
          height: info.height,
          print: Array.from(pixels, (p) => (p > mean ? "1" : "0")).join(""),
        };
      } catch {
        return fail(400, "Invalid or oversized image");
      }
    } else if (!(
      (mimeType === "video/mp4" &&
        b.toString("ascii", 4, 8) === "ftyp" &&
        b.includes("moov") &&
        b.includes("mdat") &&
        b.includes("vide")) ||
      (["audio/webm", "video/webm"].includes(mimeType) &&
        b.subarray(0, 4).toString("hex") === "1a45dfa3" &&
        b.subarray(0, 256).includes("webm") &&
        b.includes(mimeType === "video/webm" ? "V_" : "A_") &&
        b.includes(Buffer.from("1f43b675", "hex"))) ||
      (mimeType === "audio/wav" &&
        b.toString("ascii", 0, 4) === "RIFF" &&
        b.toString("ascii", 8, 12) === "WAVE" &&
        b.includes("fmt ") &&
        b.includes("data") &&
        b.length > 44)
    ))
      return fail(400, "Unsupported media");
    const path = randomUUID() + (remote() ? "." + mimeType.split("/")[1].replace("jpeg","jpg") : "");
    await saveMedia(path, b);
    const asset = await db.evidenceAsset
      .create({
        data: {
          path,
          mimeType,
          kind: mimeType.startsWith("audio")
            ? "VOICE"
            : mimeType.startsWith("video")
              ? "VIDEO"
              : "ORIGINAL",
          owner: s.locals.user.id,
          metadata,
        },
      })
      .catch(async (error) => {
        await removeMedia(path).catch(() =>
          console.warn("Failed to clean up unlinked upload"),
        );
        throw error;
      });
    s.status(201).json(asset);
  }),
);
app.get(
  "/api/evidence/:id",
  run(async (r, s) => {
    const a = await db.evidenceAsset.findUniqueOrThrow({
      where: { id: String(r.params.id) },
    });
    if (
      a.owner !== s.locals.user.id &&
      (s.locals.user.role === "CITIZEN" || (!a.reportId && !a.verificationId))
    )
      return fail(403, "Private evidence");
    s.set("X-Content-Type-Options", "nosniff").type(a.mimeType);
    if (remote()) s.send(await fetchMedia(a));
    else s.sendFile(pathFor(a));
  }),
);
const ids = z
  .array(z.string().cuid())
  .min(1)
  .max(7)
  .refine((a) => new Set(a).size === a.length);
const draft = z.object({
  backupConsent: z.boolean().default(false),
  description: z.string().trim().min(10).max(2000),
  evidence: ids,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
const submission = draft.extend({
  repairConsent: z.boolean().default(false),
  semanticConsent: z.boolean().default(false),
  title: z.string().trim().min(4).max(120),
  category: z.nativeEnum(IssueCategory),
  priority: z.number().int().min(1).max(3),
  summary: z.string().trim().min(4).max(500).optional(),
  analysisId: z.string().uuid().optional(),
});
async function owned(owner: string, keys: string[], includeClips = false) {
  const assets = await db.evidenceAsset.findMany({
    where: { id: { in: keys }, owner, reportId: null, verificationId: null },
  });
  if (assets.length !== keys.length) return fail(403, "Evidence unavailable");
  const photos = assets.filter((a) => a.kind === "ORIGINAL");
  if (
    !photos.length ||
    photos.length > 5 ||
    ["VIDEO", "VOICE"].some(
      (k) => assets.filter((a) => a.kind === k).length > 1,
    )
  )
    return fail(400, "Use 1-5 photos and up to one video and voice note");
  return includeClips ? assets : photos;
}
type Tx = Prisma.TransactionClient;
async function attach(
  t: Tx,
  owner: string,
  keys: string[],
  data: Prisma.EvidenceAssetUncheckedUpdateManyInput,
) {
  const { count } = await t.evidenceAsset.updateMany({
    where: { id: { in: keys }, owner, reportId: null, verificationId: null },
    data,
  });
  if (count !== keys.length) fail(409, "Evidence already used");
}
const analyses = new Map<
  string,
  { owner: string; input: string; value: Awaited<ReturnType<typeof classify>> }
>();
app.post(
  "/api/ai/analyze",
  run(async (r, s) => {
    const d = draft.parse(r.body),
      owner = s.locals.user.id;
    const photos = await owned(owner, d.evidence, isGemini());
    if (!configured())
      return fail(503, "Vision disabled. Review the report manually.");
    const value = await withMedia(photos, (files) =>
      classify(d.description, files, d.backupConsent),
    ).catch((e) => {
      if (e.message === "Daily AI quota reached")
        return fail(
          429,
          "Daily AI quota reached. You can still review and submit manually.",
        );
      if (e.message === "Provider HTTP 429")
        return fail(
          429,
          "AI rate limit reached. Review manually or try later.",
        );
      return fail(503, "Analysis unavailable. Review manually.");
    });
    const analysisId = randomUUID();
    analyses.set(analysisId, { owner, input: JSON.stringify(d), value });
    setTimeout(() => analyses.delete(analysisId), 1800000).unref();
    s.json({
      ...value.result,
      aiProvider: value.provider,
      aiModel: value.modelVersion,
      analysisId,
      latitude: d.latitude,
      longitude: d.longitude,
      description: d.description,
    });
  }),
);
const include = {
  history: { orderBy: { createdAt: "asc" } },
  links: {
    orderBy: { createdAt: "asc" },
    where: { confirmed: true },
    include: { report: { include: { evidence: true, analyses: true } } },
  },
  verifications: {
    orderBy: { createdAt: "desc" },
    include: { assets: true, decision: true },
  },
} satisfies Prisma.CivicIncidentInclude;
type Case = Prisma.CivicIncidentGetPayload<{ include: typeof include }>;
const getCase = (t: Tx, id: string) =>
  t.civicIncident.findFirstOrThrow({ where: { id, archived: false }, include });
const audit = (
  t: Tx,
  userId: string,
  entityId: string,
  action: string,
  metadata: Prisma.InputJsonObject = {},
) =>
  t.auditLog.create({
    data: { userId, entityId, entityType: "incident", action, metadata },
  });
async function transition(
  t: Tx,
  c: Case,
  userId: string,
  status: IncidentStatus,
  note: string,
) {
  const change = await t.civicIncident.updateMany({
    where: { id: c.id, updatedAt: c.updatedAt, archived: false },
    data: {
      status,
      updatedAt: new Date(Math.max(Date.now(), +c.updatedAt + 1)),
    },
  });
  if (!change.count) fail(409, "Case changed. Reload.");
  await t.incidentStatusHistory.create({
    data: { incidentId: c.id, status, note },
  });
  await t.civicReport.updateMany({
    where: { id: { in: c.links.map((l) => l.reportId) } },
    data: { status },
  });
  await audit(t, userId, c.id, note, { status });
}
app.post(
  "/api/reports",
  run(async (r, s) => {
    const {
        priority,
        evidence,
        analysisId,
        summary,
        semanticConsent,
        repairConsent,
        backupConsent,
        ...fields
      } = submission.parse(r.body),
      reporterId = s.locals.user.id;
    const pictures = await owned(reporterId, evidence);
    const a = analysisId ? analyses.get(analysisId) : undefined;
    if (
      analysisId &&
      (!a ||
        a.owner !== reporterId ||
        a.input !== JSON.stringify(draft.parse(r.body)))
    )
      return fail(400, "Refresh the analysis after editing evidence");
    const embedding = await embed(fields.description, semanticConsent);
    const result = await db.$transaction(async (t) => {
      const report = await t.civicReport.create({
        data: { ...fields, reporterId },
      });
      await attach(t, reporterId, evidence, { reportId: report.id });
      for (const pic of pictures)
        await t.evidenceAsset.update({
          where: { id: pic.id },
          data: {
            metadata: {
              ...(pic.metadata as Prisma.JsonObject),
              repairConsent,
              backupConsent,
            },
          },
        });
      if (embedding)
        await t.aIAnalysis.create({
          data: { reportId: report.id, ...embedding },
        });
      if (a)
        await t.aIAnalysis.create({
          data: {
            reportId: report.id,

            ...a.value,
          },
        });
      const incident = await t.civicIncident.create({
        data: {
          title: fields.title,
          category: fields.category,
          latitude: fields.latitude,
          longitude: fields.longitude,
          priority,
          summary: summary || fields.description,
          links: { create: { reportId: report.id, confirmed: true } },
          history: { create: { status: "SUBMITTED", note: "Report received" } },
        },
      });
      await audit(t, reporterId, incident.id, "Created", {
        reportId: report.id,
      });
      return { report, incidentId: incident.id };
    });
    s.status(201).json(result);
  }),
);
const reportInclude = {
  evidence: true,
  links: {
    where: { confirmed: true },
    include: {
      incident: { select: { history: { orderBy: { createdAt: "asc" } } } },
    },
  },
} satisfies Prisma.CivicReportInclude;
app.patch(
  "/api/reports/:id",
  run(async (r, s) => {
    const { title } = z
      .object({ title: z.string().trim().min(4).max(120) })
      .strict()
      .parse(r.body);
    await db.$transaction(async (t) => {
      const report = await t.civicReport.findFirstOrThrow({
        where: {
          id: String(r.params.id),
          reporterId: s.locals.user.id,
          deletedAt: null,
        },
      });
      const link = await t.incidentReportLink.findFirstOrThrow({
        where: { confirmed: true, reportId: report.id },
      });
      const c = await getCase(t, link.incidentId);
      if (c.status !== "SUBMITTED" || c.links.length !== 1)
        return fail(409, "Editing is closed after review or linking");
      await t.civicIncident.update({
        where: { id: c.id, updatedAt: c.updatedAt, archived: false },
        data: { title },
      });
      await t.civicReport.update({ where: { id: report.id }, data: { title } });
      await audit(t, report.reporterId, c.id, "Title corrected", {
        original: report.title,
        title,
      });
    });
    s.json({ ok: true });
  }),
);
app.get(
  ["/api/reports", "/api/reports/:id"],
  run(async (r, s) => {
    const u = s.locals.user;
    const rows = await db.civicReport.findMany({
      where: {
        id: r.params.id as string | undefined,
        reporterId: u.role === "CITIZEN" ? u.id : undefined,
        deletedAt: null,
      },
      include: reportInclude,
      orderBy: { createdAt: "desc" },
    });
    s.json(r.params.id ? rows[0] || fail(404, "Report not found") : rows);
  }),
);
app.post(
  "/api/reports/:id/follow-up",
  run(async (r, s) => {
    const { evidence, note, challenge } = z
      .object({
        evidence: ids,
        note: z.string().trim().min(5).max(180),
        challenge: z.boolean(),
      })
      .parse(r.body);
    const owner = s.locals.user.id;
    await owned(owner, evidence);
    await db.$transaction(async (t) => {
      const link = await t.incidentReportLink.findFirstOrThrow({
        where: {
          reportId: String(r.params.id),
          confirmed: true,
          report: { reporterId: owner },
        },
      });
      const c = await getCase(t, link.incidentId);
      await attach(t, owner, evidence, {
        kind: "FOLLOW_UP",
        reportId: link.reportId,
      });
      await audit(t, owner, c.id, "Citizen evidence", {
        note,
        reportId: link.reportId,
      });
      await transition(
        t,
        c,
        owner,
        challenge || c.status === "RESOLVED_VERIFIED"
          ? "RESOLUTION_DISPUTED"
          : "UNDER_REVIEW",
        "Citizen submitted new evidence",
      );
    });
    s.json({ ok: true });
  }),
);
app.use("/api", (_, s, n) =>
  s.locals.user.role === "CITIZEN"
    ? s.status(403).json({ error: "Reviewer access required" })
    : n(),
);

app.get("/api/admin/health", diagnostics);
const active = { archived: false };
app.get(
  "/api/incidents",
  run(async (r, s) => {
    const q = z
      .object({
        status: z.string().max(40).optional(),
        category: z.nativeEnum(IssueCategory).optional(),
        priority: z.coerce.number().int().min(1).max(3).optional(),
      })
      .parse(r.query);
    const rows = await db.civicIncident.findMany({
      where: { ...active, category: q.category, priority: q.priority },
      include: {
        history: { orderBy: { createdAt: "asc" } },
        _count: { select: { links: { where: { confirmed: true } } } },
      },
      orderBy: { updatedAt: "desc" },
    });
    s.json(rows.filter((c) => !q.status || q.status === c.status));
  }),
);
app.get(
  "/api/dashboard",
  run(async (_, s) => {
    const rows = await db.civicIncident.findMany({
      where: active,
      include: {
        history: { orderBy: { createdAt: "desc" } },
        links: { where: { confirmed: true } },
      },
    });
    const closed = rows.filter((c) => c.status === "RESOLVED_VERIFIED");
    const counts = (key: (c: (typeof rows)[number]) => string) =>
      rows.reduce(
        (m, c) => {
          const k = key(c);
          m[k] = (m[k] || 0) + 1;
          return m;
        },
        {} as Record<string, number>,
      );
    s.json({
      total: rows.length,
      open: rows.length - closed.length,
      resolved: closed.length,
      awaitingVerification: rows.filter(
        (c) => c.status === "AWAITING_VERIFICATION",
      ).length,
      flagged: rows.filter((c) =>
        ["INCONCLUSIVE", "RESOLUTION_DISPUTED"].includes(c.status),
      ).length,
      duplicateReports: rows.reduce((n, c) => n + c.links.length - 1, 0),
      averageHours: closed.length
        ? closed.reduce(
            (n, c) => n + (+c.history[0].createdAt - +c.createdAt),
            0,
          ) /
          closed.length /
          3600000
        : null,
      categories: counts((c) => c.category),
      hotspots: Object.entries(
        counts((c) => c.latitude.toFixed(3) + ", " + c.longitude.toFixed(3)),
      ).filter(([, n]) => n > 1),
      activity: rows
        .flatMap((c) => c.history.map((h) => ({ ...h, incident: c.title })))
        .sort((a, b) => +b.createdAt - +a.createdAt)
        .slice(0, 6),
    });
  }),
);
const point = (c: Case) => {
  const report = c.links[0].report;
  const e = report.analyses.find((a) =>
    ["ollama", "gemini-embedding"].includes(a.provider),
  );
  return {
    ...report,
    embedding: e
      ? {
          model: e.modelVersion,
          vector: (e.result as { vector: number[] }).vector,
        }
      : undefined,
  };
};
async function candidates(c: Case) {
  const others = await db.civicIncident.findMany({
    where: {
      ...active,
      id: { not: c.id },
      category: c.category,
      status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
    },
    include,
  });
  const rejected = await db.incidentReportLink.findMany({
    where: { incidentId: c.id, rejected: true },
  });
  return others
    .flatMap((o) => {
      if (
        o.links.length !== 1 ||
        o.verifications.length ||
        rejected.some((l) => l.reportId === o.links[0].reportId)
      )
        return [];
      const score = match(point(c), point(o));
      const { title, description, evidence, id } = o.links[0].report;
      return score
        ? [
            {
              ...score,
              id: o.id,
              title: o.title,
              report: { id, title, description, evidence },
            },
          ]
        : [];
    })
    .sort((a, b) => b.score - a.score);
}
app.get(
  "/api/incidents/:id",
  run(async (r, s) => {
    const c = await getCase(db, String(r.params.id));
    s.json({
      ...c,
      links: c.links.map((l) => ({
        ...l,
        report: {
          ...l.report,
          analyses: l.report.analyses.filter(
            (a) => !["ollama", "gemini-embedding"].includes(a.provider),
          ),
        },
      })),
      candidates: await candidates(c),
      audit: await db.auditLog.findMany({
        where: { entityId: c.id },
        orderBy: { createdAt: "desc" },
      }),
    });
  }),
);
app.get(
  "/api/incidents/:id/:section",
  run(async (r, s) => {
    const c = await getCase(db, String(r.params.id));
    const part = z
      .enum(["history", "duplicates", "audit"])
      .parse(r.params.section);
    s.json(
      part === "history"
        ? c.history
        : part === "duplicates"
          ? await candidates(c)
          : await db.auditLog.findMany({ where: { entityId: c.id } }),
    );
  }),
);
app.post(
  "/api/incidents/:id/links",
  run(async (r, s) => {
    const { reportId, action } = z
      .object({
        reportId: z.string().cuid(),
        action: z.enum(["link", "reject", "unlink"]),
      })
      .parse(r.body);
    const uid = s.locals.user.id;
    await db.$transaction(async (t) => {
      const c = await getCase(t, String(r.params.id));
      if (["RESOLVED_VERIFIED", "AWAITING_VERIFICATION"].includes(c.status))
        return fail(409, "Finish review or reopen first");
      const key = { incidentId: c.id, reportId };
      if (action === "unlink") {
        if (!c.links.slice(1).some((l) => l.reportId === reportId))
          return fail(409, "Cannot unlink primary report");
        const old = await t.incidentReportLink.findFirstOrThrow({
          where: { reportId, incident: { archived: true } },
          orderBy: { createdAt: "asc" },
        });
        await t.incidentReportLink.update({
          where: { id: old.id },
          data: { confirmed: true },
        });
        await t.civicIncident.update({
          where: { id: old.incidentId },
          data: {
            archived: false,
            status: "UNDER_REVIEW",
            history: {
              create: { status: "UNDER_REVIEW", note: "Report separated" },
            },
          },
        });
        await t.civicReport.update({
          where: { id: reportId },
          data: { status: "UNDER_REVIEW" },
        });
        await audit(t, uid, old.incidentId, "Separated", { from: c.id });
      } else {
        const source = await t.incidentReportLink.findFirstOrThrow({
          where: { reportId, confirmed: true },
        });
        const o = await getCase(t, source.incidentId);
        if (
          o.id === c.id ||
          o.links.length !== 1 ||
          o.verifications.length ||
          !["SUBMITTED", "UNDER_REVIEW"].includes(o.status) ||
          !match(point(c), point(o))
        )
          return fail(409, "No eligible match");
        if (action === "link") {
          await t.civicIncident.update({
            where: { id: o.id, updatedAt: o.updatedAt },
            data: { archived: true },
          });
          await t.incidentReportLink.update({
            where: { id: source.id },
            data: { confirmed: false },
          });
          await audit(t, uid, o.id, "Linked", { to: c.id });
        }
      }
      await t.incidentReportLink.upsert({
        where: { incidentId_reportId: key },
        create: {
          ...key,
          confirmed: action === "link",
          rejected: action !== "link",
        },
        update: { confirmed: action === "link", rejected: action !== "link" },
      });
      await audit(t, uid, c.id, action, { reportId });
      if (action !== "reject")
        await transition(
          t,
          await getCase(t, c.id),
          uid,
          c.status,
          action === "link" ? "Duplicate linked" : "Duplicate separated",
        );
    });
    s.json({ ok: true });
  }),
);
app.post(
  "/api/incidents/:id/status",
  run(async (r, s) => {
    const { status, note } = z
      .object({
        status: z.enum(["UNDER_REVIEW", "IN_PROGRESS", "REQUEST_EVIDENCE"]),
        note: z.string().trim().min(5).max(180),
      })
      .parse(r.body);
    await db.$transaction(async (t) => {
      const c = await getCase(t, String(r.params.id));
      if (["AWAITING_VERIFICATION", "RESOLVED_VERIFIED"].includes(c.status))
        return fail(409, "Decision or citizen challenge required");
      if (status === "REQUEST_EVIDENCE")
        await transition(
          t,
          c,
          s.locals.user.id,
          "UNDER_REVIEW",
          "Evidence requested: " + note.slice(0, 168),
        );
      else await transition(t, c, s.locals.user.id, status, note);
    });
    s.json({ ok: true });
  }),
);
app.post(
  "/api/incidents/:id/verify",
  run(async (r, s) => {
    const { evidence } = z.object({ evidence: ids }).parse(r.body),
      uid = s.locals.user.id;
    const c = await getCase(db, String(r.params.id));
    if (
      !["IN_PROGRESS", "INCONCLUSIVE", "RESOLUTION_DISPUTED"].includes(c.status)
    )
      return fail(409, "Start work before requesting verification");
    const after = await owned(uid, evidence);
    if (after.length !== evidence.length || after.length > 2)
      return fail(400, "Supply one or two repair photos");
    const originals = c.links.flatMap((l) =>
      l.report.evidence.filter((a) => a.kind === "ORIGINAL"),
    );
    const allowed = originals.filter((a) => {
      const m = a.metadata as Prisma.JsonObject;
      return m?.repairConsent === true || m?.synthetic === true;
    });
    const before = (allowed.length ? allowed : originals).slice(0, 3);
    const digest = (a: (typeof after)[number]) =>
      (a.metadata as { digest: string }).digest;
    if (after.some((a) => originals.some((b) => digest(a) === digest(b))))
      return fail(400, "Supply a new repair photo");
    const backupConsent = before.every((a) => {
      const m = a.metadata as Prisma.JsonObject;
      return m?.backupConsent === true || m?.synthetic === true;
    });
    const result = await withMedia([...before, ...after], (files) =>
      compare(
        files.slice(0, before.length),
        files.slice(before.length),
        c.category,
        allowed.length > 0,
        backupConsent,
      ),
    );
    const v = await db.$transaction(async (t) => {
      await transition(
        t,
        c,
        uid,
        "AWAITING_VERIFICATION",
        "Repair submitted for human review",
      );
      const verification = await t.resolutionVerification.create({
        data: {
          ...result,
          incidentId: c.id,
          originals: before.map((a) => a.id),
        },
      });
      await attach(t, uid, evidence, {
        verificationId: verification.id,
        kind: "REPAIR",
      });
      await audit(t, uid, c.id, "Recommendation", {
        verificationId: verification.id,
        outcome: result.outcome,
        model: result.modelVersion,
        provider:
          result.modelVersion === "none"
            ? "manual"
            : result.modelVersion.startsWith("groq/")
              ? "groq"
              : isGemini()
                ? "gemini"
                : "chat-completions",
      });
      return verification;
    });
    s.json(v);
  }),
);
app.post(
  "/api/incidents/:id/verification/decision",
  run(async (r, s) => {
    const { verificationId, outcome, rationale, comparable } = z
      .object({
        verificationId: z.string().cuid(),
        outcome: z.nativeEnum(VerificationOutcome),
        rationale: z.string().trim().min(10).max(1000),
        comparable: z.boolean(),
      })
      .parse(r.body);
    const uid = s.locals.user.id;
    await db.$transaction(async (t) => {
      const c = await getCase(t, String(r.params.id)),
        v = c.verifications[0];
      if (
        c.status !== "AWAITING_VERIFICATION" ||
        !v ||
        v.id !== verificationId ||
        v.reviewState !== "PENDING"
      )
        return fail(409, "No matching pending review");
      if (
        outcome !== "INCONCLUSIVE" &&
        (!comparable || !v.assets.length || !(v.originals as string[]).length)
      )
        return fail(
          400,
          "Confirm matching site and adequate views or choose inconclusive",
        );
      const status =
        outcome === "RESOLVED"
          ? "RESOLVED_VERIFIED"
          : outcome === "INCONCLUSIVE"
            ? "INCONCLUSIVE"
            : "RESOLUTION_DISPUTED";
      await transition(t, c, uid, status, "Reviewer decision: " + outcome);
      await t.resolutionVerification.update({
        where: { id: v.id },
        data: {
          reviewState: outcome === v.outcome ? "REVIEWED" : "OVERRIDDEN",
          decision: { create: { userId: uid, outcome, rationale } },
        },
      });
      await audit(t, uid, c.id, "Human decision", {
        verificationId,
        outcome,
        rationale,
        comparable,
      });
    });
    s.json({ ok: true });
  }),
);
app.use((_r, s) => s.status(404).json({ error: "Unknown endpoint" }));
app.use((e: any, _r: Request, s: Response, _n: NextFunction) => {
  const code =
    e instanceof z.ZodError || e instanceof multer.MulterError
      ? 400
      : e.code === "P2025"
        ? 404
        : ["P2002", "P2034"].includes(e.code)
          ? 409
          : e.status || 500;
  if (code === 500) console.error(e.code || e.name);
  s.status(code).json({
    error:
      e instanceof z.ZodError
        ? e.issues[0].path.join(".") + " " + e.issues[0].message
        : code === 409
          ? "Conflict. Refresh or check email."
          : code === 404
            ? "Record not found"
            : code >= 500
              ? "Service unavailable"
              : e.type
                ? "Invalid request"
                : e.message,
  });
});
export async function expireDrafts() {
  const cutoff = new Date(
    Date.now() -
      z.coerce.number().min(1).default(24).parse(process.env.DRAFT_HOURS) *
        3600000,
  );
  const where = {
    reportId: null,
    verificationId: null,
    createdAt: { lt: cutoff },
  };
  for (const a of await db.evidenceAsset.findMany({ where })) {
    if (
      (await db.evidenceAsset.deleteMany({ where: { ...where, id: a.id } }))
        .count
    )
      await removeMedia(a.path).catch(() =>
        console.warn("Draft cleanup failed", a.path),
      );
  }
}
