import { createHmac, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { resetMailer } from "./reset-mail";

const audience = "civic-eye-password-reset";
const claims = z.object({
  sub: z.string().min(1),
  session: z.number().int(),
  email: z.string().email(),
  exp: z.number(),
});
const cooldown = new Map<string, number>();
setInterval(() => {
  for (const [key, until] of cooldown)
    if (until <= Date.now()) cooldown.delete(key);
}, 60000).unref();

export function recovery(db: PrismaClient, secret: string, origin: string) {
  const key = createHmac("sha256", secret).update(audience).digest();
  function verify(token: string) {
    try {
      return claims.parse(
        jwt.verify(token, key, { algorithms: ["HS256"], audience }),
      );
    } catch {
      return null;
    }
  }
  async function deliver(
    email: string,
    mailer: NonNullable<ReturnType<typeof resetMailer>>,
  ) {
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, email: true, session: true },
    });
    if (!user || user.email.endsWith("@demo.civic.eye")) return;
    const token = jwt.sign({ session: user.session, email: user.email }, key, {
      algorithm: "HS256",
      subject: user.id,
      audience,
      jwtid: randomUUID(),
      expiresIn: "15m",
    });
    const link = new URL("/reset-password", origin);
    link.hash = token;
    await mailer.send(
      user.email,
      "Open this link to set a new CIVIC EYE password. It expires in 15 minutes and works once.\n\n" +
        link.href +
        "\n\nIf you did not request this, ignore this email. Never share this link.",
    );
  }
  function request(email: string) {
    const mailer = resetMailer();
    if (!mailer) return false;
    const id = createHmac("sha256", key).update(email).digest("hex");
    if ((cooldown.get(id) || 0) > Date.now()) return true;
    cooldown.set(id, Date.now() + 60000);
    // Keep delivery timing and account existence out of the HTTP response.
    void deliver(email, mailer).catch(() =>
      console.error(
        "Password reset delivery via " +
          mailer.provider +
          " failed. Check email service settings.",
      ),
    );
    return true;
  }
  return { request, verify };
}
