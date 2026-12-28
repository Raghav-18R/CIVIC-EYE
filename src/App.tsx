import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  Routes,
  Route,
  Link,
  useParams,
  useNavigate,
  Navigate,
  useLocation,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { api, media } from "./lib/api";
import { MapPanel } from "./components/MapPanel";
import { LocationPicker } from "./components/LocationPicker";
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
const useData = (path: string) =>
  useQuery<any>({ queryKey: [path], queryFn: () => api(path) });
const post = (path: string, data: any) =>
  api<any>(path, {
    method: "POST",
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
const categories = [
  "POTHOLE",
  "STREETLIGHT",
  "WASTE",
  "DRAIN",
  "FOOTPATH",
  "OTHER",
];
const outcomes = [
  "INCONCLUSIVE",
  "UNRESOLVED",
  "PARTIALLY_RESOLVED",
  "RESOLVED",
];
const options = (list: string[]) =>
  list.map((x) => (
    <option key={x} value={x}>
      {x.replaceAll("_", " ")}
    </option>
  ));
const status = (x: string) => (
  <span className={"status " + x.toLowerCase()}>{x.replaceAll("_", " ")}</span>
);
const date = (v: string) => new Date(v).toLocaleString();
function Action({
  children,
  submit,
  label,
}: {
  children?: ReactNode;
  submit: (d: FormData) => Promise<any>;
  label: string;
}) {
  const [msg, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      className="report-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        wait(true);
        set("");
        try {
          await submit(new FormData(form));
          await client.invalidateQueries();
          set("Saved");
          form.reset();
        } catch (e: any) {
          set(e.message);
        } finally {
          wait(false);
        }
      }}
    >
      {children}
      <button disabled={busy} className="button primary">
        {busy ? "Working…" : label}
      </button>
      <p role="status">{msg}</p>
    </form>
  );
}
function PasswordHelp({ reset = false }: { reset?: boolean }) {
  const [token] = useState(() => window.location.hash.slice(1));
  const [done, finish] = useState(false);
  useEffect(() => {
    if (reset && token)
      history.replaceState(history.state, "", location.pathname);
  }, [reset, token]);
  return (
    <main className="auth">
      <div className="password-help">
        <h2>
          {done
            ? reset
              ? "Password updated"
              : "Check your email"
            : reset
              ? "Choose a new password"
              : "Forgot password?"}
        </h2>
        {done ? (
          <p role="status">
            {reset
              ? "All previous sessions have ended. Sign in with your new password."
              : "If the address is registered, a reset link will be sent. It expires in 15 minutes. Check your spam folder too."}
          </p>
        ) : reset && !token ? (
          <p>Open the link in your email or request a new one.</p>
        ) : (
          <Action
            label={reset ? "Reset password" : "Send reset link"}
            submit={async (d) => {
              if (reset) {
                if (d.get("password") !== d.get("confirm"))
                  throw Error("Passwords do not match.");
                await post("/auth/reset-password", {
                  token,
                  password: d.get("password"),
                });
                localStorage.removeItem("civic-role");
                localStorage.removeItem("civic-token");
                client.clear();
              } else
                await post("/auth/forgot-password", {
                  email: String(d.get("email")).trim(),
                });
              finish(true);
            }}
          >
            {reset ? (
              <>
                <label>
                  New password
                  <input
                    required
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                  />
                </label>
                <small>Use at least 8 characters.</small>
                <label>
                  Confirm new password
                  <input
                    required
                    type="password"
                    name="confirm"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                  />
                </label>
              </>
            ) : (
              <>
                <p>Enter the email address you used to sign in to CIVIC EYE.</p>
                <label>
                  Registered email
                  <input
                    required
                    autoComplete="email"
                    type="email"
                    name="email"
                    maxLength={180}
                  />
                </label>
              </>
            )}
          </Action>
        )}
        {reset && !done && (
          <Link className="button" to="/forgot-password">
            Request a new link
          </Link>
        )}
        <Link className="button" to="/login">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
function Auth() {
  const [reg, toggle] = useState(false);
  return (
    <main className="auth">
      <div>
        <h2>{reg ? "Citizen registration" : "Sign in"}</h2>
        <Action
          key={String(reg)}
          label={reg ? "Create citizen account" : "Sign in"}
          submit={async (d) => {
            const values = Object.fromEntries(d);
            if (reg) await post("/auth/register", values);
            const a = await post("/auth/login", values);
            localStorage.removeItem("civic-token");
            localStorage.setItem("civic-role", a.user.role);
            location.assign(
              a.user.role === "CITIZEN" ? "/reports" : "/dashboard",
            );
          }}
        >
          {reg && (
            <label>
              Name
              <input required name="name" />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Password
            <input name="password" type="password" minLength={8} required />
          </label>
          {!reg && (
            <Link className="forgot-link" to="/forgot-password">
              Forgot password?
            </Link>
          )}
        </Action>
        <button className="button" onClick={() => toggle(!reg)}>
          {reg ? "Back to login" : "Register as a citizen"}
        </button>
      </div>
    </main>
  );
}
function Asset({ a }: { a: any }) {
  const [url, set] = useState("");
  useEffect(() => {
    let live = true,
      src = "";
    media(a.id)
      .then((b) => {
        if (live) {
          src = URL.createObjectURL(b);
          set(src);
        }
      })
      .catch(() => set("error"));
    return () => {
      live = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [a.id]);
  return !url ? (
    "Loading…"
  ) : url === "error" ? (
    "Media unavailable"
  ) : a.mimeType.startsWith("image") ? (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={a.kind + " evidence"} />
    </a>
  ) : a.mimeType.startsWith("audio") ? (
    <audio controls src={url} />
  ) : (
    <video controls src={url} />
  );
}
function Files({ items }: { items: any[] }) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false);
  useEffect(() => {
    if (!container.current || visible) return;
    if (!window.IntersectionObserver) {
      show(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          show(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [visible]);
  return (
    <div className="files" ref={container}>
      {items.map((a) => (
        <figure key={a.id}>
          {visible ? (
            <Asset a={a} />
          ) : (
            <div style={{ minHeight: 100 }}>Evidence preview</div>
          )}
          <figcaption>
            {a.kind} · {date(a.createdAt)}{" "}
            {a.metadata?.width && a.metadata.width + " × " + a.metadata.height}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
const photos = (
  <label>
    Photos · JPEG, PNG or WebP ·{" "}
    {import.meta.env.VITE_CLOUD_MEDIA === "true" ? "9" : "12"} MiB each
    <input
      required
      multiple
      type="file"
      name="file"
      accept="image/png,image/jpeg,image/webp"
    />
  </label>
);
function RepairPreview({ items }: { items: any[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [original, setOriginal] = useState(0);
  const [opacity, setOpacity] = useState(50);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  return (
    <div
      onChange={(e) => {
        const field = e.target;
        if (field instanceof HTMLInputElement && field.type === "file") {
          const files = Array.from(field.files ?? []);
          field.setCustomValidity(
            files.length > 2 ? "Choose at most two repair photos." : "",
          );
          setUrls(
            files
              .slice(0, 2)
              .filter(
                (f) =>
                  /^image\/(jpeg|png|webp)$/.test(f.type) &&
                  f.size <= 12 * 1024 * 1024,
              )
              .map((f) => URL.createObjectURL(f)),
          );
        }
      }}
    >
      {photos}
      {urls.length > 0 && items[original] && (
        <section>
          <h4>Check framing before upload</h4>
          <p>
            Slide between views. If fixed landmarks shift or the repair falls
            outside the frame, retake from a safe position. This preview stays
            on your device.
          </p>
          {items.length > 1 && (
            <label>
              Reference image
              <select
                value={original}
                onChange={(e) => setOriginal(Number(e.target.value))}
              >
                {items.map((a, i) => (
                  <option key={a.id} value={i}>
                    Original {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Repair photo opacity · {opacity}%
            <input
              type="range"
              min="0"
              max="100"
              value={opacity}
              onChange={(e) => setOpacity(+e.target.value)}
            />
          </label>
          {urls.map((url, i) => (
            <div key={url} className="repair-preview">
              <Asset key={items[original].id} a={items[original]} />
              <img
                src={url}
                alt={"Repair preview " + (i + 1)}
                style={{ opacity: opacity / 100 }}
              />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
async function upload(d: FormData, previews?: any[]) {
  const ids = [];
  for (const f of d.getAll("file"))
    if (f instanceof File && f.size) {
      const data = new FormData();
      data.append("file", f);
      const uploaded = await post("/evidence", data);
      previews?.push(uploaded);
      ids.push(uploaded.id);
    }
  return ids;
}
import { Capture } from "./components/Capture";
function Report() {
  const [point, setPoint] = useState<[string, string]>(["", ""]);
  const [device, setDevice] = useState(false);
  const [locating, locate] = useState(false);
  const [locationInfo, showLocation] = useState("");
  const [capturing, capture] = useState(false);
  const [draft, set] = useState<any>(),
    [error, msg] = useState(""),
    [busy, wait] = useState(false);
  const health = useData("/health"),
    nav = useNavigate();
  return (
    <main className="form-page">
      <p className="eyebrow">CITIZEN REPORT / {draft ? "02" : "01"}</p>
      <h2>{draft ? "Review your report" : "Document an issue"}</h2>
      <form
        hidden={!!draft}
        className="report-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (capturing || busy || locating) return;
          const d = new FormData(e.currentTarget);
          const typed = String(d.get("description") || "").trim();
          const voice = d
            .getAll("file")
            .some(
              (f) =>
                f instanceof File && f.size > 0 && f.type.startsWith("audio/"),
            );
          if (!typed && !voice) {
            msg("Enter a description or attach a voice note.");
            return;
          }
          wait(true);
          msg("");
          try {
            const previews: any[] = [];
            const base = {
              description: typed || "See attached voice note.",
              backupConsent: d.has("backupConsent"),
              latitude: Number(d.get("latitude")),
              longitude: Number(d.get("longitude")),
              evidence: await upload(d, previews),
            };
            let result: any = {};
            if (d.has("ai"))
              try {
                result = await post("/ai/analyze", base);
              } catch (e: any) {
                msg(e.message);
              }
            set({
              ...base,
              ...result,
              semanticConsent: d.has("semantic"),
              repairConsent: d.has("repairConsent"),
              previews,
              title: d.get("title"),
              category: result.category || d.get("category"),
            });
          } catch (e: any) {
            msg(e.message);
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          Short title
          <input name="title" required minLength={4} maxLength={120} />
        </label>
        <label>
          What did you see? You can attach a voice note instead.
          <textarea name="description" minLength={10} maxLength={2000} />
        </label>
        <label>
          Issue type<select name="category">{options(categories)}</select>
        </label>
        {photos}
        <small>
          From a safe spot, include the entire defect and two fixed landmarks
          such as a curb corner and a drain. Add a close view if useful. Avoid
          faces and number plates.
        </small>
        <Capture kind="video" locked={capturing || busy} onBusy={capture} />
        <Capture kind="audio" locked={capturing || busy} onBusy={capture} />
        <section className="location-fields" aria-labelledby="location-heading">
          <h3 id="location-heading">Location</h3>
          <div className="two">
            {["latitude", "longitude"].map((k, i) => (
              <label key={k}>
                {i ? "Longitude" : "Latitude"}
                <input
                  type="number"
                  name={k}
                  value={point[i]}
                  readOnly={locating || busy}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    setPoint(([lat, lng]) => (i ? [lat, value] : [value, lng]));
                    setDevice(false);
                    showLocation(
                      "Check the manually entered coordinates before submitting.",
                    );
                  }}
                  step="any"
                  required
                  min={i ? -180 : -90}
                  max={i ? 180 : 90}
                />
              </label>
            ))}
          </div>
          <label className="use-device">
            <input
              type="checkbox"
              checked={device}
              disabled={locating || busy}
              onChange={(e) => {
                const form = e.currentTarget.form!;
                if (!e.currentTarget.checked) {
                  setDevice(false);
                  showLocation("");
                  setPoint(["", ""]);
                  return;
                }
                if (!navigator.geolocation)
                  return showLocation(
                    "Location is unavailable here. Use HTTPS or localhost, or enter coordinates manually.",
                  );
                setDevice(true);
                locate(true);
                showLocation("Finding your position…");
                navigator.geolocation.getCurrentPosition(
                  ({ coords }) => {
                    locate(false);
                    if (!form.isConnected) return;
                    setPoint([
                      coords.latitude.toFixed(6),
                      coords.longitude.toFixed(6),
                    ]);
                    showLocation(
                      "Location found. Estimated accuracy ±" +
                        Math.ceil(coords.accuracy) +
                        " m. Check that this is the issue location.",
                    );
                  },
                  (err) => {
                    setDevice(false);
                    locate(false);
                    showLocation(
                      (err.code === 1
                        ? "Location permission denied. Allow location in browser and device settings."
                        : err.code === 3
                          ? "Location request timed out."
                          : "Location unavailable.") +
                        " Enter coordinates manually or try again.",
                    );
                  },
                  { timeout: 10000, enableHighAccuracy: true, maximumAge: 0 },
                );
              }}
            />{" "}
            Use current location
          </label>
          <p role="status" aria-live="polite">
            {locationInfo}
          </p>
          <LocationPicker
            point={point}
            locked={locating || busy}
            onPick={(lat, lng) => {
              setDevice(false);
              setPoint([lat.toFixed(6), lng.toFixed(6)]);
              showLocation("Pin placed. Check the location before submitting.");
            }}
          />
        </section>
        {health.data?.aiConfigured ? (
          <label>
            <input name="ai" type="checkbox" />
            Send description and photos
            {health.data.multimodal
              ? " plus any attached video and voice recording to Google Gemini"
              : ""}{" "}
            for AI suggestions. Use non-sensitive evidence only.
          </label>
        ) : (
          <p>Manual entry · AI unavailable</p>
        )}
        {health.data?.multimodal && health.data.aiConfigured && (
          <label>
            <input type="checkbox" name="semantic" />
            Send the description to Google for semantic duplicate matching when
            I submit.
          </label>
        )}
        <label>
          <input name="repairConsent" type="checkbox" />
          Allow the AI provider to compare my original photos with repair
          evidence later. Otherwise reviewers inspect them manually.
        </label>
        {health.data?.routing?.enabled && (
          <label>
            <input type="checkbox" name="backupConsent" />
            Allow Groq as a backup if Gemini is unavailable. This applies only
            to AI tasks you approved above. For report analysis Groq may receive
            photos, text, voice notes and video frames. Repair comparison uses
            photos only.
          </label>
        )}
        <button
          className="button primary"
          disabled={busy || capturing || locating}
        >
          {busy ? "Preparing…" : "Review evidence"}
        </button>
      </form>
      {draft && (
        <Action
          label="Confirm location and submit"
          submit={async (d) => {
            await post("/reports", {
              ...draft,
              previews: undefined,
              ...Object.fromEntries(d),
              priority: Number(d.get("priority")),
            });
            nav("/reports");
          }}
        >
          <p>
            {draft.description} · {draft.latitude}, {draft.longitude}
          </p>
          <Files items={draft.previews} />
          {draft.analysisId && (
            <div className="finding">
              AI suggestions · {draft.aiProvider} · {draft.aiModel} ·{" "}
              {draft.uncertainty} uncertainty
              <p>{draft.observations}</p>
              {draft.transcript && <p>Voice transcript · {draft.transcript}</p>}
              {draft.missing.map((m: string) => (
                <p key={m}>{m}</p>
              ))}
            </div>
          )}
          <label>
            Title
            <input
              name="title"
              defaultValue={draft.title}
              minLength={4}
              maxLength={120}
              required
            />
          </label>
          <label>
            Summary
            <textarea
              name="summary"
              defaultValue={draft.summary || draft.description.slice(0, 500)}
              maxLength={500}
              minLength={4}
              required
            />
          </label>
          <label>
            Category
            <select name="category" defaultValue={draft.category}>
              {options(categories)}
            </select>
          </label>
          <label>
            Priority · 3 for immediate hazards, 2 routine, 1 minor
            <select name="priority" defaultValue={draft.priority || 2}>
              {options(["1", "2", "3"])}
            </select>
          </label>
          <button
            className="button"
            type="button"
            onClick={() => set(undefined)}
          >
            Edit evidence
          </button>{" "}
        </Action>
      )}
      <p role="alert">{error}</p>
    </main>
  );
}
function Timeline({ items }: { items: any[] }) {
  return (
    <>
      {items.map((h) => (
        <div className="timeline" key={h.id}>
          {status(h.status)}
          <p>
            {h.incident} {h.note}
            <small>{date(h.createdAt)}</small>
          </p>
        </div>
      ))}
    </>
  );
}
function Reports() {
  const { data, error } = useData("/reports");
  return (
    <main className="page">
      <Link to="/report">+ New report</Link>
      <h2>My reports</h2>
      {error?.message}
      {data?.length === 0 && "No reports yet."}
      {data?.map((r: any) => (
        <section className="card" key={r.id}>
          {status(r.status)}
          <h3>{r.title}</h3>
          {r.status === "SUBMITTED" && (
            <details>
              <summary>Correct report title</summary>
              <Action
                label="Save title"
                submit={(d) =>
                  api("/reports/" + r.id, {
                    method: "PATCH",
                    body: JSON.stringify({ title: d.get("title") }),
                  })
                }
              >
                <label>
                  New title
                  <input
                    required
                    name="title"
                    minLength={4}
                    maxLength={120}
                    defaultValue={r.title}
                  />
                </label>
              </Action>
            </details>
          )}
          <p>{r.description}</p>
          <Files items={r.evidence} />
          {r.links[0].incident.history
            .at(-1)
            ?.note?.startsWith("Evidence requested:") && (
            <p role="status" className="notice">
              {r.links[0].incident.history.at(-1).note}
            </p>
          )}
          <Timeline items={r.links[0].incident.history} />
          <details>
            <summary>Add evidence or challenge a decision</summary>
            <Action
              label="Send follow-up"
              submit={async (d) =>
                post("/reports/" + r.id + "/follow-up", {
                  note: d.get("note"),
                  challenge: d.has("challenge"),
                  evidence: await upload(d),
                })
              }
            >
              {photos}
              <label>
                What changed?
                <textarea required name="note" minLength={5} maxLength={180} />
              </label>
              <label>
                <input type="checkbox" name="challenge" />
                Dispute resolution and reopen
              </label>
            </Action>
          </details>
        </section>
      ))}
    </main>
  );
}

function Dashboard() {
  const { data: d, error } = useData("/dashboard"),
    rows = useData("/incidents"),
    health = useData("/health");
  const [filters, set] = useState<Record<string, string>>({});
  const path = useLocation().pathname;
  if (!d || !rows.data)
    return (
      <main className="page">
        {error?.message || rows.error?.message || "Loading desk…"}
      </main>
    );
  const list = rows.data.filter((c: any) =>
    Object.entries(filters).every(([k, v]) => !v || String(c[k]) === v),
  );
  return (
    <main className="page">
      <p className="eyebrow">
        {health.data?.demo ? "LOCAL DEMO" : "OPERATIONS"} / MYSQL
      </p>
      <h2>
        {path === "/map"
          ? "Map & hotspots"
          : path === "/incidents"
            ? "Incident queue"
            : "Situation desk"}
      </h2>
      <div className="row">
        <Link to="/dashboard">Overview</Link>
        <Link to="/incidents">Incidents</Link>
        <Link to="/map">Map explorer</Link>
        <Link to="/settings">AI status</Link>
      </div>
      {path === "/dashboard" && (
        <section className="metrics">
          {Object.entries({
            Incidents: d.total,
            Open: d.open,
            Resolved: d.resolved,
            "Awaiting review": d.awaitingVerification,
            Flagged: d.flagged,
            "Duplicates linked": d.duplicateReports,
            "Mean resolution":
              d.averageHours == null ? "—" : d.averageHours.toFixed(2) + "h",
          }).map(([k, v]) => (
            <div className="metric" key={k}>
              <small>{k}</small>
              <b>{String(v)}</b>
            </div>
          ))}
        </section>
      )}
      <div className="filters">
        {["status", "category", "priority"].map((k) => (
          <select
            key={k}
            aria-label={k}
            value={filters[k] || ""}
            onChange={(e) => set({ ...filters, [k]: e.target.value })}
          >
            <option value="">All · {k}</option>
            {options([
              ...new Set<string>(rows.data.map((c: any) => String(c[k]))),
            ])}
          </select>
        ))}
      </div>
      {path !== "/incidents" && (
        <div className="grid">
          <section className="card">
            <h3>Field map · {list.length}</h3>
            <MapPanel incidents={list} />
          </section>
          <section className="card">
            <h3>All categories</h3>
            {Object.entries(d.categories).map(([k, v]) => (
              <p key={k}>
                {k} · {String(v)}
              </p>
            ))}
            <h3>Recurring locations</h3>
            {d.hotspots.length
              ? d.hotspots.map(([k, n]: any) => (
                  <p key={k}>
                    {k} · {n} cases
                  </p>
                ))
              : "No repeated grid cells"}
          </section>
        </div>
      )}
      <section className="card overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Incident</th>
              <th>Reports</th>
              <th>Priority</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c: any) => (
              <tr key={c.id}>
                <td>
                  <Link to={"/incidents/" + c.id}>{c.title}</Link>
                  <small>{c.summary}</small>
                </td>
                <td>{c._count.links}</td>
                <td>P{c.priority}</td>
                <td>{status(c.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p>No matching incidents.</p>}
      </section>
      {path === "/dashboard" && (
        <section className="card">
          <h3>Recent activity</h3>
          <Timeline items={d.activity} />
        </section>
      )}
    </main>
  );
}
function Pair({ before, after }: { before: any[]; after: any[] }) {
  const [zoom, set] = useState(1);
  return (
    <>
      <label>
        Shared zoom
        <input
          type="range"
          min="1"
          max="3"
          step=".1"
          value={zoom}
          onChange={(e) => set(Number(e.target.value))}
        />
      </label>
      <div className="compare">
        {[before, after].map((items, i) => (
          <div key={i}>
            <small>{i ? "REPAIR" : "ORIGINAL"}</small>
            {items.map((a) => (
              <div
                className="frame"
                key={a.id}
                style={{ "--scale": zoom } as any}
              >
                <Asset a={a} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
function Detail() {
  const path = "/incidents/" + useParams().id;
  const { data: c, error } = useData(path);
  if (!c)
    return <main className="page">{error?.message || "Loading case…"}</main>;
  const evidence = c.links.flatMap((l: any) => l.report.evidence);
  const editable = !["AWAITING_VERIFICATION", "RESOLVED_VERIFIED"].includes(
    c.status,
  );
  const link = (reportId: string, action: string) => (
    <Action
      label={action}
      submit={() => post(path + "/links", { reportId, action })}
    />
  );
  return (
    <main className="page">
      <Link to="/dashboard">← Situation desk</Link>
      <p className="eyebrow">
        {c.category} / {c.latitude}, {c.longitude}
      </p>
      <h2>{c.title}</h2>
      {status(c.status)}
      <p>{c.summary}</p>
      <div className="grid">
        <div>
          <section className="card">
            <h3>Evidence verification</h3>
            {["IN_PROGRESS", "INCONCLUSIVE", "RESOLUTION_DISPUTED"].includes(
              c.status,
            ) && (
              <Action
                label="Submit for comparison"
                submit={async (d) =>
                  post(path + "/verify", { evidence: await upload(d) })
                }
              >
                <p>
                  Add one or two new repair photos. Only approved original
                  photos are sent with repair photos for AI comparison. A human
                  decision is required. When the reporter permits it, Groq can
                  compare these images if Gemini is unavailable.
                </p>
                <details>
                  <summary>
                    Check the original framing before taking photos
                  </summary>
                  <Files
                    items={evidence
                      .filter((a: any) => a.kind === "ORIGINAL")
                      .slice(0, 3)}
                  />
                  <p>
                    Stay off the roadway. Match the direction, distance and
                    fixed landmarks from a safe position. Keep the entire repair
                    visible in even light. Avoid glare, heavy shadows,
                    screenshots and collages. Use a new photo for each view.
                  </p>
                </details>
                <RepairPreview
                  items={evidence.filter(
                    (a: any) =>
                      a.kind === "ORIGINAL" && a.mimeType.startsWith("image/"),
                  )}
                />
              </Action>
            )}
            {!c.verifications.length && (
              <p>Start work to enable repair verification.</p>
            )}
            {c.verifications.map((v: any, i: number) => (
              <article className="finding" key={v.id}>
                <Pair
                  before={evidence.filter((a: any) =>
                    v.originals.includes(a.id),
                  )}
                  after={v.assets}
                />
                <small>
                  {date(v.createdAt)} · {v.modelVersion} · {v.promptVersion}
                </small>
                <p>Recommendation {status(v.outcome)}</p>
                <b>{v.confidenceLabel}</b>
                <p>{v.rationale}</p>
                <p>{v.limitations}</p>
                {v.decision ? (
                  <>
                    <h3>Human decision · {v.reviewState}</h3>
                    {status(v.decision.outcome)}
                    <p>{v.decision.rationale}</p>
                  </>
                ) : i === 0 && c.status === "AWAITING_VERIFICATION" ? (
                  <Action
                    label="Record human decision"
                    submit={(d) =>
                      post(path + "/verification/decision", {
                        verificationId: v.id,
                        outcome: d.get("outcome"),
                        rationale: d.get("rationale"),
                        comparable: d.has("comparable"),
                      })
                    }
                  >
                    <label>
                      Confirm or override
                      <select name="outcome">{options(outcomes)}</select>
                    </label>
                    <label>
                      <input type="checkbox" name="comparable" />I checked the
                      same site and issue are clearly visible in both views
                    </label>
                    <label>
                      Explain the visible evidence
                      <textarea
                        required
                        minLength={10}
                        maxLength={1000}
                        name="rationale"
                      />
                    </label>
                  </Action>
                ) : (
                  <p>Superseded by new evidence</p>
                )}
              </article>
            ))}
          </section>
          <section className="card">
            <h3>Source reports · {c.links.length}</h3>
            {c.links.map(({ report: r }: any, i: number) => (
              <article key={r.id}>
                <b>{r.title}</b>
                <p>{r.description}</p>
                <Files items={r.evidence} />
                {r.analyses
                  .filter((a: any) => !a.result.vector)
                  .map((a: any) => (
                    <div className="finding" key={a.id}>
                      AI · {a.provider} · {a.modelVersion} · {a.result.category}
                      {a.result.transcript && (
                        <p>Voice transcript · {a.result.transcript}</p>
                      )}
                      <p>{a.result.summary}</p>
                      {a.result.observations}
                    </div>
                  ))}
                {i > 0 && editable && link(r.id, "unlink")}
              </article>
            ))}
          </section>
        </div>
        <div>
          {editable && (
            <section className="card">
              <h3>Manage incident</h3>
              <Action
                label="Update case"
                submit={(d) => post(path + "/status", Object.fromEntries(d))}
              >
                <label>
                  Next stage
                  <select name="status">
                    {options([
                      "IN_PROGRESS",
                      "UNDER_REVIEW",
                      "REQUEST_EVIDENCE",
                    ])}
                  </select>
                </label>
                <label>
                  Public update or evidence request
                  <textarea
                    name="note"
                    required
                    minLength={5}
                    maxLength={180}
                  />
                </label>
              </Action>
              <h3>Possible duplicates · {c.candidates.length}</h3>
              {c.candidates.map((m: any) => (
                <article key={m.id}>
                  <Link to={"/incidents/" + m.id}>{m.title}</Link>
                  <p>
                    {m.meters} m · {m.days} days · rank score {m.score} ·{" "}
                    {m.semantic == null ? "keywords" : "semantic"}
                  </p>
                  <p>{m.report.description}</p>
                  <Files items={m.report.evidence} />
                  <div className="row">
                    {link(m.report.id, "link")}
                    {link(m.report.id, "reject")}
                  </div>
                </article>
              ))}
            </section>
          )}
          <section className="card">
            <h3>Case history</h3>
            <Timeline items={c.history} />
          </section>
          <details className="card">
            <summary>Audit log</summary>
            {c.audit.map((a: any) => (
              <p key={a.id}>
                {a.action}
                <small>
                  {date(a.createdAt)} · {a.userId}
                </small>
                {JSON.stringify(a.metadata)}
              </p>
            ))}
          </details>
        </div>
      </div>
    </main>
  );
}
function Settings() {
  const { data, error } = useQuery<any>({
    queryKey: ["/admin/health"],
    queryFn: () => api("/admin/health"),
    refetchInterval: 15000,
  });
  return (
    <main className="page">
      <h2>Integration status</h2>
      <section className="card">
        {error?.message || (!data && "Checking…")}
        {data && (
          <>
            <h3>
              {data.aiConfigured
                ? "Next request · " +
                  (data.routing?.preferred === "Primary"
                    ? data.model
                    : data.routing?.preferred)
                : "Vision unavailable · manual review"}
            </h3>
            {data.routing && (
              <>
                <p>
                  Automatic fallback ·{" "}
                  {data.routing.enabled
                    ? "Enabled for approved evidence"
                    : "Off"}
                </p>
                {Object.entries<any>(data.routing.routes).map(([key, v]) => (
                  <article key={key}>
                    <b>
                      {key === "primary"
                        ? "Primary · " + data.model
                        : key === "groq"
                          ? "Groq · " + data.routing.model
                          : "Voice · " + data.routing.audio}
                    </b>
                    <p>
                      {v.retryAt > Date.now()
                        ? "Paused until " + date(v.retryAt)
                        : v.lastError
                          ? "Ready to retry"
                          : v.lastSuccess
                            ? "Responding"
                            : "No calls yet"}
                      {v.lastError && " · " + v.lastError}
                    </p>
                    <small>
                      {v.calls} requests · {v.successes} validated responses
                      {v.remainingRequests != null &&
                        " · " + v.remainingRequests + " requests remaining"}
                      {v.remainingTokens != null &&
                        " · " + v.remainingTokens + " tokens remaining"}
                    </small>
                  </article>
                ))}
                <small>
                  Counts since server startup. Remaining quota reflects the last
                  provider response where available.
                </small>
              </>
            )}
            {data.aiConfigured ? (
              <div>
                {data.visionStatus?.lastSuccess ? (
                  <p>
                    Last validated response on this server ·{" "}
                    {date(data.visionStatus.lastSuccess)} ·{" "}
                    {data.visionStatus.lastModel}
                  </p>
                ) : (
                  <p>No validated responses since this server started.</p>
                )}
                {data.visionStatus?.lastError && (
                  <p role="alert">
                    {data.visionStatus.lastError}. Manual review is available.
                    Check model access and quota before retrying.
                  </p>
                )}
                <p>
                  Repair comparisons require a separate human decision. Test
                  with non-sensitive evidence.
                </p>
              </div>
            ) : (
              <p>
                Set AI_BASE_URL, AI_API_KEY and AI_VISION_MODEL on the API
                server. Restart and test with non-sensitive photos. A
                configuration check does not validate model access.
              </p>
            )}
            <p>
              {data.demo ? "Local demo" : "Application"} · MySQL · private media
            </p>
          </>
        )}
      </section>
    </main>
  );
}
function Shell() {
  const logged = localStorage.getItem("civic-role"),
    reviewer = logged && localStorage.getItem("civic-role") !== "CITIZEN";
  const path = useLocation().pathname;
  const guarded =
    !logged &&
    !["/", "/login", "/forgot-password", "/reset-password"].includes(path);
  return (
    <>
      <header>
        <Link className="brand" to="/">
          CIVIC <i>EYE</i>
        </Link>
        <nav>
          <Link to="/report">Report</Link>
          {logged && !reviewer && <Link to="/reports">My reports</Link>}
          {reviewer && <Link to="/dashboard">Review desk</Link>}

          {logged ? (
            <button
              onClick={async () => {
                try {
                  await post("/auth/logout", {});
                } finally {
                  localStorage.removeItem("civic-token");
                  localStorage.removeItem("civic-role");
                  location.assign("/");
                }
              }}
            >
              Sign out
            </button>
          ) : (
            <Link to="/login">Sign in</Link>
          )}
        </nav>
      </header>
      {guarded ? (
        <Navigate to="/login" />
      ) : (
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Auth />} />
          <Route
            path="/forgot-password"
            element={<PasswordHelp key="request" />}
          />
          <Route
            path="/reset-password"
            element={<PasswordHelp key="reset" reset />}
          />
          {reviewer && <Route path="/settings" element={<Settings />} />}
          <Route path="/reports" element={<Reports />} />
          <Route path="/report" element={<Report />} />
          {reviewer &&
            ["/dashboard", "/incidents", "/map"].map((p) => (
              <Route path={p} key={p} element={<Dashboard />} />
            ))}
          {reviewer && (
            <Route path="/incidents/:id" element={<Detail key={path} />} />
          )}
          <Route
            path="*"
            element={<Navigate to={logged ? "/reports" : "/login"} />}
          />
        </Routes>
      )}
    </>
  );
}
export default function App() {
  return (
    <QueryClientProvider client={client}>
      <Shell />
    </QueryClientProvider>
  );
}
function Landing() {
  return (
    <main className="landing">
      <section>
        <p className="eyebrow">Civic issue reporting</p>
        <h1>
          See what changed.
          <br />
          <i>Hold services accountable.</i>
        </h1>
        <p className="lede">
          CIVIC EYE turns public-infrastructure reports into evidence-led cases,
          then verifies whether repairs actually appear complete.
        </p>
        <div className="row">
          <Link className="button primary" to="/report">
            Report an issue
          </Link>
        </div>
      </section>
      <aside className="signal">
        <p>HOW IT WORKS</p>
        <b>From report to repair</b>
        <hr />
        <small>
          01 · Document the issue
          <br />
          02 · Compare repair evidence
          <br />
          03 · Review and challenge
        </small>
      </aside>
    </main>
  );
}
