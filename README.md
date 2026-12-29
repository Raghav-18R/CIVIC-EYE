# CIVIC EYE

**Report a local problem, follow the repair, and see the evidence behind the decision.**

CIVIC EYE helps residents report damaged roads, overflowing bins, broken streetlights and other infrastructure problems. Reviewers can group related complaints, compare before-and-after photos and explain their decisions. Residents can challenge a decision if the problem persists.

**Status** · Supervised pilot &nbsp; | &nbsp; [Setup and demo](SETUP.md) · [Field results](FIELD.md) · [Deployment](DEPLOYMENT.md) · [Security](SECURITY.md)

## Follow a case

1. **Report.** A resident uploads a photo, adds a description or voice note, and confirms the location with a map pin or device location. They can edit AI suggestions before submitting.
2. **Group.** A reviewer checks nearby reports for likely duplicates. Linking preserves the individual reports and their evidence.
3. **Compare.** The reviewer adds repair photos. Local checks look for shared landmarks, changes in viewpoint and repeated images. When configured and authorized, a vision model compares the visible damage.
4. **Decide.** The reviewer sees the evidence alongside a recommendation of resolved, partially resolved, unresolved or inconclusive. The reviewer records a decision and rationale.
5. **Follow up.** Residents can see the history and submit fresh evidence to dispute a decision.

For example, a new photo of smooth pavement may show a different stretch of road. If the system cannot match the surroundings, it asks for human review. An AI recommendation never closes a case by itself.

## Try the local demo

Use Node.js 22.12+, MySQL 8 and Python 3.13. Start with a disposable local database. For complete installation details, see the [setup guide](SETUP.md#clean-installation).

```sh
git clone https://github.com/Raghav-18R/CIVIC-EYE.git
cd CIVIC-EYE
npm ci
python -m pip install -r requirements-vision.txt
```

Copy `.env.example` to `.env` on a fresh installation. Set `DATABASE_URL` and a random `JWT_SECRET`, and enable `DEMO_MODE=true` only for the local demo. Download the [vision model](https://github.com/fabio-sim/LightGlue-ONNX/releases/download/v2.0/disk_lightglue_pipeline.onnx) to `data/disk.onnx` for visual matching. Model weights, private configuration and user uploads are excluded from Git.

```sh
npm run db:generate
npm run db:deploy
npm run db:seed
npm run demo
npm run dev
```

Open [localhost:5174](http://localhost:5174). Use the [local demo accounts](SETUP.md#demonstration) to try both roles. The demo generates synthetic images in `data/fixtures`. You can explore reporting and review without external AI keys. Live AI assessment requires credentials and consent.

## How it works

| Component | Responsibility |
| --- | --- |
| [Web app](src/) | React, TypeScript, Vite, Tailwind CSS, TanStack Query and Leaflet with OpenStreetMap |
| [API](server/app.ts) | Express routes, validation, authentication, private evidence access and reviewer permissions |
| [Database](prisma/schema.prisma) | MySQL and Prisma store reports, incidents, evidence references, status history and decisions |
| [Visual matching](server/geometry.py) | OpenCV and ONNX Runtime compare local image features before a repair assessment |
| [AI services](server/intelligence.ts) | Optional Gemini analysis and [Groq fallback](server/routing.ts) for supported tasks |
| [Account recovery](server/recovery.ts) | Expiring password reset links through Gmail or Resend |

## What the field evaluation shows

In the documented civic-11 evaluation, **12 of 110** photo pairs passed site matching. Six passed the next visibility check. The model suggested two resolved, one partially resolved, one unresolved and two inconclusive. No cases were closed automatically.

These figures describe coverage. Independent inspection labels were unavailable, so they cannot establish accuracy or a false-resolution rate. See the [evaluation methods and limitations](FIELD.md).

## Testing and deployment

Prepare a separate local database ending in `_test` and generate the fixtures as described in [setup](SETUP.md). Run browser suites sequentially.

| Command | Purpose |
| --- | --- |
| `npm test` | API workflows, permissions, provider fallback and visual safeguards |
| `npm run test:browser` | Citizen and reviewer journeys in Chrome |
| `npm run test:samples` | Six synthetic evidence scenarios |
| `npm run build` then `npm run test:release` | Production assets, routes, readiness and access checks |

The full application requires a server, MySQL and persistent media storage. Follow the [deployment checklist](DEPLOYMENT.md) before accepting public reports. Keep the development server and demo accounts private.
<!-- Production onboarding -->
### Private launch checks

Set `REVIEWER_EMAIL` before opening registration. Production creates the reviewer once.
Use Forgot password to choose a password. Startup refuses to promote an existing citizen.
An optional `INITIAL_REVIEWER_HASH` accepts a cost-12 bcrypt hash for initial testing only.
Clear it after provisioning. Changing it never resets an existing account.

Set a random `REGISTRATION_INVITE` during launch testing. Only registration requests
with the matching `X-Registration-Invite` header will succeed. Keep it server-side.
Remove it and redeploy to open public registration after testing recovery and uploads.

