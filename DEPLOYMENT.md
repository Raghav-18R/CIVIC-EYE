# Deploying CIVIC EYE

Use one Linux x86-64 instance behind HTTPS with a private MySQL 8 database and persistent encrypted storage. The server serves both the website and API. Rate limits, recovery cooldowns and provider health are per process. Multiple instances require shared storage and shared rate limiting first.

## Prepare the release

Use a private copy of the source. Keep the development .env, sample accounts, media and database off the host. The build requires the [DISK and LightGlue model](https://github.com/fabio-sim/LightGlue-ONNX/releases/download/v2.0/disk_lightglue_pipeline.onnx) at `data/disk.onnx`. The image checks its SHA-256 digest and loads it before completing the build. Review model licensing before distribution.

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
