export const backupReady = () =>
  process.env.AI_FALLBACK_ENABLED === "true" &&
  !!process.env.GROQ_API_KEY &&
  (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(
    /\/$/,
    "",
  ) === "https://api.groq.com/openai/v1";
export const groqModel = () =>
  process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";
export const whisper = () =>
  process.env.GROQ_AUDIO_MODEL || "whisper-large-v3-turbo";

function state() {
  return {
    calls: 0,
    successes: 0,
    lastSuccess: null as string | null,
    lastError: null as string | null,
    retryAt: 0,
    remainingRequests: null as number | null,
    remainingTokens: null as number | null,
  };
}
export const routes = { primary: state(), groq: state(), whisper: state() };
type Route = keyof typeof routes;
export function resetTime(now: number) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const today = date.format(now);
  let l = now,
    h = now + 26 * 3600000;
  while (h - l > 1) {
    const m = Math.floor((l + h) / 2);
    if (date.format(m) === today) l = m;
    else h = m;
  }
  return h;
}
export class Unavailable extends Error {}
export async function request(route: Route, send: () => Promise<Response>) {
  const s = routes[route];
  if (s.retryAt > Date.now())
    throw new Unavailable(s.lastError || "Provider cooling down");
  s.calls++;
  let response: Response;
  try {
    response = await send();
  } catch (e) {
    s.lastError =
      e instanceof Error && e.name === "TimeoutError"
        ? "Provider timeout"
        : "Provider request failed";
    s.retryAt = Date.now() + 30000;
    throw new Unavailable(s.lastError);
  }
  for (const [key, h] of [
    ["remainingRequests", "x-ratelimit-remaining-requests"],
    ["remainingTokens", "x-ratelimit-remaining-tokens"],
  ] as const) {
    const n = response.headers.get(h);
    if (n !== null && Number.isFinite(Number(n))) s[key] = Number(n);
  }
  if (response.ok) return response;
  const status = response.status;
  const error = await response.json().catch(() => null);
  const daily =
    status === 429 &&
    error?.error?.details?.some?.((d: any) =>
      d.violations?.some?.((v: any) => /PerDay/i.test(v.quotaId)),
    );
  s.lastError = daily ? "Daily AI quota reached" : "Provider HTTP " + status;
  if (status === 429 || status === 408 || status >= 500) {
    const now = Date.now(),
      retry = response.headers.get("retry-after");
    const delay = retry
      ? isNaN(+retry)
        ? Date.parse(retry) - now
        : +retry * 1000
      : 0;
    s.retryAt = Math.max(
      s.retryAt,
      daily
        ? resetTime(now)
        : now + Math.max(1000, delay || (status === 429 ? 60000 : 30000)),
    );
    throw new Unavailable(s.lastError);
  }
  throw Error(s.lastError);
}
export function healthy(route: Route) {
  const s = routes[route];
  s.lastSuccess = new Date().toISOString();
  s.successes++;
  if (s.retryAt <= Date.now()) {
    s.lastError = null;
    s.retryAt = 0;
  }
}
export function routingStatus() {
  return {
    enabled: backupReady(),
    model: groqModel(),
    audio: whisper(),
    routes,
    preferred:
      routes.primary.retryAt > Date.now()
        ? backupReady() && routes.groq.retryAt <= Date.now()
          ? "Groq for approved evidence"
          : "Manual review"
        : "Primary",
  };
}
