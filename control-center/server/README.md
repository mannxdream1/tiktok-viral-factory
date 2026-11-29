# MmannXdream Control Center: server

The backend for the MmannXdream Control Center. It is a Cloudflare Worker (TypeScript, Hono) with a D1 (SQLite) database. The mobile app (`../app`) and the agents (`../agent-client`) talk to it. It implements the v1 API in [`../CONTRACT.md`](../CONTRACT.md):

- device pairing with one-time codes, short-lived JWT access tokens and rotating refresh tokens (reusing a refresh token revokes the session)
- an append-only activity log (`events`), which is also the inbox and the sync cursor
- approvals that agents request and the owner decides, plus the execution report
- owner messages to the agents, agent tokens, enabling and disabling agents, an emergency pause, Expo push, and a full export

## Layout

```
server/
  migrations/          D1 schema (0001) and the agent roster seed (0002)
  scripts/             CLIs: pair.mjs, agent-token.mjs (admin helpers)
  src/index.ts         Worker entry: middleware (security headers, CORS, body limit), routes, cron
  src/routes/auth.ts   admin, pair, refresh, logout, sessions
  src/routes/data.ts   sync, events, messages, approvals, agents, control, push, export
  src/lib/             crypto (WebCrypto JWT/hash/ids), auth, push (Expo), rate limit, validation, DB mappers
  test/                integration tests (vitest inside the Workers runtime)
  wrangler.toml        Worker + D1 + cron configuration
  .dev.vars.example    local secrets template (copy to .dev.vars, which is gitignored)
```

## Run it locally

Requirements: Node 22 or newer. npm 10.9 can't resolve the dependency tree from scratch (an arborist bug), so use `npm ci`, which installs from the lockfile and works with npm 10, or use npm 11 or newer.

```bash
cd control-center/server
npm ci                       # or: npm install
cp .dev.vars.example .dev.vars
# Put real random values in .dev.vars, e.g.:
#   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
npm run db:migrate:local     # creates the local D1 database in .wrangler/ and seeds the agents
npm run dev                  # http://127.0.0.1:8787
```

Check it with `curl http://127.0.0.1:8787/v1/health`.

### Pair a phone

While the server is running, in another terminal:

```bash
npm run pair -- --name "My iPhone"            # owner device
npm run pair -- --name "Partner" --role viewer  # read-only viewer device
```

The command prints an 8-character one-time code that is valid for 10 minutes. Enter it in the app.

### Give an agent its token

```bash
npm run agent-token -- --agent ops-commander
```

The command prints a `mxa_…` token once. Store it in that agent's own secret store. Issuing a new token revokes the agent's previous token. The owner can also do this from the app (`POST /v1/agents/:id/tokens`).

Both CLIs read `ADMIN_BOOTSTRAP_SECRET` and `SERVER_URL` from the environment. `SERVER_URL` defaults to `http://127.0.0.1:8787`. If the secret isn't in the environment, they read it from `.dev.vars`. They refuse to send the secret over plain HTTP to any host other than localhost. Example against a deployed Worker:

```bash
SERVER_URL=https://mmannxdream-control-center.<you>.workers.dev \
ADMIN_BOOTSTRAP_SECRET=... npm run pair -- --name "My iPhone"
```

### Test the cron locally

With `npm run dev` running:

```bash
curl "http://127.0.0.1:8787/cdn-cgi/handler/scheduled"
```

## Tests

```bash
npm test            # vitest inside the Workers runtime (@cloudflare/vitest-plugin), real D1
npm run typecheck   # tsc --noEmit
```

Each test starts from a freshly migrated database. Expo push is tested by stubbing `fetch`, so nothing leaves the machine. The suite covers:

- pairing, including the brute-force limit
- refresh rotation, and reuse detection that revokes the session
- logout and remote logout
- role checks for viewers and agents
- the approval lifecycle and the high-risk confirmation
- idempotency
- sync cursors
- pause (423) and disabled agents (403)
- expiry, both lazy and from the cron
- export, event search and filters, push pruning, and rate limits

## Deploy to your own Cloudflare account

You run these steps yourself. Nothing here is deployed for you.

