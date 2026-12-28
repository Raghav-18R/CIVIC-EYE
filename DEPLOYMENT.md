# Deploying CIVIC EYE

Use one Linux x86-64 instance behind HTTPS with a private MySQL 8 database and persistent encrypted storage. The server serves both the website and API. Rate limits, recovery cooldowns and provider health are per process. Multiple instances require shared storage and shared rate limiting first.

## Prepare the release

Use a private copy of the source. Keep the development .env, sample accounts, media and database off the host. The container build downloads the [DISK and LightGlue model](https://github.com/fabio-sim/LightGlue-ONNX/releases/download/v2.0/disk_lightglue_pipeline.onnx) to `data/disk.onnx`. The image checks its SHA-256 digest and loads it before completing the build. Review model licensing before distribution.

Run these checks from the full development checkout with the local test database, sample fixtures, Chrome and vision dependencies installed. Run browser checks one at a time. They share local ports. Both recovery checks simulate delivery.

```sh
npm run build
npm test
npm run test:release
npm run test:browser
npm run test:samples
npm run test:recovery:gmail
npm run test:recovery
npm run test:alignment
npm audit
```

## Configure the host

Use a secret manager or an owner-only file outside the build directory. Supply these variables at runtime without surrounding quotes. Fill every blank required value. Generate a fresh JWT_SECRET with at least 32 random bytes, for example with `openssl rand -hex 48`. Use a dedicated Gmail sender and its app password. Alternatively omit both Gmail fields and set RESEND_API_KEY and RESET_FROM_EMAIL for a verified domain.

```dotenv
NODE_ENV=production
DEMO_MODE=false
WEB_ORIGIN=https://civic.example.org
DATABASE_URL=
JWT_SECRET=
GMAIL_USER=
GMAIL_APP_PASSWORD=
AI_FALLBACK_ENABLED=false
DRAFT_HOURS=24
```

Replace WEB_ORIGIN with the exact public address without a trailing slash. Use a MySQL connection URL such as `mysql://USER:PASSWORD@HOST:3306/civic_eye` with URL-encoded credentials and configure verified TLS for remote connections. Use an empty production schema for the first deployment. Keep schema migration permissions separate from runtime access. Do not seed demo data.

For Gemini set AI_BASE_URL to `https://generativelanguage.googleapis.com/v1beta/openai`, AI_API_KEY to the provider key and AI_VISION_MODEL to a vision model enabled for your account. For fallback also set GROQ_API_KEY, GROQ_VISION_MODEL and GROQ_AUDIO_MODEL and change AI_FALLBACK_ENABLED to true. Without these integrations the service can accept reports but cannot provide live AI assessments. Review consent, redaction, provider retention and data residency before enabling external processing. Use only approved masked samples for staging.

## Build and launch

Run from the directory containing Dockerfile. Adjust the secret paths to your host. Use separate files for migration and runtime. Mount only the media directory so the model stays available.

```sh
docker build -t civic-eye:release .
docker run --rm --env-file /etc/civic/migrate.env civic-eye:release npm run db:deploy
docker volume create civic-media
docker run -d --name civic-eye --restart unless-stopped --stop-timeout 35 --env-file /etc/civic/runtime.env -v civic-media:/app/data/media -p 127.0.0.1:8799:8799 civic-eye:release
curl -fsS http://127.0.0.1:8799/readyz
```

For bind mounts grant UID 10001 read and write access to media. Route the entire site to port 8799 through a TLS reverse proxy. Redirect HTTP to HTTPS, overwrite forwarded headers, enforce request limits and set TRUSTED_PROXY only to the actual proxy IP or narrow network. Allow enough time for video and AI requests. Avoid logging reset links, authorization headers or request bodies. Restrict access during setup.

## Before opening registration

1. Register the first reviewer in the restricted site, confirm ownership by completing an email reset and verify their identity. A database administrator can grant the role using the exact reviewed account ID and email. Check that precisely one row changed and record the approval. Sign in again.

```sql
UPDATE User SET role='REVIEWER', session=session+1
WHERE id='REVIEWED_ID' AND email='VERIFIED_EMAIL' AND role='CITIZEN';
```

2. Confirm /readyz returns HTTP 200. It checks database connectivity. Test real mail delivery to a controlled mailbox, mobile location and camera permissions, a report, a duplicate link, review of a repair, a citizen challenge and access denial from another account. Confirm AI provider status as a reviewer after an approved test. Keep final decisions with human reviewers. Field matching has limited coverage and no validated real-world false-resolution rate.
3. Restart the instance and confirm evidence survives. Schedule coordinated database and media backups, rehearse restoration, define evidence retention and monitor disk, memory, errors, mail failures and AI quotas. DRAFT_HOURS applies to abandoned drafts only.
4. Before updates save a matching database and media snapshot and retain the prior image. If checks fail, stop writes, restore compatible data and the prior image, then repeat the smoke checks before reopening.

## Single-host Docker Compose option

Use a clean checkout with the verified model at `data/disk.onnx`. Set up DNS pointing to the server and allow inbound TCP 80 and 443. Keep ports 3306 and 8799 private. Check that the Docker subnet 172.29.94.0/28 is free. The trusted gateway address in compose.yaml must match the gateway's container IP.

Create an owner-only file outside the checkout at /etc/civic/compose.env. Use SITE_HOST (hostname only), DB_PASSWORD, DB_ROOT_PASSWORD, JWT_SECRET, GMAIL_USER and GMAIL_APP_PASSWORD. Generate independent random hexadecimal values for the three server secrets. Use the optional AI settings above only after verifying provider billing and consent. Do not use the development .env. Never print rendered Compose configuration containing real credentials.

```sh
docker compose --env-file /etc/civic/compose.env config --quiet
docker compose --env-file /etc/civic/compose.env build migrate
docker compose --env-file /etc/civic/compose.env up -d app
docker compose --env-file /etc/civic/compose.env ps -a
```

The migration service exits after initializing MySQL. Confirm that it exited successfully and the app is healthy before starting the gateway. Restrict ingress during first reviewer setup. The default Compose database user owns the application schema. For a larger rollout, separate migration and runtime database privileges.

```sh
docker compose --env-file /etc/civic/compose.env up -d gateway
```

Check /readyz over public HTTPS, complete the launch checklist above and verify backups. Preserve the named volumes during upgrades. ARM deployment requires a native image build and smoke test.

## Render free pilot

The [Render blueprint](render.yaml) builds one Docker web service. Express serves the production UI and API under one HTTPS origin. Render assigns the hostname. No separate frontend account is needed. The free instance can sleep and its filesystem is disposable. Treat this as a small supervised pilot until memory, storage and delivery tests pass on the host.

1. Create an empty TiDB Cloud Starter database with zero spending limit. Use the Prisma MySQL connection string with URL-encoded credentials, `sslaccept=strict` and a small pool such as `connection_limit=3`. Keep the provider hostname so certificate validation works. Never use the development database.
2. Use a separate Cloudinary environment for evidence. Supply CLOUDINARY_URL as a server secret. The server stores raw authenticated assets under `civic-eye/`, checks downloaded bytes against the stored SHA-256 digest and removes temporary analysis copies. Uploads on this path are capped at 9 MiB each. Verify unauthenticated downloads fail and inspect provider retention and backups before collecting reports.
3. Verify a sender with Brevo and supply BREVO_API_KEY and RESET_FROM_EMAIL. The HTTPS email API takes precedence over SMTP. Test a reset to a controlled inbox and check that the reset fragment survives email delivery. Do not set Gmail credentials on Render.
4. Create a free Blueprint from this repository and supply the four secrets only through Render settings. Inspect the plan before applying it. The Docker build downloads the pinned vision model and verifies its digest. Startup applies database migrations and checks storage configuration, database access and model loading. Inspect logs for failures. Do not share raw logs or secret values.
5. Keep live AI off until spending caps and provider consent are confirmed. Add the server-side AI settings described above only after those checks. Review the assigned URL and use a controlled reviewer account as described above. Verify the site's actual proxy chain before enabling TRUSTED_PROXY. Monitor usage and avoid public promotion until access controls, password recovery, file persistence after redeploy and resource use under load have been tested.
6. The blueprint disables automatic deployments. Review each update and deploy the tested commit explicitly. Maintain independent database and media backups. If a quota is reached, suspend new submissions instead of upgrading automatically.
