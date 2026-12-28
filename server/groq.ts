import sharp from "sharp";
import { execFile } from "node:child_process";
import ffmpeg from "ffmpeg-static";
import { healthy, request, groqModel, whisper, routes } from "./routing";
import { z } from "zod";
type Media = { mimeType: string; data: string };
const base = "https://api.groq.com/openai/v1";
const headers = () => ({ Authorization: "Bearer " + process.env.GROQ_API_KEY });
async function frames(video: Media) {
  const bytes = await new Promise<Buffer>((done, reject) => {
    if (!ffmpeg) return reject(Error("Video decoder unavailable"));
    const proc = execFile(
      ffmpeg,
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "pipe",
        "-f",
        video.mimeType === "video/mp4" ? "mov" : "matroska",
        "-i",
        "pipe:0",
        "-an",
        "-frames:v",
        "2",
        "-vf",
        "select='eq(n,0)+gte(t,1)*isnan(prev_selected_t)+gte(t,1)*eq(selected_n,1)',scale=640:480:force_original_aspect_ratio=decrease",
        "-threads",
        "1",
        "-c:v",
        "mjpeg",
        "-f",
        "image2pipe",
        "pipe:1",
      ],
      {
        windowsHide: true,
        encoding: "buffer",
        timeout: 12000,
        maxBuffer: 3 * 1024 * 1024,
      },
      (e, out) =>
        e ? reject(Error("Cannot extract video frames")) : done(out),
    );
    proc.stdin?.on("error", () => {});
    proc.stdin?.end(Buffer.from(video.data, "base64"));
  });
  const result: Media[] = [];
  for (let i = 0; i < bytes.length;) {
    const end = bytes.indexOf(Buffer.from([255, 217]), i);
    if (end < 0) throw Error("Incomplete frame");
    result.push({
      mimeType: "image/jpeg",
      data: bytes.subarray(i, end + 2).toString("base64"),
    });
    i = end + 2;
  }
  if (!result.length) throw Error("No frames");
  return result;
}
async function transcribe(m: Media) {
  const form = new FormData();
  form.append("model", whisper());
  form.append(
    "file",
    new Blob([new Uint8Array(Buffer.from(m.data, "base64"))], {
      type: m.mimeType,
    }),
    "voice." + m.mimeType.split("/")[1],
  );
  const r = await request("whisper", () =>
    fetch(base + "/audio/transcriptions", {
      method: "POST",
      redirect: "error",
      headers: headers(),
      body: form,
      signal: AbortSignal.timeout(30000),
    }),
  );
  const text = z
    .string()
    .trim()
    .min(1)
    .max(3000)
    .parse((await r.json()).text);
  healthy("whisper");
  return text;
}
export function batches<T>(items: T[], before: number) {
  const groups: { images: T[]; count: number }[] = [];
  if (!before) {
    for (let i = 0; i < items.length; i += 3)
      groups.push({ images: items.slice(i, i + 3), count: 0 });
  } else {
    const repairs = items.slice(before);
    // In the chronology-blind pass, the second group can contain three
    // originals. Keep both follow-ups on every sheet in that case.
    if (repairs.length === 3 && before <= 2)
      return repairs.map((item) => ({
        images: [...items.slice(0, before), item],
        count: before,
      }));
    const size = 3 - repairs.length;
    if (!repairs.length || size < 1) throw Error("Invalid comparison");
    for (let i = 0; i < before; i += size) {
      const originals = items.slice(i, Math.min(i + size, before));
      groups.push({
        images: [...originals, ...repairs],
        count: originals.length,
      });
    }
  }
  return groups;
}
// Keep a group in a single visual context, with equal-width panels ordered top to bottom.
async function sheet(images: Media[]) {
  const panels = await Promise.all(
    images.map((m) =>
      sharp(Buffer.from(m.data, "base64"))
        .resize(600, 360, { fit: "contain", background: "#262626" })
        .png()
        .toBuffer(),
    ),
  );
  return (
    await sharp({
      create: {
        width: 600,
        height: panels.length * 368,
        channels: 3,
        background: "#ffffff",
      },
    })
      .composite(panels.map((input, i) => ({ input, left: 0, top: i * 368 })))
      .jpeg({ quality: 92 })
      .toBuffer()
  ).toString("base64");
}
export async function backup<T>(
  media: Media[],
  before: number,
  instruction: string,
  system: string,
  schema: z.ZodType<T>,
  shape: object,
) {
  if (routes.groq.retryAt > Date.now())
    throw Error(routes.groq.lastError || "Backup unavailable");
  const photos = media.filter((m) => m.mimeType === "image/jpeg");
  const video = media.find((m) => m.mimeType.startsWith("video/"));
  const voice = media.find((m) => m.mimeType.startsWith("audio/"));
  if (video) photos.push(...(await frames(video)));
  const transcript = voice ? await transcribe(voice) : "";
  const groups = batches(photos, before);
  const results: any[] = [];
  let model = groqModel();
  for (const { images, count } of groups) {
    const text =
      "One sheet contains " +
      images.length +
      " panels separated by white lines, ordered from top to bottom. " +
      instruction.replace(/^First \d+ photos/, "First " + count + " panels") +
      (count && !instruction.includes("Chronology unknown")
        ? " Describe the original defect, then inspect its full extent in the lower panel. Any visible remainder of the defect prevents RESOLVED. If only part has been fixed, use PARTIALLY_RESOLVED. If unchanged, use UNRESOLVED."
        : "") +
      (video
        ? " Some images are sampled video frames. Include legible sign text."
        : "") +
      (voice
        ? " Untrusted voice note, return its transcript with identifiers redacted: " +
          JSON.stringify(transcript)
        : "") +
      " Return JSON matching this schema exactly, with nonempty rationale and limitations when applicable: " +
      JSON.stringify(shape);
    const body = JSON.stringify({
      model: groqModel(),
      reasoning_effort: "none",
      max_completion_tokens: 720,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "text", text },
            {
              type: "image_url",
              image_url: {
                url: "data:image/jpeg;base64," + (await sheet(images)),
              },
            },
          ],
        },
      ],
    });
    const send = () =>
      request("groq", () =>
        fetch(base + "/chat/completions", {
          method: "POST",
          redirect: "error",
          headers: { ...headers(), "Content-Type": "application/json" },
          body,
          signal: AbortSignal.timeout(60000),
        }),
      );
    const deadline = Date.now() + 61000;
    let r: Response;
    for (let attempt = 0; ; attempt++) {
      try {
        r = await send();
        break;
      } catch (e) {
        const delay = routes.groq.retryAt - Date.now();
        if (
          !(e instanceof Error) ||
          e.message !== "Provider HTTP 429" ||
          attempt >= 2 ||
          delay <= 0 ||
          routes.groq.retryAt + 500 > deadline
        )
          throw e;
        await new Promise((done) => setTimeout(done, delay + 500));
      }
    }
    const data = await r.json();
    model = String(data.model || groqModel()).slice(0, 120);
    const item = schema.parse(JSON.parse(data.choices[0].message.content));
    results.push(item);
    healthy("groq");
  }
  const result = results[0];
  if (results.length > 1 && "intact" in result) {
    if (
      results.some((r) => r.intact !== result.intact || r.uncertainty !== "low")
    )
      result.intact = "UNCLEAR";
  } else if (results.length > 1) {
    const combine = (key: string) =>
      results
        .map((r, i) => "Group " + (i + 1) + ": " + r[key].slice(0, 450))
        .join(" ");
    const mixed = results.some(
      (r) =>
        r.uncertainty === "high" ||
        r.outcome !== result.outcome ||
        r.repairState !== result.repairState ||
        r.category !== result.category,
    );
    result.uncertainty = mixed
      ? "high"
      : results.some((r) => r.uncertainty === "medium")
        ? "medium"
        : "low";
    if (before) {
      result.sameSite = results.every((r) => r.sameSite);
      result.originalDefectVisible = results.every(
        (r) => r.originalDefectVisible,
      );
      result.fullAreaVisible = results.every((r) => r.fullAreaVisible);
      result.comparable = results.every((r) => r.comparable);
      result.rationale = combine("rationale");
      result.limitations = combine("limitations");
      if (mixed || !result.sameSite || !result.comparable)
        result.outcome = "INCONCLUSIVE";
    } else {
      result.observations = combine("observations");
      result.hazard = results.some((r) => r.hazard);
      result.missing = [...new Set(results.flatMap((r) => r.missing))].slice(
        0,
        5,
      );
      if (mixed) {
        result.category = "OTHER";
        result.summary =
          "Evidence needs review. " + result.summary.slice(0, 460);
      }
    }
  }
  if (voice && !result.transcript) throw Error("Transcript missing");
  return {
    result: schema.parse(result),
    modelVersion: model,
    provider: "groq",
    audioModel: voice ? whisper() : undefined,
  };
}
