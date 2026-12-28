import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
// Rectangles in percent, specific to reviewed public evaluation files only.
const spec = {
  "8LE47P": [2, 25, "DRAIN"],
  "9YRHMP": [2, 33, "DRAIN"],
  NHCYB8: [8, 8, "FOOTPATH"],
  AHZ9XR: [
    12,
    10,
    "FOOTPATH",
    [
      [0, 21, 43, 24],
      [40, 12, 60, 28],
      [31, 38, 39, 8],
    ],
    [
      [23, 10, 77, 30],
      [84, 0, 16, 68],
      [0, 23, 33, 16],
    ],
  ],
  DVHENZ: [
    6,
    4,
    "POTHOLE",
    [[54, 30, 46, 16]],
    [
      [29, 0, 55, 53],
      [38, 43, 29, 28],
    ],
  ],
  "3VH4PK": [
    11,
    9,
    "POTHOLE",
    [
      [0, 11, 100, 21],
      [0, 49, 100, 51],
    ],
    [
      [0, 9, 100, 34],
      [0, 36, 45, 8],
    ],
  ],
  DW2YVA: [
    3,
    4,
    "POTHOLE",
    [[72, 0, 28, 34]],
    [
      [0, 0, 17, 78],
      [18, 18, 49, 23],
      [50, 0, 30, 22],
    ],
  ],
  YM2EVD: [
    16,
    30,
    "POTHOLE",
    [
      [0, 16, 100, 21],
      [85, 44, 15, 56],
    ],
    [
      [0, 30, 100, 21],
      [49, 42, 22, 12],
    ],
  ],
  "3LDFVM": [
    3,
    4,
    "POTHOLE",
    [[0, 18, 100, 23]],
    [
      [0, 14, 78, 29],
      [76, 0, 24, 69],
    ],
  ],
  AE78C2: [19, 12, "POTHOLE", [[0, 19, 100, 21]], [[0, 12, 100, 25]]],
  JGWHKL: [36, 100, "POTHOLE"],
  CVCAG2: [
    2,
    2,
    "FOOTPATH",
    [
      [0, 19, 18, 25],
      [0, 94, 100, 6],
      [15, 0, 18, 26],
      [33, 10, 17, 20],
      [60, 0, 35, 40],
    ],
    [[9, 0, 34, 26]],
  ],
};
const dir = "data/repairs/masked-v8/";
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
