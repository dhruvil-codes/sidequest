# Sidequest

Sidequest is a personalized opportunity discovery web app for software builders, powered by Context.dev OAuth. It scans your public builder links (GitHub, portfolio, LinkedIn, or X), matches live grants, hackathons, fellowships, startup credit programs, and residencies against your profile, tracks page changes with monitors, and generates saved Deep Prep Briefs.

## Pages

- `/` Landing page with live opportunity showcase and Context.dev OAuth sign-in.
- `/setup` One-step profile URL intake (accepts full URLs or `github.com/user` shorthand) and a 4-step live discovery progress view.
- `/feed` Personalized feed with `For You`, `Saved`, and `Applied` tabs, category filters, two-column opportunity cards, and a live Context.dev credit pill.
- `/opportunity/:id` Verified opportunity snapshot with source citations, fit breakdown, status actions, and a 1-click persisted Deep Prep Brief (`Copy Markdown` included).
- `/settings` Editable builder profile tags, active monitors and custom watchlist URLs, credit usage summary, and account disconnect.

## Requirements

- Node.js 24+ (uses the built-in `node:sqlite` module)
- npm 10+

## Quick Start (Demo Mode)

Run Sidequest locally with deterministic fixtures and zero Context.dev credit spend:

```bash
cp .env.example .env
npm install
npm run dev
```

`DEMO_MODE=true` is the default in `.env.example`.

- Development UI: `http://localhost:5173` (Vite proxies `/api`, `/auth`, `/oauth`, and `/health` to Express on port `3000`)
- Production-like local preview:

```bash
npm run build
npm start
```

Open `http://localhost:3000` and sign in with the built-in demo OAuth flow.

## Production Setup & Context.dev OAuth Registration

To connect real Context.dev accounts and live discovery:

1. **Create a Context.dev OAuth Server App** at `https://www.context.dev/settings/oauth`.
2. **Set the Redirect / Callback URL** to `<APP_ORIGIN>/oauth/callback`:
   - Local live testing: `http://localhost:3000/oauth/callback`
   - Production: `https://your-domain.com/oauth/callback`
3. **Request these exact OAuth scopes**:
   ```text
   profile data:execute monitors:write logs:read
   ```
4. **Enable Referral attribution** in the Context.dev OAuth app dashboard.
5. **Generate `DATA_KEY`** (32-byte key for AES-256-GCM token encryption):
   ```bash
   openssl rand -hex 32
   ```
6. **Configure `.env`** (or your host's environment variables):

```bash
PORT=3000
NODE_ENV=production
APP_ORIGIN=https://your-domain.com
DATABASE_PATH=./data/sidequest.sqlite
DEMO_MODE=false
DATA_KEY=<64-hex-char-key-from-openssl>
CONTEXT_CLIENT_ID=<your-client-id>
CONTEXT_CLIENT_SECRET=<your-client-secret>
CONTEXT_REDIRECT_URI=https://your-domain.com/oauth/callback
```

7. **Build and start the production server**:

```bash
npm run build && npm start
```

### Environment Variables

All variables are loaded in `server/config.ts`:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | HTTP server port (`1` to `65535`). |
| `NODE_ENV` | No | `development` | Set to `production` when deploying. |
| `APP_ORIGIN` | No | `http://localhost:<PORT>` | Public origin used for CSRF `Origin` checks and default callback URL. |
| `DATABASE_PATH` | No | `./data/sidequest.sqlite` | Path to the SQLite database file. |
| `DEMO_MODE` | No | `true` | Set to `false` for live Context.dev OAuth and API calls. |
| `DATA_KEY` | When `DEMO_MODE=false` | Ephemeral demo key | 32-byte encryption key as 64 hex chars or 44 base64 chars (`openssl rand -hex 32`). |
| `CONTEXT_CLIENT_ID` | When `DEMO_MODE=false` | Demo placeholder | Context.dev OAuth Server App client ID. |
| `CONTEXT_CLIENT_SECRET` | When `DEMO_MODE=false` | Demo placeholder | Context.dev OAuth Server App client secret. |
| `CONTEXT_REDIRECT_URI` | When `DEMO_MODE=false` | `<APP_ORIGIN>/oauth/callback` | Must match the Callback URL registered in Context.dev. |

## Security & Credit-Efficiency Architecture

- **OAuth 2.0 + PKCE (`S256`)**: Every login generates a cryptographic `state` and PKCE `code_verifier`, checked in constant time on `/oauth/callback`, with session ID rotation on sign-in (`server/auth/oauth.ts`, `server/auth/session.ts`).
- **Encrypted token vault**: Access and refresh tokens are encrypted in SQLite with AES-256-GCM, a fresh 12-byte IV per write, and the account `uid` bound as AAD (`server/security/crypto.ts`).
- **Rotating refresh mutex & org pinning**: Concurrent calls for the same account share one in-flight refresh via a per-user mutex. Every refreshed token must match the account's original `organization_id`; any mismatch or `invalid_grant` marks the account `needs_reconnect` without deleting saved opportunities (`server/auth/tokenManager.ts`).
- **SSRF URL validation**: User-supplied profile URLs, custom watchlist URLs, and discovered official links must be public `https://` URLs. Localhost, `.local`/`.internal`, RFC1918 private networks, CGNAT, link-local, and cloud metadata IPs are blocked (`server/security/urlValidator.ts`).
- **CSRF & response hardening**: Mutating `/api/*` and `/auth/*` requests validate `Origin` against `APP_ORIGIN`, dynamic endpoints return `Cache-Control: no-store`, and demo endpoints are mounted only when `DEMO_MODE=true` (`server/security/middleware.ts`, `server/app.ts`).
- **Strict UTC deadline gate**: Candidates without a valid future UTC deadline or an explicit rolling status, or with closed/ended/winners-announced signals, are filtered out before entering the feed (`server/domain/deadlineGate.ts`).
- **Per-user concurrency & scrape caps**: Outbound Context.dev requests run through a max-2 per-user semaphore (`server/context/concurrency.ts`). Initial setup caps scraping at 12 candidates (up to 10 persisted matches), and manual refreshes cap unseen scrapes at 5 plus up to 2 change checks (`server/domain/discoveryService.ts`).
- **Caching & persisted briefs**: Organization logos and brand metadata are cached by domain in SQLite (`brand_cache`) for 30 days (`server/domain/brandService.ts`). Credit usage is cached in memory per user for 5 minutes (`server/context/usageCache.ts`). Deep Prep Briefs check remaining credits before running and persist to SQLite so repeat views cost 0 credits (`server/domain/prepService.ts`).

## Verification

Run the checks from the repository root:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

- `npm run typecheck` and `npm run lint`: Type-check both `tsconfig.server.json` and `tsconfig.web.json`.
- `npm test`: Run the Vitest unit and integration suite (`server/__tests__/*.test.ts`).
- `npm run build`: Compile the Express server (`dist/server`) and Vite frontend (`dist/web`).
- `npm run test:e2e`: Run Playwright end-to-end tests (`e2e/sidequest.spec.ts`) against the built production server in `DEMO_MODE=true` with an isolated SQLite database (requires `npm run build` first).
