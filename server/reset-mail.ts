import nodemailer from "nodemailer";
import { z } from "zod";

type Mailer = {
  provider: "Gmail" | "Resend" | "Brevo";
  send: (to: string, text: string) => Promise<void>;
};
const subject = "Reset your CIVIC EYE password";

export function gmailTransport(user: string, pass: string) {
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
    auth: { user, pass },
  });
}

export function resetMailer(env = process.env): Mailer | null {
  if (env.BREVO_API_KEY) {
    const email = env.RESET_FROM_EMAIL?.trim();
    if (!email || !z.string().email().safeParse(email).success) return null;
    return {
      provider: "Brevo",
      async send(to, text) {
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(12000),
          headers: {
            "api-key": env.BREVO_API_KEY!,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sender: { email, name: "CIVIC EYE" },
            to: [{ email: to }],
            subject,
            textContent: text,
          }),
        });
        if (!response.ok) throw Error("Email delivery failed");
      },
    };
  }
  const user = env.GMAIL_USER?.trim(),
    pass = env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (user || pass) {
    // Incomplete Gmail settings should never silently route recovery links elsewhere.
    if (
      !user ||
      !z.string().email().safeParse(user).success ||
      !pass ||
      !/^[a-zA-Z0-9]{16}$/.test(pass)
    )
      return null;
    return {
      provider: "Gmail",
      async send(to, text) {
        const info = await gmailTransport(user, pass).sendMail({
          from: { name: "CIVIC EYE", address: user },
          to: [{ name: "", address: to }],
          subject,
          text,
        });
        if (info.accepted.length !== 1)
          throw Error("Gmail did not accept the recipient");
      },
    };
  }
  const apiKey = env.RESEND_API_KEY?.trim(),
    from = env.RESET_FROM_EMAIL?.trim();
  if (!apiKey || !from || !z.string().email().safeParse(from).success)
    return null;
  return {
    provider: "Resend",
    async send(to, text) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
      if (!response.ok) throw Error("Email delivery failed");
    },
  };
}
