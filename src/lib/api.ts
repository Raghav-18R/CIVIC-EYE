const base = import.meta.env.PROD
  ? "/api"
  : import.meta.env.VITE_API_URL || "http://localhost:8799/api";
export type Incident = {
  id: string;
  title: string;
  latitude: number;
  longitude: number;
  status: string;
};
async function request(path: string, init: RequestInit = {}) {
  const r = await fetch(base + path, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
    },
  }).catch((error) => {
    if (error.name === "AbortError") throw error;
    throw Error(
      "Couldn’t reach CIVIC EYE. Check your connection and try again.",
    );
  });
  if (!r.ok) {
    if (r.status === 401 && path != "/auth/login") {
      localStorage.removeItem("civic-role");
      localStorage.removeItem("civic-token");
      location.assign("/login");
    }
    const body = await r.json().catch(() => null);
    const message =
      r.status === 413
        ? "That upload is too large. Choose a smaller file."
        : r.status === 429
          ? "Too many requests. Wait a minute and try again."
          : "The request failed. Please try again.";
    throw Error(typeof body?.error === "string" ? body.error : message);
  }
  return r;
}
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  return (await request(path, init)).json();
}
export async function media(id: string) {
  return (await request("/evidence/" + id)).blob();
}
