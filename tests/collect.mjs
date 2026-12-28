import sharp from "sharp";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const dir = "data/repairs/";
await mkdir(dir, { recursive: true });
const index = dir + "pairs.json";
const rows = JSON.parse(await readFile(index, "utf8").catch(() => "[]"));
const seen = new Set(rows.flatMap((x) => [x.id, ...x.hash, ...x.urls]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(22000),
    redirect: "error",
  });
  if (!r.ok) throw Error(String(r.status));
  return r;
}
let queue = [];
for (let i = 130000; i < 190000 && queue.length < 280; i += 1000) {
  const source =
    "https://publicapi.traffy.in.th/share/teamchadchart/search?limit=1000&offset=" +
    i;
  const { results } = await (await get(source)).json();
  for (const x of results) {
    const id = x.ticket_id,
      urls = [x.photo_url, x.after_photo];
    if (
      !/^\d{4}-[A-Z0-9]+$/.test(id) ||
      x.state !== "เสร็จสิ้น" ||
      x.count_reopen > 0 ||
      urls.some(
        (u) =>
          !/^https:\/\/storage\.googleapis\.com\/traffy_public_bucket\/attachment\/[\w./-]+$/i.test(
            u,
          ),
      ) ||
      seen.has(id)
    )
      continue;
    const t = x.description || "";
    const kind = /หลุม|ผิวจราจร|ถนนชำรุด|ถนนทรุด|ผิวถนน|พื้นถนน/.test(t)
      ? "road"
      : /ทางเท้า|ฟุตบาท|ฝาท่อ|กระเบื้องแตก/.test(t)
        ? "footpath-drain"
        : null;
    if (
      kind &&
      /เป็นหลุม|หลุมบ่อ|หลุมลึก|ถนนชำรุด|ถนนทรุด|ผิวถนนแตก|ฝาท่อแตก|ฝาท่อชำรุด|ทางเท้าชำรุด|ทางเท้าแตก|กระเบื้องแตก|ฟุตบาทแตก|ถนนพัง|ซ่อมถนน|ทางเท้าทรุด|พื้นถนนทรุด|หลุมกลางถนน/.test(
        t,
      ) &&
      !/ขยะ|รถจอด|จอดรถ|หาบเร่|ร้านค้า|สายไฟ|ร้องเรียนเจ้าหน้าที่/.test(t)
    )
      queue.push({ id, urls, kind, source });
  }
  console.log(i, queue.length);
  await wait(550);
}
async function image(url) {
  const r = await get(url);
  if (
    !r.headers.get("content-type")?.startsWith("image/") ||
    Number(r.headers.get("content-length")) > 12000000
  )
    throw Error("media");
  const b = Buffer.from(await r.arrayBuffer());
  const im = sharp(b, { limitInputPixels: 30000000 });
  const { width, height } = await im.metadata();
  if (Math.min(width, height) < 200) throw Error("small");
  return im
    .rotate()
    .resize(720, 720, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer();
}
async function worker() {
  while (queue.length && rows.length < 190) {
    const x = queue.shift();
    try {
      const a = await image(x.urls[0]),
        b = await image(x.urls[1]);
      x.hash = [a, b].map((buf) =>
        createHash("sha256").update(buf).digest("hex"),
      );
      if (
        x.hash[0] === x.hash[1] ||
        [x.id, ...x.urls, ...x.hash].some((k) => seen.has(k)) ||
        rows.length >= 190
      )
        continue;
      [x.id, ...x.urls, ...x.hash].forEach((k) => seen.add(k));
      await writeFile(dir + x.id + "-a.jpg", a);
      await writeFile(dir + x.id + "-b.jpg", b);
      rows.push(x);
      if (rows.length % 10 === 0) {
        console.log("pairs", rows.length);
        await writeFile(index, JSON.stringify(rows));
      }
    } catch (e) {
      if (rows.length < 2) console.log(e.message);
    }
    await wait(500);
  }
}
await Promise.all([worker(), worker(), worker()]);
await writeFile(index, JSON.stringify(rows));
console.log("Total", rows.length);
