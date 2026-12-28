import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import sharp from "sharp";
const dir = resolve("data/field");
await mkdir(dir, { recursive: true });
async function source(file: string, url: string, digest: string) {
  const path = resolve(dir, file);
  let bytes = await readFile(path).catch(() => null);
  const missing = !bytes;
  if (!bytes) {
    const response = await fetch(url);
    if (!response.ok) throw Error(file + " download failed " + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash("sha256").update(bytes).digest("hex").toUpperCase() !== digest)
    throw Error(
      "Source changed. Review photos and privacy crops before testing " + file,
    );
  if (missing) await writeFile(path, bytes);
  return bytes;
}
await source(
  "w0.png",
  "https://www.wolverhampton.gov.uk/sites/default/files/2026-07/Reported-Pothole-before-repair_0.png",
  "D658A29B5271433533193CEC9CD87E7B978A86D0700D242A89898A66E93BDFF1",
);
await source(
  "w1.png",
  "https://www.wolverhampton.gov.uk/sites/default/files/2026-07/Reported-Pothole-after-repair-1_0.png",
  "48C65E79CCD39CCB8CD1B3185858B1F5B3B9346B3EC4EF6C9F1ED36DF2E38E8A",
);
const pdf = await source(
  "s.pdf",
  "https://www.suffolk.gov.uk/asset-library/imported/Additional-Government-Funding-18-19.pdf",
  "C9FE68D8AAD86278B61D5BBAD72C1BF9C9F2DDD9533CB0F55FB9647F1FC40470",
);
// Only this pinned PDF. The four thermal repair JPEG streams are on page 4.
let offset = 0,
  id = 0;
while (id < 12) {
  const start = pdf.indexOf(Buffer.from([255, 216, 255]), offset);
  const end = pdf.indexOf(Buffer.from([255, 217]), start);
  if (start < 0 || end < 0) throw Error("Missing photo");
  offset = end + 2;
  if (offset - start <= 5000) continue;
  if (id >= 8) {
    const im = sharp(pdf.subarray(start, offset));
    const { width, height } = await im.metadata();
    const top = [40, 25, 60, 48][id - 8];
    await im
      .extract({ left: 0, top, width: width!, height: height! - top })
      .png()
      .toFile(resolve(dir, "r" + id + ".png"));
  }
  id++;
}
