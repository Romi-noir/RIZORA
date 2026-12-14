# RIZORA music engine configuration

RIZORA Studio keeps its existing RIZORA Audio generator, local beat sketch, NOIR AI, and artwork pipeline. ACE-Step 1.5 is an optional additional music engine.

## ACE-Step 1.5

Configure these variables in the private environment of the RIZORA backend service (Render):

- `ACE_STEP_API_URL`: the root HTTP(S) URL for a reachable ACE-Step 1.5 API service. Use a private service hostname or secured public endpoint. Do not set this to `localhost` unless ACE-Step is genuinely running in the same network namespace as the RIZORA backend.
- `ACE_STEP_API_KEY`: optional bearer token, only when authentication is enabled on the ACE-Step service.

Do not commit credentials or put the API key in frontend code. RIZORA calls the native ACE-Step task flow: `POST /release_task`, `POST /query_result`, then retrieves the finished MP3 from `GET /v1/audio?path=...`.

ACE-Step is enabled in the Music Studio selector only when the backend endpoint is configured and RIZORA has durable media storage. Configure one of the existing supported media paths:

- `RIZORA_MEDIA_ROOT` on a persistent backend volume, or
- the existing Cloudinary public-storage integration, or
- the existing Supabase storage integration.

Generated audio is fetched by the backend and saved through RIZORA's media-storage service before the Studio attaches it to the release draft. The browser does not receive the provider's internal task ID or call ACE-Step directly.

The endpoints used by the Studio are:

- `GET /api/music/acestep/config`: readiness information.
- `POST /api/music/acestep/generate`: authenticated generation request.
- `GET /api/music/acestep/jobs/:id`: authenticated status/result lookup for the job owner.

The generation API accepts a prompt, optional original lyrics, a duration from 10 to 600 seconds, an instrumental flag, and optional Music Director genre/mood values. It currently limits each account to three new ACE-Step requests per hour.

## Audius discovery in RIZORA PLAY

RIZORA PLAY uses the server-side `GET /api/music/trending` route. Its optional query parameters are `time=week|month|year|allTime` and `genre=...`. The server reuses RIZORA's existing streamability, gated/unlisted track, attribution and commercial-use checks. External provider details and rights metadata remain handled by the backend/player credit disclosure, not the white-label search UI.

The existing `AUDIUS_API_KEY` remains optional. Keep `AUDIUS_COMMERCIAL_USE=false` until the applicable rights and use conditions for the intended RIZORA deployment are confirmed.

## Existing RIZORA AI and artwork

The pasted Ollama and Stable Diffusion examples are not separately installed. RIZORA already has hosted paths for these capabilities: NOIR uses the configured Groq integration, and artwork uses the existing Pollinations-backed image route. A local `localhost` model URL would point at the deployed RIZORA container, not a developer's workstation, so it should not be used as a production fallback.

## Validation

Run `npm test` for the full regression suite. The ACE-Step adapter and Audius trending behavior have dedicated tests:

- `node scripts/rizora-acestep-test.js`
- `node scripts/rizora-audius-trending-test.js`

The CI syntax workflow also checks the new adapter, music routes, Studio UI and test files.
