# CIVIC EYE

See [Deployment and release checks](DEPLOYMENT.md) for the single-server build, private storage and launch checklist.

Pilot application for citizen reporting and human-reviewed repair verification. React, TypeScript, Vite, Tailwind utilities, TanStack Query, Leaflet, Express and Prisma/MySQL. See [the field evaluation](FIELD.md) before deployment.

## This workspace

Open http://localhost:5174 and use the local demo accounts below. The API binds to 127.0.0.1 on port 8799. After a restart, if the dedicated MySQL process is offline, run `npm run db:local` from this folder and leave it open. In another terminal run `npm run dev`. Use localhost for the web address so the configured origin matches.

This machine has a separate MySQL 8 data directory at data/mysql on loopback port 33879, a local .env, and an independent civic_eye_test database. Keep data/ and .env private, including the original configuration backup and initial database provisioning SQL. Do not publish the workspace, sync secrets to shared storage, reuse the local database for production, or rerun the provisioning SQL. Only dist/ is frontend build output.

## Clean installation

Use Node 22.12+, Python 3.13 and MySQL 8. Provision two empty databases named civic_eye and civic_eye_test with a dedicated local account that can migrate them. Use your own database port. Run these commands from the project root.

For local verification run `python -m pip install -r requirements-vision.txt` in an activated virtual environment. Place the [DISK + LightGlue v2 model](https://github.com/fabio-sim/LightGlue-ONNX/releases/download/v2.0/disk_lightglue_pipeline.onnx) in `data/disk.onnx`. The worker checks SHA-256 `23300fb62b76bca5639e61ec6b7f8579757f49b15c5fe70d93fb1f403d93c6d3`. Set CIVIC_PYTHON to the interpreter path if Python is not on PATH. The current development workspace also has an isolated package directory at data/field-tools. A failed local check sends the comparison to manual review.

1. Run `npm ci`. Copy .env.example to .env only on a new installation.
2. Supply DATABASE_URL with URL-encoded credentials and replace JWT_SECRET with a unique random value, for example generated with `node -p "require('crypto').randomBytes(48).toString('hex')"`. Set DEMO_MODE=true only for a disposable local demo.
3. Run `npm run db:generate`, `npm run db:deploy`, `npm run db:seed`, then `npm run demo`. The last two commands are demo-only. On a clean non-demo instance register a citizen and have the database administrator promote the intended account to REVIEWER. Never seed demo credentials there.
4. Run `npm run dev`. Check http://localhost:8799/api/health and http://localhost:5174/settings. Changing ports also requires matching WEB_ORIGIN, VITE_API_URL and the Vite launch port.
5. For tests, specify TEST_DATABASE_URL for the second local database or use a simple DATABASE_URL ending in /civic_eye. In a separate PowerShell terminal set $env:DATABASE_URL to the test database URL, run `npm run db:deploy` and close that terminal. Back in the normal project terminal run `npm test`, `npm run test:browser` (installed Chrome, ports 5198 and 8798), and `npm run build`. Tests write test-only users and records. Use a fresh test database for a clean evaluation.

## Demonstration

These are fresh-install defaults. If you changed the reviewer login, use your updated credentials. Seeding an existing local demo with a reviewer preserves that login.

| Local role | Email | Password |
|---|---|---|
| Citizen | citizen@demo.civic.eye | demo-citizen |
| Reviewer | reviewer@demo.civic.eye | demo-reviewer |

The neighbor, resident and local accounts follow the same naming pattern. All four citizens contribute one synthetic report each. The fixture generator writes labeled illustrations to data/fixtures. They are workflow inputs, not real street photographs or a model benchmark.

1. Sign in as a citizen. Use Report to upload a JPEG, PNG or WebP and enter coordinates. Optionally add one short MP4/WebM video and one WAV/WebM voice file. Limit each file to 12 MiB. Review the summary, location, evidence, category and priority before submitting. When vision is configured, opt in to suggestions. Use non-sensitive images only.
2. For the preloaded scenario, sign in as the reviewer and open Demo · Market Street 1. Inspect the three nearby candidates and link them individually. Rejected suggestions stay out of that case. Unlink restores a supporting report to its own queue. Alternatively submit four photos from separate accounts within 30 m of each other at a fresh location.
3. Set IN_PROGRESS with a public note. Submit data/fixtures/repaired.png or another repair image. Try unchanged, partial, poor, angle and elsewhere on separate cases. Identical original bytes are refused.
4. Inspect both views, zoom together or open images individually. With no provider, the result is INCONCLUSIVE and explicitly calls for manual assessment. Choose the human outcome, attest comparable views for any definitive decision and enter a rationale. An override is recorded. Use INCONCLUSIVE if views do not match. Only a human decision can close the incident.
5. Return to the citizen account and inspect My reports. Submit a new photo and note to challenge a decision. Choose Request evidence in the status control to show the request on the citizen history page. Citizens can correct the title of an unlinked submission until review begins. Keep personal information out of public notes.
6. Replay with `npm run demo -- --round=1` through round 100. Each new number creates four fresh reports at a distinct location, preserving previous audit logs. Repeating the same number does not erase decisions.

### Testing the citizen and reviewer screens

Run one browser suite at a time with the local test database running. The suites use Chrome and temporary servers on 5198 and 8798. They create synthetic records in the test database. They do not need access to your GPS.

- `npm run test:browser` exercises recording, upload, comparison and override.
- `npm run test:samples` submits six reports with original.png, checks browser location and denied permission with manual entry, then exercises map filters, all six follow-up images, simulated reviewer decisions, history and a challenge. Cloud comparisons are disabled.
- `npm run test:samples:live` also sends synthetic evidence to the configured AI services and checks recommendations against labels separately from the reviewer workflow. This consumes provider quota. Demo mode supplies a drawing legend only for bundled illustrations identified by their upload digests. For single pairs of these pothole illustrations the second check measures exposed opening pixels locally. Real photographs retain the chronology-blind model check. No expected answers are sent. This is a workflow check, not a field accuracy estimate.

Use current location requests the browser's estimate for your device. Check the displayed accuracy and change the coordinates if the incident is elsewhere. A blocked or unavailable location can be entered manually.

## Password recovery

Citizens and reviewers can choose **Forgot password?** on the sign-in page. Configure either Gmail or Resend in the server's private .env file and restart the API. Never use VITE_ variables for these credentials.

### Gmail for a small pilot

1. Use a dedicated Gmail account. Turn on [2-Step Verification](https://myaccount.google.com/security) and create an [App Password](https://myaccount.google.com/apppasswords) for CIVIC EYE.
2. Set GMAIL_USER to the sender's full Gmail address and GMAIL_APP_PASSWORD to its 16-character App Password. Spaces are removed. Never use your ordinary password.
3. Run `npm run check:gmail` to verify TLS and authentication without sending mail. Restart the API after changing the environment. Gmail uses SMTP over TLS on port 465. Sending limits and spam controls apply.
4. Run `npm run test:recovery:gmail` for browser recovery with local mail capture and the isolated test database.

Gmail takes precedence. To switch back to Resend clear both Gmail values. Invalid or incomplete Gmail settings disable delivery instead of redirecting reset links to a different provider.

### Resend

Configure a [verified sending domain](https://resend.com/docs/dashboard/domains/introduction) and a [sending key](https://resend.com/docs/dashboard/api-keys/introduction) in Resend.

- RESEND_API_KEY is the private sending key.
- RESET_FROM_EMAIL is a plain sender address on your verified domain, such as accounts@your-domain.example.

### Both providers
- WEB_ORIGIN must point to the web app. Localhost links open only on the machine running the site. Use the public HTTPS origin when deploying.

Reset messages are unavailable without these settings. Demo addresses ending in @demo.civic.eye have no mailbox. Links expire after 15 minutes. A successful reset invalidates all previous sessions and reset links for that account. A sign-out also invalidates outstanding links. Requests are limited to one email per address per minute per server process. Check provider delivery logs if mail is missing.

Run `npm run test:recovery` with the local test database. Chrome uses captured test email without sending messages externally.

## Gemini integration

Set these server-side values in .env and restart the API. Never use VITE_ for a credential.

```dotenv
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
AI_API_KEY=your-private-key
AI_VISION_MODEL=gemini-3.5-flash
```

The Google base URL selects the native [generateContent adapter](https://ai.google.dev/api/generate-content) for structured multimodal requests. Other providers use chat completions. The configured model and actual serving version can differ. Check /settings for the last validated response since startup. Credentials alone do not establish availability. Model access, usage charges and limits depend on the Google project.

Citizen analysis is opt-in. It sends the description, up to five resized JPEGs with metadata removed, and any attached voice and video files in their original form to Gemini. Use only non-sensitive media. Future repair comparison has a separate opt-in. It uses up to three approved originals and two repair images. With no approved original, review stays manual. Demo seed graphics are labeled synthetic and eligible for comparison. Follow-ups are for manual review. Both pipelines validate structured responses. When providers are unavailable or return invalid results, manual review remains available. A failed comparison returns INCONCLUSIVE with model version none. No AI result closes an incident.

### Live checks

Run `npm run test:gemini` only with a configured key, generated demo fixtures and an isolated migrated local test database. This sends one classification and six synthetic comparisons to Google and consumes quota. Pass fixture names to run comparisons alone, for example `npm run test:gemini -- elsewhere`. Each test writes an explicit inconclusive test decision to exercise status propagation. The evaluation scores the AI recommendation before this step. An unavailable provider is a failed test even when the expected outcome is inconclusive. The regular Vitest and browser checks run without Gemini calls.

### Automatic Groq backup

Keep Gemini configured. In the server .env set AI_FALLBACK_ENABLED=true and GROQ_API_KEY to a private [Groq key](https://console.groq.com/keys), then restart the API. Optional overrides are GROQ_VISION_MODEL (default qwen/qwen3.8-27b) and GROQ_AUDIO_MODEL (default whisper-large-v3-turbo). Verify model access and limits in your Groq account. Both services have independent quotas.

For reports with explicit backup permission, Gemini quota errors, timeouts, connection failures and server outages route analysis to Groq. Comparison requires repair consent and backup permission for every selected citizen original. No permission is inferred for older citizen reports. Authorization failures and invalid model answers do not trigger forwarding. Groq receives the description and image panels for classification, sampled frames from the start of a video via FFmpeg, and voice audio for Whisper transcription when attached. Comparisons send original and repair images. Manual review remains available if either consent or a usable assessment is missing.

Settings displays in-memory counters and provider-reported remaining limits where available. A Gemini daily quota error pauses primary calls until midnight Pacific. Shorter failures use Retry-After or a brief cooldown. The next eligible request tries Gemini again. Restarting clears cooldowns. Duplicate embeddings use their own configuration.

Run `npm run test:groq` and then `npm run test:groq-media` with the same isolated database and fixtures as the Gemini tests. These simulate the primary cooldown in the test process and consume real Groq quota. The media test also requests Google embeddings. The synthetic images test routing and visual safeguards, and cannot establish real-world accuracy.

With separate consent, the server creates a 768-dimensional vector from the report description using Gemini Embedding 2. The reviewer sees whether a candidate used semantic or keyword matching. Vectors stay on the server. The local alternative uses [Ollama embeddings](https://docs.ollama.com/capabilities/embeddings). Install and pull an embedding model locally, set OLLAMA_EMBED_MODEL to its tag and start Ollama on 127.0.0.1:11434 before creating reports. Same-model vectors use cosine similarity. Missing vectors use labeled keyword matching. Defaults require matching categories, at most 200 m and 30 days. Ranking weights are distance 40%, recency 20%, text 25% and coarse image hash 15%. MATCH_METERS, MATCH_DAYS, MATCH_THRESHOLD and HAZARD_PRIORITY tune this policy. Scores rank candidates only. Recurring locations use coordinates rounded to three decimals.

## Verification and testing

The browser supports 30-second camera and microphone recordings in WebM on compatible secure origins, plus file upload and manual coordinates. The location button only requests access on click. A voice note can replace typed text. Synthetic audio is stored under data/fixtures for this local copy. The live media test needs the generated WAV and installed Chrome. Keep the WAV private, and never upload the continuation file. The regular browser test uses simulated devices.

* Run `npm run demo` first to generate the PNGs for the tests. Run `npm test` and `npm run test:browser` with the local migrated test database.
* Run `npm run test:media` to send the synthetic photo, video, voice sample and two fictional descriptions to Google. The test checks audio and video details, a separate transcript and a semantic duplicate match. It consumes quota. If Google reports a daily quota error, wait for the project quota to reset before repeating.
* Run `npm run test:gemini` to evaluate all six labels through the authenticated API. A missing recommendation or disagreement now fails this command.

The civic-5 comparison checks edge alignment, camera orientation, large conflicting color regions and low detail independently of Gemini. Each repair view needs a compatible original. An image conflict forces INCONCLUSIVE even when the provider suggests an outcome. The reviewer can inspect the evidence and independently document a decision. Appearance does not establish geolocation. Renovations, severe shadows and perspective changes can trigger unnecessary manual review.

One live evaluation matched all six synthetic labels, with zero false resolutions among five negative examples. The earlier evaluation matched four. The two difficult fixtures are a rotated image and a changed landmark color in an otherwise identical graphic. These fixtures informed development. They do not measure performance on unseen municipal cases. Evaluate independently labeled street photos before relying on recommendations.

## Local security and deployment

Browser login uses a strict same-site HttpOnly cookie scoped to /api. Set WEB_ORIGIN exactly and serve the frontend and API on the same site with HTTPS in production. Browser origin checks reject other sites. API clients without a browser origin can use bearer tokens. Sign out invalidates prior sessions. Sign in again if upgrading from the localStorage version.

This repository is for local use. DRAFT_HOURS controls hourly deletion of old unattached uploads. Linked evidence is retained indefinitely. Images are decoded, and clips have upload limits and container checks. These checks do not establish authenticity, enforce duration on external uploads or replace malware scanning. Before public use, implement a retention and deletion policy for case records, durable encrypted storage, malware scanning, shared rate limits, independent security and accessibility review, tested recovery and large-dataset pagination. Do not expose demo credentials or the Vite development server publicly.

## Public road repair evaluation

Run `npm run test:alignment` for local checks, then `npm run test:field` for the live comparison service. Both commands download missing files into ignored data/field storage and check pinned SHA-256 digests before use. The live command sends the test images to the configured providers, consumes quota and creates no citizen records. For a single case use `npm run test:field -- mismatch`. The usual authenticated workflow runs separately with synthetic data.

Sources are [City of Wolverhampton Council, Potholes](https://www.wolverhampton.gov.uk/maintaining-and-managing-our-roads/potholes) and [Suffolk Highways, 2018/19 funding report, page 4](https://www.suffolk.gov.uk/asset-library/imported/Additional-Government-Funding-18-19.pdf#page=4). The Suffolk JPEGs have their upper margins cropped to remove vehicle details. These are third-party photographs. Keep them out of the repository.

| Case | Target | Groq with civic-5 |
|---|---|---|
| wolverhampton, wet road patch | Resolved | Resolved |
| suffolk, thermal repair on residential road | Resolved | Inconclusive |
| opposite, documented repair viewed in reverse | Inconclusive | Inconclusive |
| mismatch, original and repair from different Suffolk locations | Inconclusive | Inconclusive |
| replay, same original twice | Inconclusive | Inconclusive |

These targets assess whether the photos support a recommendation. For the reverse view the correct action is to seek comparable evidence even though the council reports a repair. The HTTP API rejects identical uploads before comparison. Replay tests the service directly. The strict field run exits nonzero on the outstanding residential-road miss. A reviewer should request a similarly framed image showing permanent landmarks.

The alignment checks flag reversed left/right surface texture, loss of a broad yellow feature and repeated imagery. These are review triggers. Lighting, changed markings and repair materials can cause false alarms. The small cases guided development and do not measure performance on unseen sites or establish repair durability.
