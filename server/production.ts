export function checkDeployment(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== "production") return;
  if (env.MEDIA_STORE && !["local", "cloudinary"].includes(env.MEDIA_STORE))
    throw Error("Unknown storage provider");
  if (
    env.MEDIA_STORE === "cloudinary" &&
    !/^cloudinary:\/\/[^:]+:[^@]+@[^/]+/.test(env.CLOUDINARY_URL || "")
  )
    throw Error("Missing private cloud storage configuration");
  if (env.RENDER === "true") {
    if (
      env.MEDIA_STORE !== "cloudinary" ||
      !env.BREVO_API_KEY ||
      !env.RESET_FROM_EMAIL
    )
      throw Error("Render requires persistent media and HTTPS mail");
    const db = new URL(env.DATABASE_URL || "mysql://localhost");
    if (
      db.searchParams.get("sslaccept") !== "strict" ||
      (!db.hostname.endsWith(".tidbcloud.com") &&
        !db.searchParams.get("sslcert"))
    )
      throw Error("Configure strict database TLS with the database CA");
  }
  if (
    env.AI_FALLBACK_ENABLED === "true" &&
    env.GROQ_BASE_URL &&
    env.GROQ_BASE_URL.replace(/\/$/, "") !== "https://api.groq.com/openai/v1"
  )
    throw Error("Configure the supported Groq endpoint for fallback");
  if (
    !env.JWT_SECRET ||
    env.JWT_SECRET.length < 32 ||
    env.JWT_SECRET.startsWith("replace-")
  )
    throw Error("Set a private JWT_SECRET of at least 32 characters");
  if (
    env.RESET_FROM_EMAIL?.toLowerCase().endsWith("@resend.dev") &&
    !env.GMAIL_USER
  )
    throw Error(
      "Resend test senders cannot deliver to all registered accounts",
    );
  if (
    env.TRUSTED_PROXY &&
    ["true", "*", "0.0.0.0/0", "::/0"].includes(env.TRUSTED_PROXY)
  )
    throw Error("Restrict TRUSTED_PROXY to the actual ingress");
  if (
    [env.AI_BASE_URL, env.AI_API_KEY, env.AI_VISION_MODEL].some(Boolean) &&
    ![env.AI_BASE_URL, env.AI_API_KEY, env.AI_VISION_MODEL].every(Boolean)
  )
    throw Error("Configure all vision settings or leave all three blank");
  if (
    env.AI_FALLBACK_ENABLED === "true" &&
    (!env.GROQ_API_KEY || !env.AI_API_KEY)
  )
    throw Error("AI fallback requires primary and backup keys");
  if (
    !Number.isFinite(Number(env.DRAFT_HOURS || 24)) ||
    Number(env.DRAFT_HOURS || 24) < 1
  )
    throw Error("DRAFT_HOURS must be at least one hour");
  if (env.DEMO_MODE === "true")
    throw Error("Disable demo mode before production startup");
  const origin = new URL(env.WEB_ORIGIN || "http://localhost");
  if (origin.protocol !== "https:" || origin.origin !== env.WEB_ORIGIN)
    throw Error("WEB_ORIGIN must be a canonical HTTPS origin");
  if (
    env.AI_API_KEY &&
    new URL(env.AI_BASE_URL || "http://localhost").protocol !== "https:"
  )
    throw Error("Require HTTPS for external AI");
  if (
    !env.DATABASE_URL ||
    !env.DATABASE_URL.startsWith("mysql://") ||
    new URL(env.DATABASE_URL).pathname.endsWith("_test")
  )
    throw Error("Configure a separate production database");
}
