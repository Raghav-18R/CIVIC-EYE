import "dotenv/config";
import { chromium, expect as playwrightExpect } from "@playwright/test";
import { createServer } from "vite";
import sharp from "sharp";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import nodemailer from "nodemailer";
const expect = playwrightExpect.configure({ timeout: 20000 });
const samples = process.argv.includes("--samples");
const live = samples && process.argv.includes("--live");
const recoveryTest = process.argv.includes("--recovery");
const inbox = new Map<string, string>();
if (recoveryTest) {
  process.env.GMAIL_USER = "";
  process.env.GMAIL_APP_PASSWORD = "";
  if (process.argv.includes("--gmail")) {
    process.env.GMAIL_USER = "test-sender@gmail.com";
    process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop";
    const transport = nodemailer.createTransport({
      streamTransport: true,
      buffer: true,
    });
    Object.assign(nodemailer, {
      createTransport: (opts: any) => {
        expect(opts.host).toBe("smtp.gmail.com");
        expect(opts.secure).toBe(true);
        expect(opts.auth.pass).toBe("abcdefghijklmnop");
        return {
          sendMail: async (mail: any) => {
            const result = await transport.sendMail(mail);
            expect(result.envelope.from).toBe(process.env.GMAIL_USER);
            expect(result.envelope.to).toHaveLength(1);
            expect(result.message.toString()).toContain(
              "Reset your CIVIC EYE password",
            );
            inbox.set(result.envelope.to[0], mail.text.split("\n")[2]);
            return { accepted: result.envelope.to };
          },
        };
      },
    });
  }
  process.env.RESEND_API_KEY = "test-only";
  process.env.RESET_FROM_EMAIL = "sender@example.org";
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (String(input) !== "https://api.resend.com/emails")
      return original(input, init);
    if (process.argv.includes("--gmail"))
      throw Error("Unexpected Resend request");
    const mail = JSON.parse(String(init?.body));
    inbox.set(mail.to[0], mail.text.split("\n")[2]);
    return Response.json({ id: "test" });
  };
}
const url = new URL(
  process.env.TEST_DATABASE_URL || process.env.DATABASE_URL + "_test",
);
if (
  !url.pathname.endsWith("_test") ||
  !["localhost", "127.0.0.1"].includes(url.hostname)
)
  throw Error("Local test DB required");
Object.assign(process.env, {
  DATABASE_URL: url.href,
  WEB_ORIGIN: "http://127.0.0.1:5198",
  VITE_API_URL: "http://127.0.0.1:8798/api",
  DEMO_MODE: "true",
  AI_API_KEY: live ? process.env.AI_API_KEY || "" : "",
  NODE_ENV: "test",
});
await import("../prisma/seed");
const { app, db } = await import("../server/app");
// Browser sign-out revokes every token for an account. Keep this suite
// independent of long-running live tests using the seeded demo identities.
const browserEmail = (name: string) =>
  "browser-" + name + (recoveryTest ? "@example.org" : "@demo.civic.eye");
