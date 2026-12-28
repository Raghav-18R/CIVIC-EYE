import "dotenv/config";
import { gmailTransport, resetMailer } from "../server/reset-mail";

if (resetMailer()?.provider !== "Gmail") {
  console.error(
    "Set GMAIL_USER and the 16-character GMAIL_APP_PASSWORD in .env.",
  );
  process.exitCode = 1;
} else {
  const transport = gmailTransport(
    process.env.GMAIL_USER!.trim(),
    process.env.GMAIL_APP_PASSWORD!.replace(/\s/g, ""),
  );
  try {
    await transport.verify();
    console.log("Gmail SMTP authentication succeeded. No email was sent.");
  } catch (err) {
    console.error(
      (err as { code?: string }).code === "EAUTH"
        ? "Gmail rejected the credentials. Check the sender and App Password."
        : "Cannot connect to Gmail SMTP. Check network access to smtp.gmail.com:465.",
    );
    process.exitCode = 1;
  } finally {
    transport.close();
  }
}
