import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { z } from "zod";
const transform = z.object({
  inliers: z.number(),
  rotation: z.number(),
  scale: z.number(),
  zoomConfirmed: z.boolean().optional(),
  perspectiveConfirmed: z.boolean().optional(),
  spread: z.number(),
  ratio: z.number(),
});
const record = transform.extend({
  contrast: z.number(),
  light: z.number(),
  copy: z.boolean().optional(),
  learned: transform.nullish(),
  visible: transform.nullish(),
});
export type Registration = z.infer<typeof record>;
let active = 0;
export async function register(
  before: string[],
  after: string[],
  masked?: [string[], string[]],
) {
  if (active >= (process.env.RENDER === "true" ? 1 : 3))
    throw Error("Registration busy");
  active++;
  try {
    return await new Promise<Registration[][]>((done, reject) => {
      const child = execFile(
        process.env.CIVIC_PYTHON || "python",
        ["-B", fileURLToPath(new URL("./geometry.py", import.meta.url))],
        {
          windowsHide: true,
          timeout: process.env.RENDER === "true" ? 100000 : 45000,
          maxBuffer: 64000,
          env: {
            PATH: process.env.PATH,
            OPENBLAS_NUM_THREADS: "1",
            OMP_NUM_THREADS: "1",
            SystemRoot: process.env.SystemRoot,
            TEMP: process.env.TEMP,
            PYTHONPATH:
              process.env.NODE_ENV === "production"
                ? ""
                : resolve("data/field-tools"),
            OPENCV_IO_MAX_IMAGE_PIXELS: "24000000",
          },
        },
        (err, out) => {
          if (err) return reject(Error("Registration unavailable"));
          try {
            done(
              record
                .array()
                .length(before.length)
                .array()
                .length(after.length)
                .parse(JSON.parse(out)),
            );
          } catch {
            reject(Error("Invalid registration result"));
          }
        },
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(
        JSON.stringify(masked ? [before, after, masked] : [before, after]) +
          "\n",
      );
    });
  } finally {
    active--;
  }
}
export function geometryIssue(g: Registration) {
  if (g.contrast < 25) return "Insufficient contrast. Retake in even lighting.";
  const l = g.learned;
  if (
    l?.perspectiveConfirmed &&
    l.inliers >= 12 &&
    l.ratio >= 0.18 &&
    l.spread >= 0.015 &&
    l.rotation <= 25 &&
    l.scale >= 0.4 &&
    l.scale <= 2.5
  )
    return null;
  if (
    l?.zoomConfirmed &&
    l.inliers >= 15 &&
    l.ratio >= 0.2 &&
    l.spread >= 0.01 &&
    l.rotation <= 25 &&
    l.scale >= 0.4 &&
    l.scale <= 2.5
  )
    return null;
  if (
    g.learned &&
    g.learned.inliers >= 30 &&
    g.learned.spread >= 0.025 &&
    g.learned.ratio >= 0.2 &&
    g.learned.rotation <= 25 &&
    g.learned.scale >= 0.56 &&
    g.learned.scale <= 1.8
  )
    return null;
  if (g.inliers < 6 || g.spread < 0.02 || g.ratio < 0.4)
    return "Too few distributed matching landmarks. Include fixed surroundings in both views.";
  if (g.rotation > 28 || g.scale < 0.56 || g.scale > 1.8)
    return "Camera rotation or zoom is too different. Retake from a similar distance and direction.";
  return null;
}
export function possibleReplay(g: Registration) {
  // Exposure clipping can defeat pixel correlation. Near-exact feature consensus
  // over a broad area warrants independent evidence even if pixels differ.
  return (
    g.copy ||
    (g.inliers >= 100 &&
      g.ratio >= 0.97 &&
      g.spread >= 0.25 &&
      (g.light > 4 || Math.abs(g.scale - 1) > 0.04 || g.rotation > 1))
  );
}
