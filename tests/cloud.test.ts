import { it, expect, vi, afterEach } from "vitest";
import { v2 as cloud } from "cloudinary";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { EvidenceAsset } from "@prisma/client";
import {
  saveMedia,
  fetchMedia,
  withMedia,
  pathFor,
  removeMedia,
} from "../server/storage";
import { resetMailer } from "../server/reset-mail";
import { checkDeployment } from "../server/production";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const bytes = Buffer.from("sample");
const asset: EvidenceAsset = {
  id: "example",
  kind: "ORIGINAL",
  mimeType: "image/png",
  createdAt: new Date(),
  owner: "example",
  reportId: null,
  verificationId: null,
  path: "sample",
  metadata: {
    bytes: bytes.length,
    digest: createHash("sha256").update(bytes).digest("hex"),
  },
};
it("limits private uploads and disallows overwrite", async () => {
  vi.stubEnv("MEDIA_STORE", "cloudinary");
  cloud.config({ cloud_name: "example", api_key: "test", api_secret: "test" });
  const upload = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        public_id: "civic-eye/sample",
        type: "authenticated",
        bytes: bytes.length,
      }),
    )
    .mockResolvedValueOnce(Response.json({ type: "upload" }, { status: 403 }));
  vi.stubGlobal("fetch", upload);
  await saveMedia("sample", bytes);
  const [url, request] = upload.mock.calls[0];
  expect(url).toBe("https://api.cloudinary.com/v1_1/example/raw/upload");
  expect(request.body.get("type")).toBe("authenticated");
  expect(request.body.get("overwrite")).toBe("false");
  expect(request.body.get("asset_folder")).toBe("civic-eye");
  expect(request.body.has("signature")).toBe(true);
  await expect(saveMedia("bad", bytes)).rejects.toMatchObject({ status: 503 });
  await expect(
    saveMedia("bad", Buffer.alloc(10 * 1024 * 1024)),
  ).rejects.toMatchObject({ status: 413 });
  const destroy = vi
    .spyOn(cloud.uploader, "destroy")
    .mockResolvedValue({ result: "ok" });
  await removeMedia("sample");
  expect(destroy.mock.calls[0][0]).toBe("civic-eye/sample");
});
it.each([
  ["png", "raw"],
  ["jpg", "raw"],
  ["webm", "raw"],
  ["wav", "raw"],
  ["mp4", "raw"],
])("keeps %s evidence authenticated", async (ext, kind) => {
  vi.stubEnv("MEDIA_STORE", "cloudinary");
  cloud.config({ cloud_name: "example", api_key: "test", api_secret: "test" });
  const path = "fixture." + ext;
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        public_id: "civic-eye/" + path,
        type: "authenticated",
        bytes: bytes.length,
      }),
    )
    .mockResolvedValueOnce(new Response(bytes));
  vi.stubGlobal("fetch", request);
  await saveMedia(path, bytes);
  expect(request.mock.calls[0][0]).toContain("/" + kind + "/upload");
  expect(await fetchMedia({ ...asset, path })).toEqual(bytes);
  expect(request.mock.calls[1][0]).toContain("/" + kind + "/authenticated/s--");
});
it("restores evidence, checks digest and discards analysis files even on failure", async () => {
  vi.stubEnv("MEDIA_STORE", "cloudinary");
  cloud.config({ cloud_name: "example", api_key: "test", api_secret: "test" });
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response("sample"))
    .mockResolvedValueOnce(new Response("tamper"));
  vi.stubGlobal("fetch", request);
  let path = "";
  await expect(
    withMedia([asset], async ([a]) => {
      path = pathFor(a);
      expect(await readFile(path)).toEqual(bytes);
      throw Error("analysis failed");
    }),
  ).rejects.toThrow("analysis failed");
  expect(new URL(request.mock.calls[0][0]).searchParams.get("type")).toBe(
    "authenticated",
  );
  await expect(readFile(path)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fetchMedia(asset)).rejects.toThrow("integrity");
});
it("uses HTTPS reset mail and surfaces delivery errors", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", request);
  const mail = resetMailer({
    BREVO_API_KEY: "example",
    RESET_FROM_EMAIL: "sender@example.org",
  })!;
  await mail.send("person@example.org", "reset");
  expect(request.mock.calls[0][0]).toBe("https://api.brevo.com/v3/smtp/email");
  expect(JSON.parse(request.mock.calls[0][1].body).to).toEqual([
    { email: "person@example.org" },
  ]);
  await expect(mail.send("person@example.org", "reset")).rejects.toThrow();
});
it("requires durable storage and strict database TLS on Render", () => {
  const env = {
    NODE_ENV: "production",
    RENDER: "true",
    MEDIA_STORE: "cloudinary",
    CLOUDINARY_URL: "cloudinary://example:example@example",
    JWT_SECRET: "a".repeat(64),
    WEB_ORIGIN: "https://example.org",
    BREVO_API_KEY: "example",
    RESET_FROM_EMAIL: "sender@example.org",
    DATABASE_URL:
      "mysql://example.org/defaultdb?sslaccept=strict&sslcert=/etc/secrets/ca.pem",
  };
  expect(() => checkDeployment(env)).not.toThrow();
  expect(() => checkDeployment({ ...env, MEDIA_STORE: "local" })).toThrow();
  expect(() =>
    checkDeployment({ ...env, DATABASE_URL: "mysql://example.org/defaultdb" }),
  ).toThrow();
});
