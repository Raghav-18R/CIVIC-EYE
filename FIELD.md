# CIVIC EYE field evaluation

The optional offline benchmark and contact sheet scripts use Pillow in a separate development environment. Use a security-reviewed release with trusted fixtures only. Pillow is excluded from the server runtime.

## Current release assessment Â· civic-11

Supervised pilot only. The masked report (local file `data/repairs/masked-v11/index.html`) covers the 12 of 110 tickets passing the site gate. Six failed local visibility checks. Of the other six, two were suggested resolved, one partial, one unresolved and two inconclusive. This is below the previous four resolved suggestions. No cases were closed. Both Gemini 3.1 Flash-Lite and Groq Qwen served assessments. The providers disagreed about the sidewalk at AHZ9XR across runs. Quota and network failures required retries.

Four reversed historical controls all returned inconclusive, including one blocked locally. Both full and partial suggestions now require agreement from a second evaluation without chronology. Full restoration requires low uncertainty. A medium-uncertainty order check can support a partial pothole finding only when both evaluations agree on partial work and closely aligned pixels show both remaining and filled areas. This final partial-only refinement was unit tested after the field run. No independent inspection labels are available. Before deployment, compare against the previous release on new, independently adjudicated sites with unresolved and partial examples, including changes in viewpoint, weather and time of day. Report coverage and false resolutions separately.

Run `npm run test:lighting` after the local field benchmark with lookalike fixtures present. The experiment recomputes affected registrations and reuses the previous geometry for unaffected cases. The normalized reverse perspective check yielded no new eligible pairs. All 110 shuffled pairs, 110 edited replays and 14 lookalikes were rejected. The extra pass remains restricted to the experiment. The reviewer can now check framing using an adjustable preview prior to upload.

For authorized reruns only, use the reviewed masked-v11 files with the pinned manifest. In the test shell set AI_VISION_MODEL to gemini-3.1-flash-lite and AI_FALLBACK_ENABLED to true. Run `node_modules/.bin/tsx tests/masked.ts` and the same command with `--reverse`. Use `--resume` for a transport interruption. Run `node tests/masked-report.mjs` locally to render both results. The masks are specific to these files. Do not reuse on new inputs.

## Historical assessment Â· civic-9

Masked results (local file `data/repairs/masked-v9/index.html`) from Gemini 3.1 Flash-Lite include four resolved suggestions, one partial and seven inconclusive among twelve site matches. Six pairs were withheld locally. Two failed provider requests succeeded on retry across the forward and reverse runs. The four reversed controls yielded two partial and two inconclusive results, including one local rejection and one order-check rejection. Partial suggestions in reversed cases are a known error. The target of eleven reliable repairs was not met. Use `--resume` with an interrupted Flash-Lite test to retain completed provider assessments.

Use for supervised pilots only. The 110 tickets have no independent inspection labels. Twelve cleared local site matching. A site match does not establish repair. Versions below are historical results on the same sample, so changes cannot be interpreted as independent validation.

With revised masks and explicit defect visibility, coverage and repair-state checks, civic-8 retained four resolved suggestions, two partial and six inconclusive. Reversing those four positive pairs produced two false resolved suggestions, one unresolved and one local abstention. This selected challenge set cannot estimate population error.

Civic-9 requires an additional vision request for each proposed resolution. It presents the follow-up group first without telling the model the chronology. Only a low-uncertainty finding that this group alone appears intact can preserve the suggestion. The same model can make correlated errors. Partial findings do not receive this second check. A reviewer must inspect both views before deciding. Budget for additional latency and quota usage.

The civic-9 experiment disabled backup and used Gemini 3.1 Flash-Lite.

## Historical site evaluation Â· civic-7

**Release decision â€” keep this build in a supervised pilot.** The new check blocks many unsafe comparisons but only 12 of 110 real pairs advanced. A site match is a prerequisite for AI verification. It does not establish resolution.

## Evidence and limits

