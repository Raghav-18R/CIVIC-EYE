import { v2 as cloud } from "cloudinary";
import { type EvidenceAsset } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
export const folder = resolve(
  "data",
  process.env.NODE_ENV === "test" ? "test-media" : "media",
);
export const pathFor = (a: EvidenceAsset) => resolve(folder, a.path);
export const remote = () => process.env.MEDIA_STORE === "cloudinary";
const options = { resource_type: "raw", type: "authenticated" } as const;
const id = (path: string) => "civic-eye/" + path;
export async function saveMedia(path: string, bytes: Buffer) {
  if (!remote()) {
    await mkdir(folder, { recursive: true });
    return writeFile(resolve(folder, path), bytes, { flag: "wx", mode: 0o600 });
  }
  if (bytes.length > 9 * 1024 * 1024)
    throw Object.assign(Error("Choose a file up to 9 MiB."), { status: 413 });
  const config = cloud.config();
  const params = {
    timestamp: String(Math.floor(Date.now() / 1000)),
    type: options.type,
    public_id: id(path),
    overwrite: "false",
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.set(k, v);
  form.set("api_key", config.api_key!);
  form.set(
    "signature",
    cloud.utils.api_sign_request(params, config.api_secret!),
  );
  form.set("file", new Blob([new Uint8Array(bytes)]), path);
  const response = await fetch(
    "https://api.cloudinary.com/v1_1/" +
      encodeURIComponent(config.cloud_name!) +
      "/" +
      options.resource_type +
      "/upload",
    {
      method: "POST",
      body: form,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    },
  );
  const result = await response.json().catch(() => null);
  if (
    !response.ok ||
    !result ||
    result.public_id !== id(path) ||
    result.bytes !== bytes.length ||
    result.type !== options.type ||
    result.existing
  ) {
    const message = String(result?.error?.message || "");
    console.error(
      "Storage upload failed",
      response.status,
      message
        .replace(/[^a-zA-Z ]+/g, " ")
        .split(" ")
        .filter((w: string) =>
          /^(uploads|from|request|requests|origin|server|ip|address|are|forbidden|please|contact|support|permission|permissions|only|can|be|configured|of|by|user|administrator|settings|requires|your|has|been|trusted|must|using|environment|product|free|api|keys|files|in|and|as|file|format|type|is|not|allowed|upload|unsupported|resource|authenticated|public|id|invalid|name|raw|video|image|for|this|account|cloud|extension|denied|access|restricted|unsigned|signed|preset|folder|mode|asset|enabled|blocked|disabled|png|jpg|bin|parameter|key|api|signature|security|policy|plan|on|your|delivery|to|with)$/i.test(
            w,
          ),
        )
        .join(" ")
        .slice(0, 160),
      result
        ? message.match(
            /invalid signature|invalid api_key|unknown api key|invalid cloud name|not allowed|disabled|unsupported|invalid public_id|missing required parameter|invalid extension|invalid resource type|timeout|blocked|not enabled|restricted|access denied|untrusted|not permitted|not supported|not authorized|not approved|suspended|not active|not available|not valid|forbidden/i,
          )?.[0] || "unexpected response"
        : "non-JSON",
    );
    throw Object.assign(Error("Private storage unavailable"), { status: 503 });
  }
}
export async function removeMedia(path: string) {
  if (!remote()) return unlink(resolve(folder, path));
  const result = await cloud.uploader.destroy(id(path), {
    ...options,
    resource_type: options.resource_type,
    invalidate: true,
  });
  if (!["ok", "not found"].includes(result.result))
    throw Error("Cloud deletion failed");
}
export async function fetchMedia(asset: EvidenceAsset) {
  const metadata = asset.metadata as { digest: string; bytes: number };
  if (
    !Number.isSafeInteger(metadata.bytes) ||
    metadata.bytes < 1 ||
    metadata.bytes > 9 * 1024 * 1024
  )
    throw Error("Invalid media length");
  const url =
    asset.path.includes(".")
      ? cloud.url(id(asset.path), {
          resource_type: options.resource_type,
          type: "authenticated",
          secure: true,
          sign_url: true,
        })
      : cloud.utils.private_download_url(id(asset.path), "", {
          ...options,
          expires_at: Math.floor(Date.now() / 1000) + 90,
        });
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok || !response.body)
    throw Object.assign(Error("Evidence unavailable"), { status: 503 });
  const data = Buffer.alloc(metadata.bytes);
  const reader = response.body.getReader();
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > data.length) {
      await reader.cancel();
      throw Error("Oversized media");
    }
    data.set(value, offset);
    offset += value.length;
  }
  if (
    offset !== data.length ||
    createHash("sha256").update(data).digest("hex") !== metadata.digest
  )
    throw Error("Evidence integrity check failed");
  return data;
}
// Each analysis receives private, short-lived copies, independent of concurrent requests.
export async function withMedia<T>(
  assets: EvidenceAsset[],
  run: (files: EvidenceAsset[]) => Promise<T>,
): Promise<T> {
  if (!remote()) return run(assets);
  const copies: EvidenceAsset[] = [];
  try {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    for (const asset of assets) {
      const file = { ...asset, path: randomUUID() };
      const bytes = await fetchMedia(asset);
      copies.push(file);
      await writeFile(pathFor(file), bytes, { mode: 0o600, flag: "wx" });
    }
    return await run(copies);
  } finally {
    for (const file of copies)
      await unlink(pathFor(file)).catch(() =>
        console.warn("Temporary media cleanup failed"),
      );
  }
}