for (const name of ["reviewer", "citizen"]) {
  const { role, passwordHash } = await db.user.findUniqueOrThrow({
    where: { email: name + "@demo.civic.eye" },
  });
  const email = browserEmail(name);
  await db.user.upsert({
    where: { email },
    update: { role, passwordHash },
    create: { email, name: "Browser " + name, role, passwordHash },
  });
}
const api = app.listen(8798, "127.0.0.1");
const vite = await createServer({
  server: {
    hmr: false,
    watch: null,
    port: 5198,
    host: "127.0.0.1",
    strictPort: true,
  },
});
await vite.listen();
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const p = await browser.newPage({
    baseURL: process.env.WEB_ORIGIN,
    viewport: { width: 390, height: 844 },
    permissions: ["geolocation"],
    geolocation: { latitude: 24, longitude: 45 },
  });
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => console.log(e.message));
  await p.route(/^https:/, (route) => route.abort());
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  const fill = (name: string, v: string) =>
    p.locator('[name="' + name + '"]:visible').fill(v);
  const login = async (name: string) => {
    await p.goto("/login");
    await expect(
      p.getByText(/LOCAL DEMO|reviewer@demo|citizen@demo|AI status/),
    ).toHaveCount(0);
    await fill("email", browserEmail(name));
    await fill("password", "demo-" + name);
    await click("Sign in");
    await p.waitForURL(name === "citizen" ? "/reports" : "/dashboard");
  };
  const photo = async (background: string) =>
    p
      .locator("input[type=file]")
      .first()
      .setInputFiles({
        name: "test.png",
        mimeType: "image/png",
        buffer: await sharp({
          create: { width: 100, height: 100, channels: 3, background },
        })
          .png()
          .toBuffer(),
      });
  const title = "Browser fixture " + Date.now();
  try {
    if (recoveryTest) {
      const apiBase = process.env.VITE_API_URL! + "/auth/";
      for (const role of ["citizen", "reviewer"]) {
        const email = browserEmail(role),
          password = "demo-" + role;
        const post = (path: string, data: object) =>
          p.request.post(apiBase + path, { data });
        const old = (await (await post("login", { email, password })).json())
          .token;
        await p.goto("/login");
        await p.getByText("Forgot password?").click();
        await p.getByLabel("Registered email").fill(email);
        await click("Send reset link");
        await p.getByText("Check your email").waitFor({ timeout: 10000 });
        await expect.poll(() => inbox.has(email)).toBe(true);
        const link = new URL(inbox.get(email)!);
        expect(link.origin).toBe(process.env.WEB_ORIGIN);
        const token = link.hash.slice(1);
        const clock = Date.now;
        try {
          Date.now = () => clock() + 16 * 60 * 1000;
          expect(
            (
              await post("reset-password", {
                token,
                password: "expired-link-test",
              })
            ).status(),
          ).toBe(400);
        } finally {
          Date.now = clock;
        }
        const me = (t: string) =>
          p.request.get(apiBase + "me", {
            headers: { Authorization: "Bearer " + t },
          });
        expect((await me(token)).status()).toBe(401);
        expect(
          (await post("reset-password", { token: old, password })).status(),
        ).toBe(400);
        await p.goto(link.href);
        await fill("password", "changed-" + password);
        await fill("confirm", "mismatch");
        await click("Reset password");
        await expect(p.getByText("Passwords do not match.")).toBeVisible();
        await fill("confirm", "changed-" + password);
        await click("Reset password");
        await p.getByText("Password updated").waitFor({ timeout: 10000 });
        expect((await me(old)).status()).toBe(401);
        expect(
          (await post("reset-password", { token, password })).status(),
        ).toBe(400);
        expect((await post("login", { email, password })).status()).toBe(401);
        await p.getByText("Back to sign in").click();
        await p.waitForURL("/login");
        await fill("email", email);
        await fill("password", "changed-" + password);
        await click("Sign in");
        await p.waitForURL(role === "citizen" ? "/reports" : "/dashboard");
        await click("Sign out");
        await p.waitForURL("/");
        console.log(role, "email reset, role and session checks passed");
      }
      expect((await postUnknown()).status()).toBe(202);
      function postUnknown() {
        return p.request.post(apiBase + "forgot-password", {
          data: { email: "unknown-reset@example.org" },
        });
      }
      expect(inbox.size).toBe(2);
      delete process.env.RESEND_API_KEY;
      delete process.env.GMAIL_APP_PASSWORD;
      expect((await postUnknown()).status()).toBe(503);
    } else {
      await login("citizen");
      if (samples) {
        const labels = JSON.parse(
          await readFile("data/fixtures/labels.json", "utf8"),
        );
        const names = [
          "repaired",
          "partial",
          "unchanged",
          "angle",
          "poor",
          "elsewhere",
        ];
        const fixture = (name: string) =>
          resolve("data/fixtures/" + name + ".png");
        const logout = async () => {
          await click("Sign out");
          await p.locator("nav").getByText("Sign in").waitFor();
        };
        const results = [];
        for (const [i, name] of names.entries()) {
          await p.getByText("+ New report").click();
          await p.waitForURL("/report");
          await fill("title", title + " " + name);
          await fill(
            "description",
            "Large pothole on the road near a roadside post.",
          );
          await p.locator("select[name=category]").selectOption("POTHOLE");
          await p
            .locator("input[type=file]")
            .first()
            .setInputFiles(fixture("original"));
          let latitude = 18.52043 + i / 100,
            longitude = 73.856744;
          if (i === 1) {
            await p.context().clearPermissions();
            await p.context().grantPermissions([]);
            await p
              .getByRole("checkbox", { name: "Use current location" })
              .click();
            await expect(
              p.getByText(/Location permission denied/),
            ).toBeVisible();
            await fill("latitude", String(latitude));
            await fill("longitude", String(longitude));
            await p.context().grantPermissions(["geolocation"]);
          } else {
            await p
              .context()
              .setGeolocation({ latitude, longitude, accuracy: 12 });
            await p
              .getByRole("checkbox", { name: "Use current location" })
              .click();
            await expect(p.getByText(/Estimated accuracy ±12 m/)).toBeVisible();
            for (const [key, value] of Object.entries({ latitude, longitude }))
              await expect(p.locator("[name=" + key + "]")).toHaveValue(
                value.toFixed(6),
              );
          }
          if (i === 2) {
            const map = p.locator(".location-picker .leaflet-container");
            await map.scrollIntoViewIfNeeded();
            await p.waitForTimeout(400);
            await map.click({ position: { x: 95, y: 90 } });
            await expect(
              p.getByRole("checkbox", { name: "Use current location" }),
            ).not.toBeChecked();
            const lat = p.locator("[name=latitude]"),
              lng = p.locator("[name=longitude]");
            const initial = [
              Number(await lat.inputValue()),
              Number(await lng.inputValue()),
            ];
            expect(initial[0]).toBeGreaterThan(latitude);
            expect(initial[1]).toBeLessThan(longitude);
            await p.waitForTimeout(400);
            const pin = await p.locator(".issue-pin").boundingBox();
            if (!pin) throw Error("Missing issue pin");
            await p.mouse.move(pin.x + 18, pin.y + 16);
            await p.mouse.down();
            await p.mouse.move(pin.x + 54, pin.y + 55, { steps: 10 });
            await p.mouse.up();
            latitude = Number(await lat.inputValue());
            longitude = Number(await lng.inputValue());
            expect(latitude).toBeLessThan(initial[0]);
            expect(longitude).toBeGreaterThan(initial[1]);
            console.log("Map click and drag updated both coordinates");
          }
          if (live) {
            if (!i)
              for (const k of ["ai", "semantic"])
                await p.locator("[name=" + k + "]").check();
            await p.locator("[name=repairConsent]").check();
            if (await p.locator("[name=backupConsent]").count())
              await p.locator("[name=backupConsent]").check();
          }
          await click("Review evidence");
          await p
            .getByRole("button", { name: "Confirm location and submit" })
            .waitFor({ timeout: 210000 });
          if (live && !i)
            console.log("AI review", await p.locator(".finding").count());
          await p
            .locator("select[name=category]:visible")
            .selectOption("POTHOLE");
          await click("Confirm location and submit");
          await p.getByRole("heading", { name: title + " " + name }).waitFor();
          const saved = await db.civicReport.findFirstOrThrow({
            where: { title: title + " " + name },
          });
          expect(saved.latitude).toBeCloseTo(latitude, 6);
          expect(saved.longitude).toBeCloseTo(longitude, 6);
          console.log(
            "Saved",
            name,
            i === 1 ? "denied + manual" : "geolocated",
          );
        }
        await logout();
        await p.setViewportSize({ width: 1280, height: 900 });
        await login("reviewer");
        await p.getByRole("link", { name: "Map explorer" }).click();
        await p.locator(".leaflet-interactive").first().waitFor();
        await p.locator("select[aria-label=category]").selectOption("POTHOLE");
        await p.locator("select[aria-label=status]").selectOption("SUBMITTED");
        await expect(
          p.getByRole("link", { name: title + " repaired" }),
        ).toBeVisible();
        await p.getByRole("link", { name: "Overview" }).click();
        await p.locator(".metrics").waitFor();
        for (const name of names) {
          await p
            .getByRole("link", { name: title + " " + name, exact: true })
            .click();
          if (name === "repaired")
            await expect(p.getByText(/18\.52043, 73\.856744/)).toBeVisible();
          await fill("note", "Crew on site");
          await click("Update case");
          await p
            .getByRole("button", { name: "Submit for comparison" })
            .waitFor();
          await p
            .locator("input[type=file]")
            .first()
            .setInputFiles(fixture(name));
          await p.getByAltText("Repair preview 1").waitFor();
          const response = p.waitForResponse(
            (r) =>
              r.url().endsWith("/verify") && r.request().method() === "POST",
            { timeout: 260000 },
          );
          await click("Submit for comparison");
          const verification = await (await response).json();
          console.log(
            name,
            verification.modelVersion,
            verification.promptVersion,
            verification.outcome,
            labels[name],
          );
          results.push(verification);
          const expected = labels[name];
          await p.locator("[name=outcome]").selectOption(expected);
          if (expected !== "INCONCLUSIVE")
            await p.locator("[name=comparable]").check();
          await fill(
            "rationale",
            "Simulated human decision for labeled fixture " + name,
          );
          await click("Record human decision");
          await p
            .getByText(/Human decision ·/)
            .first()
            .waitFor();
          await p.getByText("Audit log", { exact: true }).click();
          await p.getByRole("link", { name: "Review desk" }).click();
          await p.locator(".metrics").waitFor();
        }
        await logout();
        await login("citizen");
        for (const name of names) {
          const card = p
            .locator("section.card")
            .filter({ hasText: title + " " + name });
          await expect(
            card
              .getByText(
                name === "repaired"
                  ? "RESOLVED VERIFIED"
                  : labels[name] === "INCONCLUSIVE"
                    ? "INCONCLUSIVE"
                    : "RESOLUTION DISPUTED",
                { exact: true },
              )
              .first(),
          ).toBeVisible();
        }
        const card = p
          .locator("section.card")
          .filter({ hasText: title + " repaired" });
        await card.getByText("Add evidence or challenge a decision").click();
        await card
          .locator("input[type=file]")
          .setInputFiles(fixture("unchanged"));
        await card
          .locator("textarea")
          .fill("Synthetic challenge. Damage still visible.");
        await card.locator("[name=challenge]").check();
        await card.getByText("Send follow-up").click();
        await expect(
          card.getByText("RESOLUTION DISPUTED", { exact: true }).first(),
        ).toBeVisible();
        console.log(
          "Six reviewer decisions, citizen history and challenge passed",
        );
        if (live)
          expect(results.map((v) => v.outcome)).toEqual(
            names.map((n) => labels[n]),
          );
      } else {
        await p.getByText("+ New report").click();
        await fill("title", title);
        await fill("description", "Road crater near curb");
        await p.getByRole("checkbox", { name: "Use current location" }).click();
        await expect(p.locator("[name=latitude]")).toHaveValue("24.000000");
        expect(
          (await p.context().cookies()).some(
            (c) =>
              c.name === "civic_session_test" &&
              c.httpOnly &&
              c.sameSite === "Strict",
          ),
        ).toBe(true);
        expect(
          await p.evaluate(() => localStorage.getItem("civic-token")),
        ).toBeNull();
        for (const kind of ["video", "voice note"]) {
          await click("Record " + kind + " (30 s max)");
          await expect(
            p.getByRole("button", { name: "Stop recording" }),
          ).toBeVisible();
          await expect(
            p.getByText("Recording " + kind + "…", { exact: true }),
          ).toBeVisible();
          await click("Stop recording");
          await expect(
            p.getByRole("button", { name: "Remove " + kind }),
          ).toBeVisible();
        }
        await photo("red");
        await click("Review evidence");
        await expect(p.locator("figure img")).toBeVisible();
        await click("Confirm location and submit");
        await expect(p.getByText(title, { exact: true })).toBeVisible();
        await click("Sign out");
        await p.waitForURL("/");
        await p.setViewportSize({ width: 1280, height: 900 });
        await login("reviewer");
        await p.getByRole("link", { name: title }).click();
        await fill("note", "Crew on site");
        await click("Update case");
        await photo("blue");
        await p.getByAltText("Repair preview 1").waitFor();
        const slider = p.getByLabel(/Repair photo opacity/);
        await slider.press("End");
        await p.locator('.repair-preview > img[style*="opacity: 1"]').waitFor();
        await click("Submit for comparison");
        await p.locator("[name=outcome]").selectOption("RESOLVED");
        await p.locator("[name=comparable]").check();
        await fill("rationale", "Synthetic browser workflow fixture");
        await click("Record human decision");
        await expect(p.getByText("Human decision · OVERRIDDEN")).toBeVisible();
        await click("Sign out");
        await p.waitForURL("/");
        await login("citizen");
        await expect(
          p
            .locator("section")
            .filter({ hasText: title })
            .getByText("RESOLVED VERIFIED")
            .first(),
        ).toBeVisible();
        console.log("Browser workflow passed");
      }
    }
  } catch (e) {
    console.log((await p.locator("body").innerText()).slice(0, 550));
    throw e;
  }
} finally {
  await browser.close();
  await vite.close();
  api.close();
  await db.$disconnect();
}