[Bangkok Traffy Fondue](https://share.traffy.in.th/teamchadchart) provides reporter images and follow-ups linked by ticket in the [public feed](https://publicapi.traffy.in.th/share/teamchadchart/search). Of 190 completed-ticket candidates screened in the targeted search, 110 repair-related tickets were selected. Images include resurfacing, footpaths, drains, repairs underway and changes of viewpoint. Thai keyword grouping assigned 95 to roads and 15 to footpaths or drains. These categories are approximate. Completed status is not a ground truth repair label. Some photographs may show different parts of the same street. Hash checks establish distinct image files, not unique physical sites.

The original images were resized to a maximum dimension of 720 pixels and re-encoded without EXIF. The alignment benchmark ran locally. A separate authorized evaluation sent only the reviewed masked copies described below. Use the private local photo review (local file `data/repairs/index.html`). The source URLs, ticket IDs, digests and split are in data/repairs/selected.json. Treat all images and source links as potentially identifying. Keep data outside public hosting and shared sync, and remove it when the evaluation ends. This is third-party material with no assumed redistribution permission.

### Local alignment results

The old column counts views that passed the earlier pixel checks. The last column counts views that passed the complete local registration and replay checks. All observations are prior to any resolution recommendation.

| Group | Tickets | Old | New |
|---|---:|---:|---:|
| Same ticket, development |80|58|10|
| Same ticket, reserved |30|21|2|
| Shuffled follow-up, development |80|47|0|
| Shuffled follow-up, reserved |30|19|0|
| Edited original, development |80|64|0|
| Edited original, reserved |30|23|0|

The last 30 selected tickets were reserved by ticket order. Intermediate results informed development, so a fresh blind evaluation by site and date remains necessary. Shuffling shifted the after images halfway around each group. It does not guarantee distinct locations. Edited controls used an 8 degree rotation in either direction, cropping, JPEG compression and either 60% or 130% brightness. Registration found the common scene in all 110 edited copies. Replay protection withheld all of them. Neither control group measures accuracy on independently photographed unresolved repairs.

The first blocking reason for the 98 real referrals was limited distributed landmarks (67), missing yellow features (14), scene outlines (7), apparent reversal (7) or dominant orientation (3). Do not lower thresholds to match ticket status. Capture fresh same-direction photos in even light with stable landmarks. Collect independent repair and non-repair labels with reviewer agreement before estimating false resolutions.

### Reproduction

Use README installation steps. Run `npm run test:repairs` from the project root with the reviewed private manifest and its photos present. It computes 330 observations locally and rebuilds the HTML report. This can take several minutes on CPU. The original evaluation ran classical and learned passes separately and merged by ID and test group. Never combine caches from different datasets or model versions. The collection script is for sourcing candidates only. Live pagination changes and does not recreate the private reviewed set.

Run `npm run test:alignment`, `npm run test:field`, `npm run test:groq`, `npm run test:media`, `npm test`, `npm run test:browser` and `npm run build` separately. See README for providers, consent and isolated database requirements. The strict UK field test keeps the documented residential road miss visible.

### Operation

The local worker uses contrast equalization, mutual RootSIFT feature matching and robust scale, shift and rotation estimation. Difficult views use [DISK and LightGlue via ONNX](https://github.com/fabio-sim/LightGlue-ONNX/releases/tag/v2.0). Keep the Python environment and pinned model read-only for the application account. The worker has a 45-second timeout and a three-process limit per API process. Missing dependencies or busy workers withhold the recommendation. The separate configured cloud comparison may still run for approved evidence. Human decisions remain mandatory.

For a staged release set NODE_ENV=production, DEMO_MODE=false and an HTTPS WEB_ORIGIN without a trailing slash. Use a separate migrated MySQL database without demo users, private persistent storage and an activated Python environment. The API checks production settings and loads the model before accepting traffic. Provide HTTPS termination, configure forwarding and rate limits at a trusted reverse proxy, and serve only dist/ publicly. Test these settings in staging. Local tests do not establish capacity, restore reliability, privacy compliance or hosted security. Require a backup restore drill, concurrent uploads and verification tests, an access and retention review, monitoring and a fresh labeled evaluation before public use.


## Perspective matching regression

The previous release admitted 10 pairs. The updated matcher retains all ten and admits two additional pairs of drain photos taken at different distances. The reported 12 are site comparisons only. Neither a model recommendation nor a reviewer decision follows solely from those matches.

For borderline scale and geometry, the worker swaps the image order and reruns LightGlue. It fits separate projective transforms in each direction. At least 50 high-scoring points must agree within four pixels in both directions and after a round trip, covering at least 8% of each view and 25% of one view. At least 60% of the high-scoring matches must agree. Replays and conflicting landmarks still take precedence. A resolution suggestion on a perspective match requires low model uncertainty, a comparable view and a matching site. A human still decides.

The second pass reran all cases eligible for the new check, reused the saved measurements for unchanged cases and reran the decision logic for all 330 rows. It rejected 14 additional mismatches between similar drains. The two new matches informed development, including the one from the reserved split. These results are regression checks, not an independent estimate of accuracy.

Use npm run test:repairs for a full recomputation. With the reviewed local files, npm run test:perspective runs the candidate and lookalike checks and verifies the policy through a simulated optimistic provider. The simulated findings are excluded from live outcome statistics.


## Historical masked repair evaluation Â· civic-7

Open the masked assessment report (local file `data/repairs/masked/index.html`). The 110 local comparisons produced 12 site matches. An authorized evaluation of those 12 used per-image opaque masks covering people, plates and identifying details. The test verifies the reviewed manifest and file hashes before sending. The original files are used only for local geometry. This masking recipe is specific to this evaluation and does not automatically anonymize new citizen uploads.

One follow-up was completely obscured, so it was withheld. Gemini 3.1 Flash-Lite provided 11 recommendations on masked pairs using a temporary model override. It returned eight resolved, two partially resolved and one unresolved. Groq independently returned resolved for the first pair. The two providers encountered quota limits on other requests. The application defaults were unchanged.

Some explanations cited features hidden by masking. A new preflight check withholds comparisons when at least 60% of a view is covered or too few matched landmarks remain visible on both sides. Reapplying this check locally to the saved results retained three resolved suggestions, including both new drain pairs, and withheld the other nine cases. The preflight decisions were recalculated without sending additional photos. No decision closes a case. A field inspection is necessary to assess durability or determine the actual false-resolution rate.

Run `node_modules/.bin/tsx tests/masked.ts --review` with the saved local artifacts, then `node tests/masked-report.mjs` to rebuild the masked report. Omitting --review requests live cloud processing. Never reuse dataset-specific masks for other photos.