```bash
npx wrangler login
npx wrangler d1 create control_center
#   -> copy the printed database_id into wrangler.toml ([[d1_databases]] database_id)
npm run db:migrate:remote                       # = wrangler d1 migrations apply control_center --remote
npx wrangler secret put JWT_SECRET              # paste 48+ random bytes (base64url)
npx wrangler secret put ADMIN_BOOTSTRAP_SECRET  # a different long random value
npx wrangler secret put EXPO_ACCESS_TOKEN       # optional, only if Expo enhanced push security is on
# AI routing for the video workspace (each optional; add only the ones you use):
npx wrangler secret put GEMINI_API_KEY          # free tier (aistudio.google.com)
npx wrangler secret put OPENROUTER_API_KEY      # free tier (:free models)
npx wrangler secret put GROQ_API_KEY            # free tier
npx wrangler secret put GITHUB_MODELS_TOKEN     # free tier (GitHub token with models:read)
npx wrangler secret put OPENAI_API_KEY          # PAID: billed by OpenAI
npx wrangler secret put ANTHROPIC_API_KEY       # PAID: billed by Anthropic
# Edit [vars] in wrangler.toml: ALLOWED_ORIGINS (browser origins only; native apps send no Origin)
npm run deploy                                  # = wrangler deploy
```

Paid keys stay in Worker secrets: the app only ever sees `/v1/ai/providers` (names, tiers, configured yes/no). `AI_RATE_LIMIT_PER_MINUTE` in `[vars]` caps AI calls per user (default 20). Add the workspace's site to `ALLOWED_ORIGINS` so the browser can call the server.

Then pair your phone with `SERVER_URL=https://… npm run pair -- --name "My iPhone"`. The cron (`*/15 * * * *`) expires stale approvals and cleans up rate-limit buckets.

Configuration (`[vars]` in `wrangler.toml`):

| Variable | Default | Meaning |
|---|---|---|
| `ALLOWED_ORIGINS` | localhost Expo dev ports | Comma-separated CORS allowlist |
| `RATE_LIMIT_PER_MINUTE` | `60` | Mutating requests per principal per minute |
| `PUSH_UPDATES` | `false` | Also push `update`-severity events (urgent events are always pushed) |
| `APP_VERSION` | `1.0.0` | Reported by `/v1/health` |

## Security notes

- **Secrets:**
  - `JWT_SECRET` (at least 32 characters) and `ADMIN_BOOTSTRAP_SECRET` (at least 32 characters; admin endpoints return 503 without it) come only from Worker secrets or `.dev.vars`. Neither is ever stored in D1 or written to logs.
  - `.dev.vars` is gitignored.
- **Stored credentials are hashes only:** refresh tokens, pairing codes and agent tokens are stored as SHA-256 hashes. Tokens are 32 random bytes from `crypto.getRandomValues`. Pairing codes are 8 characters from a 31-symbol unambiguous alphabet, drawn with rejection sampling.
- **Comparisons:**
  - The bootstrap secret is compared in constant time (both sides are hashed, then compared with an XOR fold).
  - JWT signatures are checked with `crypto.subtle.verify`.
  - Only `alg: HS256` is accepted, and the issuer and expiry are checked.
- **Sessions:**
  - Access tokens live 15 minutes, and each request also checks that the session is still active, so logout takes effect immediately.
  - Sessions expire after 30 days without use.
  - Refresh tokens rotate on every use. A reused token revokes the session, deletes its push tokens and raises an urgent `auth.refresh_reuse` event.
- **Brute force:**
  - `/auth/pair` allows 5 attempts per IP per 10 minutes, and every attempt counts.
  - `/auth/refresh` allows 60 per IP per 10 minutes.
  - Admin endpoints allow 20 per IP per 10 minutes.
  - Mutating API calls are limited per principal (429).
  - IPs come from `CF-Connecting-IP`, which Cloudflare sets at the edge.
- **Least privilege:**
  - Agents can only write events, request approvals, read their own approvals, read and ack messages, and read the control state.
  - Agents can't post server-reserved event kinds (`approval.*`, `control.*`, `agent.*`, `auth.*`, `session.*`, `login`, `export`, …).
  - Viewers are read-only, except that they can register for push and log out.
- **Emergency pause:** while the system is paused, every agent write except `POST /v1/events` returns 423. A disabled agent gets 403 on every write.
- **Audit log:** events are append-only. SQLite triggers reject `UPDATE` and `DELETE` on `events`.
- **HTTP hardening:**
  - Every response, errors included, carries CSP `default-src 'none'`, HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
  - JSON bodies are capped at 64 KB (413).
  - Requests must use `Content-Type: application/json` (415).
  - Unknown fields are rejected (400) with a clear message.
- **Push:**
  - The payload is only a short title, a short body and `{eventId, refType, refId}`. It never includes approval payloads, data or secrets.
  - Pushes are sent with `ctx.waitUntil`, so they never delay a response.
  - Tokens that Expo reports as `DeviceNotRegistered` are pruned.
- **Export:** returns session metadata only, never token hashes.
