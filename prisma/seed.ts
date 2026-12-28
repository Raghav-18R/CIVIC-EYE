import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
if (process.env.DEMO_MODE !== "true" || process.env.NODE_ENV === "production")
  throw Error("Demo seed disabled");
const db = new PrismaClient();
for (const name of ["reviewer", "citizen", "neighbor", "resident", "local"]) {
  // Keep a renamed reviewer from acquiring a second, default login.
  if (name === "reviewer" && process.env.NODE_ENV !== "test" &&
      await db.user.findFirst({where:{role:"REVIEWER"},select:{id:true}})) continue;
  await db.user.upsert({
    where: { email: name + "@demo.civic.eye" },
    update: {},
    create: {
      email: name + "@demo.civic.eye",
      name: "Demo " + name,
      passwordHash: await bcrypt.hash("demo-" + name, 12),
      role: name === "reviewer" ? "REVIEWER" : "CITIZEN",
    },
  });
}
await db.$disconnect();
