import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
// Rectangles in percent, specific to reviewed public evaluation files only.
const spec = {
  "8LE47P": [2, 25, "DRAIN"],
  "9YRHMP": [2, 33, "DRAIN"],
  AHZ9XR: [51, 54, "FOOTPATH", [], [[82, 0, 18, 68]]],
  DVHENZ: [43, 50, "POTHOLE", [], [[32, 0, 49, 83]]],
  "3VH4PK": [36, 51, "POTHOLE", [[0, 49, 100, 51]]],
  DW2YVA: [38, 46, "POTHOLE", [], [[0, 0, 15, 86]]],
  YM2EVD: [37, 57, "POTHOLE", [[85, 39, 15, 61]]],
  "3LDFVM": [43, 42, "POTHOLE", [], [[77, 0, 23, 78]]],
  AE78C2: [43, 40, "POTHOLE"],
  JGWHKL: [
    36,
    100,
    "POTHOLE",
    [],
    [
      [0, 0, 55, 100],
      [65, 0, 35, 100],
      [55, 0, 10, 80],
    ],
  ],
  NHCYB8: [8, 8, "FOOTPATH"],
  CVCAG2: [49, 45, "FOOTPATH", [[0, 94, 100, 6]]],
};
const dir = "data/repairs/masked/";
await mkdir(dir, { recursive: true });
const manifest = [];
for (const [id, [a, b, category, first = [], second = []]] of Object.entries(
  spec,
)) {
  const hashes = [];
  for (const [key, top, boxes] of [
    ["a", a, first],
    ["b", b, second],
  ]) {
    const input = sharp("data/repairs/2026-" + id + "-" + key + ".jpg")
      .removeAlpha()
      .toColourspace("srgb");
    const {
      data,
      info: { width: w, height: h },
    } = await input.raw().toBuffer({ resolveWithObject: true });
    for (const [x, y, width, height] of [[0, 0, 100, top], ...boxes]) {
      for (
        let j = Math.floor((y * h) / 100);
        j < Math.ceil(((y + height) * h) / 100);
        j++
      )
        data.fill(
          92,
          3 * (j * w + Math.floor((x * w) / 100)),
          3 * (j * w + Math.ceil(((x + width) * w) / 100)),
        );
    }
    const out = await sharp(data, { raw: { width: w, height: h, channels: 3 } })
      .png()
      .toBuffer();
    hashes.push(createHash("sha256").update(out).digest("hex"));
    await writeFile(dir + id + "-" + key + ".png", out);
  }
  manifest.push({ id, category, hashes });
}
await writeFile(dir + "manifest.json", JSON.stringify(manifest));
