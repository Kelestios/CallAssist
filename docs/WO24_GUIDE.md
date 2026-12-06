# WO24 guide — booking handoff, leaderboard, Pastebin: behavior, privacy, setup, acceptance

> **WO37 ADDENDUM (2026-12-07, LOCAL branch `wo37-scoreboard` — NOT pushed/merged/deployed; STOP FOR REVIEW):**
> the leaderboard is now ONE global **calendar-opens scoreboard** — the script-sharing directory
> (Explore preview/Load/Share/publish/paste-import), the handoff-content consent flow and the
> open-enrollment/bearer auth are **RETIRED** (their routes answer 410; legacy D1 tables are kept
> untouched, neither read nor written; a separate reviewed cleanup plan lives in CHANGELOG WO37).
> **Identity:** claim a unique public username (`[A-Za-z0-9_-]{3,24}`, case-insensitive, no emails —
> a nickname, not a real name); a high-entropy **recovery code is shown ONCE** (only its hash is
> stored). A new device needs username + code; typing a claimed username alone never signs in or
> scores. Persistent revocable HttpOnly/SameSite session cookie + CSRF + rate limits; the scoring
> account comes from the session only. **Counting:** +1 per deliberate calendar launch (cancel /
> missing link / blocked popup / refresh never count; double-clicks guarded; retries reuse one
> random event id; a later deliberate reopen counts again). Signed out or scoring failure → the
> calendar still opens, honestly "point not recorded"; no backfill; opens ≠ booked appointments.
> **Board:** This Week / All Time tabs, top-three panel, ranked list (alias + rank + opens only),
> Your Rank, one global cutoff **Monday 00:00 Asia/Manila**, stable tie rule. The scoreboard stores
> ONLY alias + counts + auth verifiers + minimal event ids/timestamps — never real names, emails,
> calendar URLs, campaign/profile names, customer data, scripts or transcripts. The WO24 booking
> prefill/mapping below STILL APPLIES (the private handoff to the provider is preserved); the
> WO32–WO36 addenda below are HISTORICAL (superseded once WO37 is approved + deployed).

