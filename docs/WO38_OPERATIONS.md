# WO38 — Try this pitch: review and operations

Status: [draft PR #12](https://github.com/Kelestios/CallAssist/pull/12), feature branch `feat/wo38-try-this-pitch`; NOT merged or production-enabled. Production gate defaults to `PITCH_SHARING_ENABLED="false"`. No production migration, membership change, secret removal, export, or table drop has been performed.

## What is stored and who can read it

WO37 `ca_score` accounts/session/CSRF are reused. A separate `pitch_members` table grants operator-approved access by existing public nickname, never email or real name. There is no public join endpoint. Invite a known teammate out of band, verify control of their nickname in that channel, then explicitly approve its opaque score account into a team. Knowing a nickname is NOT proof of identity. Every request checks active membership; every shared read checks the owner's current active membership in the SAME team. Owner identity is always session-derived.

`pitch_heads` points to one active immutable `pitch_versions` copy. Publishing/replacing uses optimistic revision checking and a transactional conditional update/insert; stale edits get 409. Unsharing removes the active pointer; old versions remain stored but are inaccessible through all read/load routes. It does not recall already saved copies. Revoking membership immediately blocks new reads. Team reassignment is not supported in this first version: revoke old membership and arrange a separately reviewed migration, rather than editing team IDs in place.

Only explicitly selected sections are posted after the owner edits the share-only JSON and reviews its exact normalized copy. No live workspace synchronization. Sharing starts unchecked/off. The server rejects unknown fields at EVERY level and applies the same contract/screening as the browser. Request/normalized content cap: 64 KiB. Publication throttled to 30 per account/hour (not a billing-grade atomic quota). Reads/loads never write score events. All responses are private/no-store. No pitch URLs, availability or metadata are added to the public board.

Allowed contract:
- `script` (1–20): `title` (120), `short` (24), `blocks` (1–12): optional `title` (100), `lines` (0–30): `t` (1500), optional `cue` (80); `branches` (0–12): `label` (100), `say` (1–12 strings, 1500 each), optional `cue` (80). A block needs a line or branch.
- `objections` (1–100): `title` (120), `say` (1–20 strings, 1500 each), optional `branches` (0–12, same branch contract).
- `mind` (1–12): definition title `t` (24), hue `h` (integer 0–360), `lines` (1–30, same line contract). No current state, history, timestamps, qualifiers, recordings or transcripts.

Limits are characters unless stated. Missing optional text normalizes to empty string; absent optional lists normalize to empty arrays. IDs, category metadata, coach/next/focus fields, rules, campaign metadata, identity, settings and calendars are excluded. Known local details are replaced by `[DETAIL]` before review; tokens are never resolved from a live prospect. Screening blocks possible contact details, addresses, common name patterns, secrets and markup, returning paths/reasons only. It can miss names/details and can flag innocent text. It is NOT foolproof and has no override: edit the copy using generic placeholders. The manual exact review remains necessary.

Viewers select any subset and save a separate browser-local `pitchDrafts` entry (maximum 30). Loading never activates/replaces the desk or imports foreign settings/identity/calendar/campaign. Local drafts persist after logout/unshare; they are not included in campaign exports. Creating a script profile is a separate explicit action, using fresh local defaults/IDs and leaving the active profile unchanged. Applying state definitions is a further explicit confirmation with Undo, because Prospect Stages are browser-global. Preview text uses textContent; existing rich rendering escapes content.

## WO37 production baseline — 2026-12-07 Perth

Cloudflare's authenticated dashboard showed active production version `638d364a`, 100% Ready, linked build revision `17ba6ff8dfa96ab51702dee6bb2f551b5ad096a8` (current main at start). Production DB binding confirmed as `callassist-db`, ID `1f9a3fb1-0152-405f-8f80-382683ae9421`.

The repository preview target is `callassist-preview-db`, ID `a232af4f-6fb7-4aae-9d18-057a20133aca`. Previews Base initially showed no bindings, but the ACTUAL branch preview settings/overview subsequently confirmed `DB -> callassist-preview-db` with that exact ID and `PITCH_SHARING_ENABLED=true`. This proof preceded every remote test write. Repository configuration alone is not isolation proof. Stop remote tests if the actual binding is absent, ambiguous or production-bound.

Wrangler 4.171.0 `whoami` reported unauthenticated; neither Cloudflare environment variable was present. Required production `--remote` SELECT aggregate audit is therefore pending. Existing browser access does not authenticate Wrangler. Smallest setup: local `npx wrangler login`; do not paste credentials into chat. No production API smoke route was called: WO37 runs `ensureSchema` before every API route and the board writes rate limits, so even GET/retired route probes are not read-only. Static `/` was fetched without executing JavaScript: HTTP 200, WO37 marker present, body matches main index.html ignoring line endings.

## Preview gate and test procedure

1. Push feature branch / draft PR only. Confirm production revision stays unchanged. Inspect Cloudflare branch preview's deployed revision and actual DB binding. A version URL for the production Worker is NOT an isolated database.
2. With authenticated Wrangler, read-only verify `callassist-preview-db` identity and schema. Only after actual preview binding proof, apply WO37 `schema.sql` if required and additive `migrations/0038_pitch_sharing.sql` to that DB using the dedicated config:
   `npx wrangler d1 execute callassist-preview-db --remote --config wrangler.preview-db.toml --file migrations/0038_pitch_sharing.sql`
   This file targets only the preview DB. Do not use it to deploy. Never use the production binding to test migrations.
3. Use synthetic scoreboard nicknames, separate sessions, two teams plus unapproved account. Insert membership only in verified preview. Test publish, exact version replace, selected subset, active-draft/global-setting isolation, public board absence, CSRF, cross-team denial, stale preview after unshare, exclusion/screening, owner/viewer revocation, and unchanged session-derived scoring. Use an intercepted fake calendar, no real bookings. Do not publish real profiles.
4. Record deployed revision, preview URL, runtime binding proof, migration success and test results here/PR. Remote verification is a release prerequisite; local shim tests are not Cloudflare proof.

Completed preview evidence: [branch preview](https://feat-wo38-try-this-pitch-callassist.lililil.workers.dev/), version `d4789192`, build `0a1374da-d018-4137-895e-64999f5d8e52`, Git revision `da0a6f1e68863959e5b8f5c5bd761d139faf8c5c`. Actual branch runtime binding/name/ID and true feature flag were verified in Cloudflare before writes. Because Wrangler was unauthenticated, the equivalent additive SQL was applied through the existing authenticated dashboard console to the verified preview DB, with success response. WO37 tables self-initialized on synthetic preview account claims. Three synthetic accounts received preview-only membership; a fourth remained unapproved. `tests-live/wo38-preview.mjs --verified-preview-db=a232af4f-6fb7-4aae-9d18-057a20133aca` passed 23 real edge/API/Chrome checks, with in-memory credentials and intercepted fake calendar. Test share was unshared; synthetic fixture accounts, version rows and two score events remain in PREVIEW only. No production records created.

Operator approval SQL template (review concrete nickname/team/target before production use; parameterize in admin tooling):
```sql
INSERT INTO pitch_members(account_id,team_id,active,approved_at)
SELECT id, 'APPROVED_TEAM_ID', 1, CAST(strftime('%s','now') AS INTEGER)*1000
FROM score_accounts WHERE username_key='verified_nickname';
```
Verify exactly one affected row. Revoke with `UPDATE pitch_members SET active=0 WHERE account_id=(SELECT id FROM score_accounts WHERE username_key='verified_nickname');`. Do not expose internal IDs or membership lists publicly. Production membership/feature enablement needs approval.

## Production rollout — separate explicit approval gates

A. After preview proof and review, show exact PR head/base/diff and request **merge approval**. Merging main auto-deploys. Gate remains false; no pitch DDL runs from requests. After approved merge, verify Cloudflare build Git SHA, active Worker version/traffic and production binding.
B. Show the exact additive SQL file and verified production DB target; request **production migration approval**. Then apply only that file with `--remote`. Verify table names/counts only. No score data migration/delete. Membership approval and feature enablement require explicit approved nickname/team list and scope.
C. Show exact config change `PITCH_SHARING_ENABLED=false -> true` and approved membership actions; obtain **enablement/deployment approval**. Keep the repository source of truth aligned with dashboard settings. Verify active revision/binding and only approved smoke behavior; do not create production test records or bookings.

Rollback: first set sharing false with approval (a config-only redeploy), preserving scoring, accounts, all tables and saved copies. If necessary revoke selected membership/heads with separately approved scope. Revert WO38 application code only if disabling is insufficient; never restore the whole production D1 or delete score_* data. Keep additive tables for investigation. Removing tables is NOT routine rollback.

## WO37 legacy cleanup — separate, NOT performed

Current active `worker-api.js` no longer references AGENT_TOKENS/INVITE_CODES for authentication or legacy data queries; legacy routes are 410. Dashboard runtime secret inventory showed AGENT_TOKENS; INVITE_CODES was not listed. Values were not viewed. Before proposing secret deletion, recheck active/build/environment references and show the exact secret name/environment for specific approval.

Legacy table candidates: campaigns, scripts, script_versions, handoff_events, sessions, leaderboard_entries. **Do not drop them now:** `SCHEMA_SQL` and `schema.sql` still recreate them. `rate_limits` is ACTIVE and shared by WO37/WO38; it is not a cleanup target. All score_* tables are protected.

First prepare a separate reviewed change removing only legacy CREATE statements from both schema sources and maintaining schema parity; verify all active routes/tests and deploy only with approval. Then agree protected backup scope/location/access/retention with the user (legacy content may contain sensitive data). No export until export-specific approval. Obtain table-by-table drop approval only after no recreation is confirmed on the active version and approved backup verification is complete. Remote aggregate inventory remains pending Wrangler login. No cleanup migration is bundled with WO38.

## Test evidence

- Node tests: existing 36 plus 12 new API/DOM cases; local SQLite/D1 shim and mocked browser fetch, not Cloudflare.
- Real Chrome: WO37 43/43 and preserved booking WO24 11/11; local server/D1 shim and fake provider only.
- WO38 real Chrome: 15/15 two-user/cross-team/local-draft checks, synthetic accounts/fake calendar; screenshots in local artifacts (not production evidence).
- Test harness portability: file URLs encode Windows temp paths; separate test ports avoid an existing port-8000 service; fill targets exact auth fields. No product auth/scoring behavior changed.
- Cloudflare isolated preview: 23/23 passed on actual D1/edge plus real Chrome; approved binding proof and migration recorded above. Production `wrangler --remote` aggregate SELECT audit remains BLOCKED on local CLI authentication. No live provider submission tested or needed.
