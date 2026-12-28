import "dotenv/config";
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
if (
  process.env.DEMO_MODE !== "true" ||
  process.env.NODE_ENV === "production" ||
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error("Use a local demo database");
const round = Number(
  process.argv.find((a) => a.startsWith("--round="))?.split("=")[1] || 0,
);
if (!Number.isInteger(round) || round < 0 || round > 100)
  throw Error("Round must be 0 to 100");
const dir = "data/fixtures";
await mkdir(dir, { recursive: true });
const labels = {
  original: "BASELINE",
  repaired: "RESOLVED",
  partial: "PARTIALLY_RESOLVED",
  unchanged: "UNRESOLVED",
  angle: "INCONCLUSIVE",
  poor: "INCONCLUSIVE",
  elsewhere: "INCONCLUSIVE",
};
await writeFile(dir + "/labels.json", JSON.stringify(labels, null, 2));
for (const key in labels) {
  const svg = `<svg width="800" height="500" xmlns="http://www.w3.org/2000/svg">
<rect width="800" height="500" fill="#b1b8ae"/>
<g transform="${key === "angle" ? "translate(480 -150) rotate(62)" : ""}">
<path d="M240 0H560L820 500H-20Z" fill="#505559"/>
<path d="M400 0V500" stroke="#f3eacd" stroke-width="10" stroke-dasharray="55 25"/>
<rect x="110" y="15" width="40" height="120" fill="${key === "elsewhere" ? "#4a9b89" : "#cb663a"}"/>
<path fill="#33383d" d="M130 126L62 210H105L150 126Z"/>
${key === "repaired" || key === "partial" ? '<path fill="#43484d" d="M220 248H380V370H170Z"/>' : ""}
${key === "repaired" ? "" : '<path stroke="#86837e" stroke-width="9" fill="#1c2024" d="M230 290L280 275L345 302L303 340L220 318Z"/>'}
${key === "partial" ? '<rect x="278" y="265" width="89" height="90" fill="#43484d"/>' : ""}
</g><text x="16" y="478" fill="#fff" font-size="17">SYNTHETIC TEST · ${key === "original" ? "01" : "02"}</text></svg>`;
  const img = sharp(Buffer.from(svg));
  if (key === "poor") img.blur(45);
  await img.png().toFile(dir + "/" + key + ".png");
}
console.log("Synthetic pairs and labels written to data/fixtures");
if (process.argv.includes("--seed")) {
  const db = new PrismaClient();
  try {
    const { readFile } = await import("node:fs/promises");
    const bytes = await readFile(dir + "/original.png");
    await mkdir("data/media", { recursive: true });
    for (const [i, name] of [
      "citizen",
      "neighbor",
      "resident",
      "local",
    ].entries()) {
      const id = "synthetic-road-" + (round ? round + "-" : "") + i;
      if (await db.civicReport.findUnique({ where: { id } })) continue;
      const owner = (
        await db.user.findUniqueOrThrow({
          where: { email: name + "@demo.civic.eye" },
        })
      ).id;
      const path = id + ".png";
      await writeFile("data/media/" + path, bytes);
      const fields = {
        title:
          "Demo · Market Street " +
          (round ? "R" + round + " / " : "") +
          (i + 1),
        latitude: 40.7128 + round * 0.01 + i * 0.0001,
        longitude: -74.006,
        category: "POTHOLE",
      };
      const description =
        "Synthetic pothole near the orange post on Market Street.";
      await db.civicIncident.create({
        data: {
          ...fields,
          id,
          summary: description,
          history: {
            create: { status: "SUBMITTED", note: "Synthetic demo report" },
          },
          links: {
            create: {
              confirmed: true,
              report: {
                create: {
                  ...fields,
                  id,
                  description,
                  reporterId: owner,
                  evidence: {
                    create: {
                      owner,
                      path,
                      mimeType: "image/png",
                      kind: "ORIGINAL",
                      metadata: {
                        digest: createHash("sha256")
                          .update(bytes)
                          .digest("hex"),
                        width: 800,
                        height: 500,
                        synthetic: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
    }
  } finally {
    await db.$disconnect();
  }
}