> **WO36 ADDENDUM (2026-12-06, merged via PR #10 + auto-deployed):**
> the public leaderboard identity is now an **AGENT ALIAS — never the real name**. The daily
> popup ("👤 Who's on the desk today?") asks **AGENT ALIAS** only (new browser-global `SET.alias`,
> default empty — a first visit is never prefilled from the real call name; ✓ Use this alias /
> Enter persists, Esc / Keep stored alias keeps it). Settings gains **"AGENT ALIAS — PUBLIC
> LEADERBOARD ONLY"** beside the (now labeled PRIVATE) call-name field. The Record-as agent mode,
> the consented "Your alias" item, the entry label, the popup claim ("your alias (X) … keyed as
> Agent alias … — never your real name, qualifier answers or customer details") and the board
> badge ("alias") all draw from the alias. The private `SET.agent` still drives on-call tokens,
> the call sheet and the HighLevel **Setter Name** prefill — it is **never sent to the
> shared-scripts server and never prefills anything public**. `settings.alias` exports/imports
> with the campaign file. Wire keys (`recordAs`/`firstName`) + server validation unchanged;
> file mode unchanged. An alias is self-chosen display identity (structural separation, not
> content moderation). The prod board was empty at change time — no public real-name entries
> existed to scrub. No server changes, no migrations, no new secrets.

> **WO35 ADDENDUM (2026-12-06, merged via PR #9 + auto-deployed):**
> every day's first visit now runs a **name → theme → intro** sequence: a premium **"👤 Who's on
> the desk today?"** popup asks the Agent Name (prefilled from the persisted `SET.agent`,
> editable; ✓ That's me / Enter persists browser-locally, Esc / Keep stored name keeps it).
> The name is **display identity only — never authentication, never a secret**; it is the ONE
> value behind Settings → Agent name, the preflight first-name prefill and the Record-as field.
> In the booking preflight the **Record as field + Agent name / File name switch moved UP next
> to the "Record to 🏆 leaderboard" master checkbox** (one field, no drifting copies): agent mode
> = editable first name (required, implies name consent); file mode = the profile/file name,
> **read-only** (the server keys the entry by the campaign title, so the field cannot drift from
> server truth). `firstName` is sent only in agent mode; the optional "User's name" item always
> means the agent's first name (from `SET.agent` in file mode). Wire payload + server validation
> unchanged. The post-booking **"🏆 Record this handoff"** popup now claims EXACTLY what this
> pending handoff records — derived from the stored payload + recordAs/firstName (e.g. "Only your
> first name (Maria), Assembly script, Objections, Prospect Mind/Stage tiles are recorded, keyed
> as Agent name “Maria” — never qualifier answers or customer details"); opaque records say
> "no name, no script content, no board entry", contentless consented records say identity-only.
> One-click Record / ✕ / Esc / backdrop / retry-same-event semantics unchanged. Terms updated.
> New browser-local store key `agentNameDay` (daily gate, like `themePickDay`) — real-browser
> harnesses must seed it. No server changes, no migrations, no new secrets.

> **WO34 ADDENDUM (2026-12-06, merged via PR #8 + auto-deployed):**
> the leaderboard is now **weekly (Friday 00:00 → Thursday 24:00, America/Los_Angeles)** and
> **identity-keyed**: the booking consent asks the **Agent first name** (prefilled from Settings)
> plus a **Record as: Agent name / File name** switch. One entry per chosen identity per campaign
> per week — recording again under the same name **overwrites** the entry with the latest consented
> content and adds **+1 handoff** (duplicate replays never increment). Rows show 🥇🥈🥉 medals,
> the handoff total and "edited …" (last recorded update) beside the name. **🗓 Weeks** opens a
> popout with this week + the last 4 weeks. Agent mode requires a first name and implies name
> consent; master unchecked still records only an opaque event credit (no board entry).
> `script_versions` stays immutable underneath — entries point at the latest version, so
> Preview / selective Load / Share are unchanged. Legacy clients without `recordAs` earn credits
> but no board entry. Older weeks remain in D1 (query window, not retention).

> **WO32 ADDENDUM (2026-12-06, local, not deployed):** the server was ported from Vercel-style
> Node + Turso/libSQL + Pastebin to a single **Cloudflare Worker (`worker-api.js`) + D1** database
> (`schema.sql`). **Pastebin and Turso are dropped** — shared content lives in D1
> `script_versions.content`; `/api/publish` now marks a version `shared` (no external paste).
> The shareable allowlist is **v2 and includes `mind`** (prospect tiles). Recording is now
> **consent-gated**: the booking preflight has a prechecked "Record to 🏆 leaderboard" master +
> four per-item boxes (agent name / Assembly script / Objections / Prospect Mind-Stage); only
> checked items upload, name = `SET.agent` (never customer data); master unchecked = opaque
> credit with no content. Explore Load is a **selective checklist popout** (mind applies via the
> browser-global import path with Undo). A **📄 Terms** footer popup documents exactly what is
> collected. Local dev/tests run the exact router over a libSQL file via `server/d1-shim.mjs`.
> Deployment: merge `worker-api.js` into the existing `callassist` Worker (route `/api/*` before
> the static fallback), bind D1 as `DB`, run `schema.sql` in the D1 console, set `AGENT_TOKENS`.
> The WO24 Pastebin/Turso/Vercel sections below are HISTORICAL; the privacy principles, metric
> honesty, and booking mapping still apply unchanged.

> **WO33 ADDENDUM (2026-12-06, merged via PR #7 + auto-deployed):** writes can
> now authenticate with a **persistent per-browser session** instead of the pasted bearer token —
> **no code required (open enrollment, user-approved)**. **Turn on once**: open 🧭 Explore Scripts —
> the **recording card is the first thing on the panel** — press **"🏆 Turn on one-click recording"**.
> (If the calendar opens with recording off, a dismissible **"🏆 Record this handoff"** popup offers
> a single **"✓ Record to leaderboard"** button on the spot; ✕/Esc keeps the honest "not recorded"
> status, and recording retries the SAME pending event.) The server (`POST /api/auth/login`, empty
> body) mints a **pseudonymous agent identity** (`agent-<hex>`) and creates a row in the new D1
> `sessions` table (SHA-256 of the opaque session id — the raw id lives only in an **HttpOnly,
> SameSite=Lax** cookie, Secure on https, 30-day server-side expiry) and returns the identity + a
> CSRF token. An **optional** invite code (server-only `INVITE_CODES` secret, `"agentId:code,..."`)
> maps to an admin-chosen stable identity instead; wrong codes are rejected opaquely. The frontend
> keeps the CSRF token **in memory only** (never localStorage/URLs) and echoes it as `x-csrf-token`
> on every session write (double-submit CSRF; missing/wrong → 403).
> `GET /api/auth/me` restores identity + CSRF after a reload; **Sign out** (`POST /api/auth/logout`,
> CSRF-gated) deletes the session and clears the cookie. Signed-in agents record through the
> existing prechecked **Record to 🏆 leaderboard** consent flow in one click — identity is derived
> SERVER-SIDE from the session, never from a typed name. The **legacy `AGENT_TOKENS` bearer paste
> still works** during migration (no cookie → bearer; an invalid cookie never falls back silently).
> Recording failures (401/403/CSRF/network) show an explicit "NOT recorded" status and never block
> or reopen the calendar. Public leaderboard/script reads stay open and unauthenticated.
> Deploy-time setup: **none required** for open recording; optionally set `INVITE_CODES` for
> admin-named identities and keep `AGENT_TOKENS` until migration completes; `sessions` self-ensures
> or run `schema.sql` once. Open enrollment means anyone can record and identities reset with
> cookies — counts stay indicative, not for payroll. Force-revoke sessions by deleting `sessions`
> rows. The real-edge session lifecycle was smoke-tested on production after the merge
> (login/me/logout, HttpOnly+Secure cookie, sessions self-ensured on prod D1); a real-browser
> booking→record pass on workers.dev is still pending — see CHANGELOG WO33.

Status: **implemented locally on branch `wo24` (baseline `6e24c6c`), NOT merged/deployed.**
WO23 (extension) remains ON HOLD and untouched; this branch contains no WO23 code.

## What was built

1. **Clean 📋 Copy all** (`qualCopyText()`): each populated qualifier once, `Label: Value`, in campaign field order; numeric zero kept; partial answers allowed; no headings/verdict/gates/context/company/agent/debug/export data; accurate clipboard success/failure with execCommand fallback. The rich `.txt` call-sheet export (`qualText()`/`callSheet()`) is unchanged. Campaign export/import shape unchanged.
2. **📅 Book Calendar** beside Copy all: preflight review → opens the fixed HighLevel destination with verified query-key prefill (see BOOKING_MAP.md) → the user reviews, edits, picks a slot and personally submits there. Synchronous `window.open` then navigate; blocked popup → explicit fallback link; no duplicate windows; credit only after navigation actually initiates.
3. **Booking handoffs metric**: one accepted handoff-initiation credit per lead session per campaign, attributed to the immutable script version active at the FIRST qualifying handoff. Opaque event/lead-session IDs (no customer data, no phone/email hashes). New session only via the intentional new-lead flow (F2/New Call; Undo restores the prior session). DB uniqueness + atomic batch writes; idempotent retries with the SAME event ID; statuses pending/recorded/duplicate/failed/unknown/offline shown honestly; bounded retries (3) never reopen the calendar.
4. **Server** (`api/`, Vercel-style Node functions + `server/local.mjs`): libSQL adapter (local file for dev; Turso/libSQL hosted for production — never serverless local files), migrations, server-verifiable bearer agent tokens (`AGENT_TOKENS` env), fixed-window DB rate limits (30 handoffs/min, 10 publishes/min per agent), payload caps (220KB body / 200KB content), server-side allowlist extraction + canonical SHA-256 versioning, PII heuristic review flags.
5. **Pastebin publication** (`api/_lib/pastebin.js` + `outbox.js`): official API only; PRIVATE by default (requires `api_user_key`), explicit `unlisted` opt-in, never public; one paste per immutable version; durable status + bounded retries (5); ambiguous timeouts reconciled via the official list API before any re-create; publication never touches credits and never blocks the booking handoff. Unconfigured → status `unconfigured`, publication disabled (no silent substitute service).
6. **🧭 Explore Scripts** (bottom bar): campaign leaderboard by Booking handoffs with metric explanation, search, pagination, text-rendered previews, Load script with confirmation (qualifier answers preserved), attribution to the loaded immutable version, Publish button (token required), Open-original link, safe paste-TEXT import fallback (validated JSON, no arbitrary URL fetch), loading/empty/unavailable/unpublished/error states.

## Before / after — Copy all (same synthetic lead)

BEFORE (old `qualText()` — note the em-dash placeholders, debug blocks, and **zero shown as —**):
```
APPOINTMENT — QUALIFIERS
Date Time: 2026-12-02 08:00
Full Name: Jane Doe
Phone: (555) 010-1234
Address: —
Email if any: —
Credit Score: —
Electricity provider: —
Average monthly bill: —
Home Type: —
Roof Type: —
Roof Shading (Yes/No): —
Customer have solar already? (Yes/No): —
Additional notes: Gate code 4411

Verdict: IN PROGRESS
Gates: ✗ Said solar out loud … | ✗ All decision-makers … | …
Time confirmed: 0/3

Context — Bill trend: — · Main pain point: — · …
Custom tokens — —
Concerns: —
Company:  ·
Agent: Joe · GCeleste Solar Assist
```
AFTER (new Copy all):
```
Date Time: 2026-12-02 08:00
Full Name: Jane Doe
Phone: (555) 010-1234
Average monthly bill: 0
Additional notes: Gate code 4411
```

## Privacy behavior

- Three flows stay separate: (A) private qualifier answers → booking URL/local copy only; (B) reusable templates → versions/pastes; (C) opaque metadata → events/leaderboard. A is never serialized into B or C (server-side allowlist extraction; tested).
- **URL encoding is not encryption.** Transferred values are visible to HighLevel and may appear in browser history, destination logs and analytics. Credit score and free-text notes are excluded by default (explicit opt-in checkboxes with warnings). The preflight lists exactly what transfers; "Copy private details" provides a local manual-entry path. `rel=noopener` is used for window safety; no claim is made that referrer settings hide URLs from the destination.
- No customer values or populated booking URLs are logged (server logs status codes only), persisted in localStorage beyond the established qualifier persistence, exported in campaign JSON, or stored in leaderboard records. The pending handoff event stores only reusable template content + opaque IDs.
- PII heuristics on shared content are a REVIEW FLAG, not a guarantee; flagged versions are blocked from publication pending human review while the booking handoff still works.

## Metric limitations (state these wherever the number is shown)

"Booking handoffs" = accepted browser handoff INITIATIONS. Not confirmed bookings, sales, conversions, or proof of effectiveness; no proof the external page loaded or the agent spoke every line. No conversion rates (no valid denominator/verified outcomes). Client-reported events can be fabricated by a token holder — **not fraud-proof, not for payroll**.

## Storage, permissions, retention

- Authoritative shared state: libSQL DB (campaigns, scripts, immutable script_versions, handoff_events, paste_publications, rate_limits). localStorage is only the desk's existing local persistence + the agent token + pending event queue. Pastebin holds projections (pastes), never counters.
- Writes require server-issued bearer tokens; reads (leaderboard/script/paste-status) are open and contain no customer data. A typed Setter Name is not authentication.
- Retention: versions/events persist until deliberately pruned (no auto-expiry implemented — document a pruning policy before production). Pastebin expiration is configurable (`PASTEBIN_EXPIRE`, default N=never); free accounts cap 25 unlisted / 10 private pastes; deletion via official API implemented in the adapter; missing/deleted pastes surface as retrieval errors and the DB reference remains (re-publish requires a new deliberate action).

## Exact local launch

```bash
cd <repo root on branch wo24>
npm install                      # @libsql/client + jsdom (dev)
# optional env (see .env.example): AGENT_TOKENS, INVITE_CODES (WO33), LIBSQL_URL
AGENT_TOKENS="dev-agent:devtoken_0123456789abcdef" INVITE_CODES="dev-agent:devinvite_0123456789abcdef" npm run local
# → http://localhost:8000  (bound to 127.0.0.1 only; serves index.html AND /api/*)
```
Migrations run automatically on first API call (or `npm run migrate`). In the desk: 🧭 Explore Scripts → **"🏆 Turn on one-click recording"** on the card at the top of the panel (WO33, no code needed; one-click recording thereafter), or Advanced → paste a legacy agent token, to enable handoff credits. Without either, the booking handoff still works; the credit status honestly shows `offline` ("Not signed in … not recorded") and a dismissible "Record this handoff" popup offers one-click recording.

Tests:
```bash
npm test                                   # 23 unit/API/jsdom checks (mocked fetch/DB-temp-file)
node tests-live/wo24-e2e.mjs [chrome-path] # 13 REAL-browser checks (real server+DB; HL intercepted)
```

## Deployment prerequisites (each requires approval)

1. Vercel: the `api/` functions deploy with the existing site; add a root `package.json` dependency install (already present). Set env: `LIBSQL_URL`/`LIBSQL_AUTH_TOKEN` (provision Turso — paid-service approval), `AGENT_TOKENS` (issue real per-agent secrets), optionally `PASTEBIN_*`.
2. Production auth: the minimal shared-secret scheme gates writes but is not strong identity. Prerequisite for a trustworthy board: real server-verifiable agent accounts (e.g., SSO/session or an admin-issued credential flow). Until then, treat counts as indicative.
3. Pastebin: member account + dev key; `api_user_key` via api_login.php for PRIVATE pastes; respect free-tier caps; exact request-rate limits are not published (unverified).
4. HighLevel: no configuration change required for the implemented mapping. Adding dropdown options (Condo/Mobile home/Flat) would need form-builder access + approval.

## Manual acceptance checklist

- [ ] Copy all with partial answers: only populated fields, campaign order, `Label: Value`, zero kept; paste into a text editor to verify.
- [ ] Copy all with nothing filled: honest "nothing to copy" feedback.
- [ ] Book Calendar: preflight lists transfers; credit/notes excluded; opt-in works with warning; Cancel opens nothing.
- [ ] Confirm: one new tab, prefilled details screen on HighLevel (verify a couple of fields visually); pick a slot yourself; DO NOT submit unless you intend a real booking.
- [ ] Popup blocked (browser setting): fallback link appears; credit only after clicking it.
- [ ] Reopen for the same lead: no second credit; F2 then handoff: new credit allowed.
- [ ] Double-click Confirm rapidly: one tab, one event.
- [ ] Refresh mid-pending: status honest; retry from Explore reuses the event; calendar not reopened.
- [ ] Explore: leaderboard order, search, pagination, preview, Load with confirmation; qualifier answers survive; attribution shown.
- [ ] Malicious paste-text import (e.g. `<script>` in a title): rejected or rendered as text, never executed.
- [ ] No token: handoff opens, status `offline`; wrong token: `failed`, no credit.
- [ ] WO33: turn on one-click recording (no code) → "Recording as agent-…"; book → recorded with no token paste; reload → still on (me); sign out → session deleted server-side; CSRF-less write → 403, nothing stored; post-booking popup records the same event in one click, ✕ keeps it unrecorded.
- [ ] Publish (with configured Pastebin): one paste per version; retry does not duplicate; failure leaves handoff credits intact.
- [ ] Mobile width: bottom bar buttons reachable; preflight fits; drawer scrolls.
- [ ] Regressions: Agency/Agent 1 decks, hotkeys, campaign export/import, read-only calendar unchanged.

## Test results summary (this build)

- **23/23 mocked/unit/API checks** (`npm test`): canonical allowlist/hash/PII (4), API auth/validation/idempotency/uniqueness/immutability/rate-limit/leaderboard/publication-lifecycle/mock-adapter (8), frontend Copy all/URL builder/preflight/credit rules/Explore/import/regressions (11).
- **13/13 REAL-browser checks** (`tests-live/wo24-e2e.mjs`): real local server + libSQL DB; real clipboard; real new-tab handoff (HighLevel intercepted with a param-echo fixture in THIS test); DB-verified single credit on reopen; Explore/preview/load; F2 session rotation; mobile layout; zero console errors.
- **LIVE HighLevel verification (separate, read-only, synthetic):** all 14 mappings verified through slot selection to the details screen incl. dropdowns, zero, empty optionals, Unicode/`'`/`&`, +country-code phones, back/forth navigation, fresh contexts — see BOOKING_MAP.md. No submission, no contact creation observed.
- **NOT verified:** real Pastebin publication (no credentials — adapter is doc-verified, mock-tested, marked unconfigured); Turso hosted DB (local file adapter tested); deployed Vercel functions; production auth strength; exact Pastebin rate limits; touch-device drag/long-press interactions (mobile layout checked via viewport emulation, clicks dispatched programmatically).