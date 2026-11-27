# Switching the BugSwarm web client to the CheckfireGames API

The BugSwarm rules, matches, ratings, AI, guests, realtime and chat now run
in the CheckfireGames API (`https://api.checkfiregames.com`, Worker
`0.40.0-bugswarm-rename`, routes under `/api/bugswarm/`; see the API
repository's `plan/BUGSWARM_MODULE_PLAN.md` and the "BugSwarm" sections of
its `API_CONTRACT.md`). This plan moves the web client in this repository
off its own Node server and onto those routes.

## 1. Environments

| Environment | Client | API |
|---|---|---|
| Dev | `npm run dev:web` at `http://localhost:5173` | production API |
| Test | `https://bugswarm.mgbeets.com`: a reverse proxy to the Pi (`homebridge.local:5173`), where the `bugswarm-web` nginx container serves the static build (`deploy-web.ps1`) | production API |
| Production | a subdomain or path of the CheckfireGames site, decided before launch | production API |

There is one API (production). Test players are marked test users on the
API side, so their matches stay out of the public counts.

The original `hive` instance on port 8085 keeps running, unchanged, until
cutover. The old Node `bugswarm` instance (port 8086) is no longer used.

## 2. What changes in the client

The client keeps its pages, board, drag-and-drop, theme and hot-seat mode.
Only the data layer and the account model change.

| Area | Today (own server) | After (API) |
|---|---|---|
| Base URL | same origin, `/api` | `VITE_API_BASE` (default `https://api.checkfiregames.com`) |
| Session | `hive_session` cookie | JWT from sign-in, kept in `localStorage`, sent as `Authorization: Bearer` |
| Client identity | none | `X-Client-Id` header (the id the API owner registers) |
| Sign-in | username + password, register, email verify | email → one email with a 6-digit code and a link (`#auth=<token>`); the code is typed in, the link signs in directly. No passwords, no separate register or verify step |
| Name | `username` (unique) | `display_name` (`PATCH /api/me`, checked by `GET /api/me/display-name`) |
| Guests | guest accounts that play anyone | guest token (7 days) that plays the AI only, while the API's guest switch is on |
| Rating | Elo (start 1200), ranked when both verified | Glicko-2 (start 1500, `value ± rd`, provisional for 5 games), rated when both players have moved |
| Lobby | open tables, live games, counts, online count | open tables (`/matches/open`) and my matches. No live-games list, no online count |
| Quick match | server-side | client-side: join the oldest open table, or open a public one |
| Game URL | `/g/<code>` | `/g/<match id>`; the code is still what players share to join |
| Moves | Socket.IO `game:action` | `POST /matches/:id/actions` with `expected_version` |
| Updates | Socket.IO room | WebSocket per match (`ws-ticket`, then `ws`), with ETag polling as fallback |
| Chat | Socket.IO | `GET`/`POST /matches/:id/chat`, pushed on the socket |
| AI | Ollama + heuristic, chosen by rating | heuristic; `difficulty` a level or `auto` |
| Theme | saved on the account | kept on the device (`localStorage`) |

Field names change from camelCase to snake_case (`move_number`,
`legal_actions`, `finish_reason`, …). One adapter module (`src/apiTypes.ts`)
maps API objects to the shapes the pages already use, so most pages change
little.

## 3. Features that go away or change

Each needs your OK before cutover:

1. **Password accounts and usernames.** Players sign in by email. Existing
   BugSwarm accounts and Elo ratings are not carried over (plan decision 2).
2. **Online count and "games live".** The API has no presence or live list.
   The lobby shows open tables and your own matches.
3. **Guest games against people.** Guests play the AI only (API decision).
4. **Ranked/casual.** Every match between two players is rated once both
   have moved; there is no casual choice and no verification gate.
5. **Theme sync** across browsers.

## 4. What the API owner has to do first

The API session cannot do these. They are platform data and settings:

1. **Register the client** (`api_clients`): one row for the test site with
   `origin` and `app_url` = `https://bugswarm.mgbeets.com`, `app_name`
   "BugSwarm", an email sender name; and dev access for
   `http://localhost:5173` (a second row or `ALLOWED_ORIGINS`). Without an
   origin the browser's calls fail CORS, and sign-in emails would link to
   the chess app.
2. **Registration:** while registration is closed, a new email gets
   `403 REGISTRATION_PENDING` until an admin approves it. Either approve
   test players on the Users tab, or decide how BugSwarm sign-ups are
   approved.
3. **Guest switch:** turn on "Enable BugSwarm guest play" when guests
   should be able to try it.

## 5. Phases (branch `checkfire-api-client`)

Status (2026-11-27): phases 1–3 and 5 are done. The client type-checks,
builds, and its adapter tests pass; it has not run against the API in a
browser yet (section 4 first). Build settings: `client.env.example`
(`VITE_API_BASE`, `VITE_CLIENT_ID`).

1. **[done] API layer and sign-in:** `src/api.ts` with base URL, Bearer JWT,
   `X-Client-Id` and the API's `{ error, message }` errors; the adapter;
   the auth context and the sign-in page (email, then code; the `#auth=`
   link); profile name and sign-out. Unit tests for the adapter.
2. **[done] Lobby and game room on polling:** open tables, my matches, create
   (human or AI), join by code, quick match, the game view with ETag
   polling, actions, resign, leaderboard.
3. **[done] Realtime and chat:** ws ticket and socket per game room, reconnect
   with backoff, polling while disconnected; chat list and send; remove
   `socket.io-client`.
4. **Guests:** guest config, guest token, AI-only guest matches.
5. **[done] Test deploy:** `deploy-web.ps1` builds `dist/client` and runs
   the `bugswarm-web` nginx container on the Pi, port 5173 (`deploy/web/`):
   static files only, no Node API, SQLite or Mailpit. Live at
   `https://bugswarm.mgbeets.com`; API calls fail CORS until the owner
   registers the origin (section 4). `deploy.ps1` is unchanged and still
   deploys the old server until cutover.
   The container was `hexabug-web` before the BugSwarm rename (2026-11-27):
   both use port 5173, so remove the old one once (`docker rm -f hexabug-web`)
   before the first `bugswarm-web` deploy.
6. **After cutover:** remove `server/` and the old docs, in a separate
   change.

## 6. Risks

- **CORS and sign-in links** depend on the owner's registration (section 4).
  Phase 1 can be built and unit-tested without it, but not tried in a
  browser.
- **The shared rules copy** (`shared/bugswarm/engine.ts`) stays for hot-seat
  play and move highlighting. The server is the referee, and online play
  uses its `legal_actions`.
