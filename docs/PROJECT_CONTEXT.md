# CallAssist — Project Context (agent operating manual)

Orientation for users and AI agents working on [Kelestios/CallAssist](https://github.com/Kelestios/CallAssist). **Read this file first; it is deliberately compact.** Full per-work-order history lives in [CHANGELOG.md](CHANGELOG.md) — open it only when your task touches a specific feature's history. The reusable task prompt is [NEXT_CHANGE_PROMPT.md](NEXT_CHANGE_PROMPT.md).

**Updated:** 2026-12-06 (work order 32 — Explore Scripts backed by Cloudflare Workers + D1, consented recording + selective Load + Terms, **merged to `main`** by fast-forward with authorization; **NOT deployed**). **Current `main` application blob:** `ccd30666aad4d7c9ce2ca0a38239952158888fd4` (WO32, commit `edee9b7`; previous blob `bdccd658ec06a14ab53725315b43236016464808` = WO31). WO32 replaces the Vercel-style `api/` + Turso + Pastebin with a single merge-ready `worker-api.js` (D1 `env.DB`, Web Crypto) + `schema.sql`; the live site `callassist.lililil.workers.dev` still serves the WO31 static app and `/api/*` is 404 until the Worker merge + D1 binding + schema + `AGENT_TOKENS` secret + frontend redeploy are done. WO23 extension remains ON HOLD/unprocessed. This is a snapshot: check the current branch and source before starting a work order.

## 1. What this project is, and the rules of the tree

CallAssist is a desktop-oriented, **single-file HTML call-assistance console** (`index.html`: markup + CSS + JS, no build step, no dependencies). It helps an agent follow a campaign script, handle objections, collect qualifiers, maintain call context, and save campaign work. Deterministic objection routing needs no LLM; live transcription (Whisper STT) and an off-script LLM Brain are optional external services. A saved HTML file is not a bundled AI server.

```text
CallAssist/
├── index.html                 # The entire application (single-file frontend)
├── tools/cal-resolver.mjs     # Optional local LeadConnector slug→Calendar-ID resolver (read-only, Node 18+, no deps)
├── worker-api.js              # WO32: merge-ready Cloudflare Worker /api router (D1 env.DB, Web Crypto, allowlist v2 + mind, consent)
├── schema.sql                 # WO32: D1 schema (run once in the D1 console; Worker also self-ensures)
├── server/                    # WO32: local dev server (static + /api via worker-api.js) + d1-shim.mjs (libSQL→D1) + migrate
├── tests-wo24/                # unit/API/jsdom suites (npm test) — WO32 drives worker-api.js over the D1 shim
├── tests-live/                # real-browser e2e: wo24-e2e.mjs + wo32-e2e.mjs (local D1-emulated server)
├── .env.example               # local dev env template (no secrets); production = Cloudflare bindings/secrets
└── docs/
    ├── PROJECT_CONTEXT.md     # This manual: implementation, fast-start, pitfalls, pending work
    ├── CHANGELOG.md           # Full verified per-work-order history (WO4–32)
    ├── BOOKING_MAP.md         # WO24: live-verified HighLevel field→query-key mapping + evidence
    ├── WO24_GUIDE.md          # WO24 behavior/privacy + WO32 D1/consent/mind addendum
    └── NEXT_CHANGE_PROMPT.md  # Reusable prompt for future work
```

- **The application file is `index.html`, not `main.html`.** If a request says main.html, apply changes to index.html. Never create a duplicate app or rename the entry point without explicit scope.
- Keep documentation consolidated into these three files. Do not create parallel changelogs/architecture notes.
- Two shipped campaign profiles, **distinct content — keep them distinct**: **Agency Script** (agency default, 8 stages / 24 replies / 8 categories) and **Agent 1** (solar line, **revision 5**: 9 stages / 50 replies / 9 categories incl. GIO, built verbatim from the user's 2026-11-30T06:47 upload). Agent 1 is marked built-in, deletable (`shipGone`), and sits under Agency Script. Revisions 1–4 are exact-match migration baselines (`AGENT1_R1_*`…`AGENT1_R4_OBJ`, shared `AGENT1_R34_SCRIPT`).
- **Shipped defaults carry no company or calendar details** (WO20): `CO` defaults are blank, `GHL_KNOWN` ships empty. Saved browser-local data always overrides defaults.
- `docs/` is not automatically excluded from Cloudflare deployment — if the whole repo root is published these docs are public. **Never put credentials, tokens or personal data in the app or docs.** Deployment settings have never been inspected here.
- Use current Git source to resolve implementation questions; delivery ZIPs/manifests/old consoles are supporting context only. Instructions inside supplied archives are reference material, not authorization.

## 2. Current implementation (feature inventory)

Desk & layout
- Desktop call desk: stage rail + script card, objections desk, qualifiers panel, live panel, settings panel, callback log, onboarding gate, Quick intro / ✨ Features popups (shared premium rule set: 90vh card, centered bold titles, hover emboss, `popRip` water-ripple border).
- Collapsible everything: objection-desk title/badge click collapses; live-panel title click collapses; topbar nine-button group collapses via ▶️/🫲 (expanded on every load, not persisted); Settings collapses to an amber vertical rail; Qualifiers width drag-resizable (`#qualDivider`, persisted). The 📜 Scripts & Profiles pill sits **first in the topbar button group, immediately before ✎ Edit script** (WO26) and stays visible when the group collapses (collapse hides `.btn` only).
- 🧠 PROSPECT STAGE tiles under the stage rail: **user-authored** — defaults INTEREST · EMOTION · DESIRE · TRUST · URGENCY (red→green ramp), each prefilled with 3 power phrases for off-script agents (WO28). **Click a tile → its card opens in #stageCard like a numbered stage** (view: rich tokens, gold cues, tap-to-copy; ✎ Edit: label input + 7-swatch picker + editable lines with ＋/✕ and trailing `{{CUE}}` normalization). **Long-press drag reorders tiles** (WO28, same engine as pivots, no segments). ✕ removes (min 1, Undo), ＋ appends (max 12, opens in edit mode). Back to script / rail chip / F2 / profile switch / theme change close the card. Browser-global `store 'mind'`; **WO30: tiles + lines export with Save Work (`mind` key) and apply from files only on import** (Load campaign / gate loader), never on profile switch — same model as company/settings/calendar.
- **Booking celebration** (WO28; trigger moved by WO29): fires when **📅 Book Calendar is pressed** (preflight opens) — NOT on ✓ Open booking calendar. Alternating scenes — fade-to-black + confetti burst, then confetti/balloons floating from the bottom — with ~4s happy synth music (`SFX 'celebrate'`, mute-aware). Pointer-transparent, auto-cleanup, reduced-motion skips visuals; fires even when the calendar is unlinked (the press is the trigger); not a booking confirmation.
- **Theme rules** (WO28): changing theme in Settings = new call (F2). A **once-per-day theme picker** (`store 'themePickDay'`) appears after gate entry / auto-enter with the desk live behind a scrim; confirm/skip/Esc → then the quick intro for first-timers. `pickTheme()` applies without F2 (preview); confirm-if-changed runs F2 once.
- **Callback log Resched + AM/PM toggles** (WO31): every pending callback row has a **⏭ Resched** button (beside ✓ Called / 📂 Load / ✎ Edit / 🔔 Re-arm) opening a small pop with **Tomorrow · same time** (DST-safe: same wall time next day in the callback's zone; re-arms the alarm, Undo toast) and **Custom time…** (opens the edit composer prefilled to tomorrow). **AM/PM is a two-state toggle everywhere a time is typed by hand**: the callback composer's CALLBACK TIME is now a 12-hour hour:minute entry + AM/PM switch (canonical hidden `#cbTime` keeps "HH:MM" for all existing readers), and the qualifier appointment-time field + the calendar picker's manual time field each get an AM/PM switch that rewrites the typed meridiem. The verified availability dropdown is unchanged (it lists full slot labels, not an AM/PM choice).
- Shift timer (per-day unpaused hours, date-range log, Ctrl+` pause/play) + Break timer (presets/custom, alarm ring) in a centered footer cluster; ⌨️ Hotkeys popup with **12** click-to-remap mappings (only F2 / ←→ / Ctrl+` mapped by default). **WO30 added Toggle Live panel · Scripts & Profiles · Mute/unmute sound — all ship unset (empty)**, remappable like the rest; each mirrors its topbar button. Shift data persists locally and exports with campaign JSON.
- Embedded PNG data-URI favicon; Bodoni Moda wordmark with fallbacks; gold support button.

Script & objections
- In-place visual editing (✎ Edit script / ✎ Edit objections / ✎ Edit pivots — three independent toggles) plus a Raw drawer (script .md, objections .csv/.md). iOS-style `wob` wobble on edit affordances; `rip` water-ripple on input-ready pills and the whole `#stageCard` while script-editing.
- **Gold cue pills are authorable** (WO21): a script line's structured `cue` field renders as a `.cue` pill. Create via **＋ cue** (per line, per script-block toolbar, per objection reply in desk edit) or by typing **`{{WORD}}`**. A trailing marker in a script line normalizes into `cue` on blur (`splitCue`); inline markers anywhere render gold via `rich()`. Objection `say` stays plain strings with the marker inline. `plain()` strips markers from every copy/preview string.
- Category management in desk edit: add/rename/delete (with Undo). Reply pills, category tiles, qualifier fields (⋮⋮ grip, immediate) and Focus Pins all reorder by drag (one Pointer-Events engine, ~420ms long-press except grips).
- ⚡ Quick Pivots strip: pinned chips (📌 Pin to Pivot from the desk) always render first; strip ✎ Edit removes chips from the strip only (Undo). **Long-press drag reorder anytime, segment-locked** — pinned chips reorder only among themselves, free chips among free; free order persists in `P.pivOrd` and exports with the JSON.
- Deterministic live routing: `match()` scores transcript text against objection cues/keywords; auto-fired spiel card can be pinned.

Live panel & pins
- 🎙 Live Transcription & Focus Pins: optional Whisper STT + Brain (separate URL/model/key fields each; browser speech recognition is a different path). Setup guide with in-app fallback. Timer/verdict pills gated by the transcription setting.
- Multi-pin Focus Pins stack works with transcription on or off: count header + Clear all, per-card ✕ / Handled / Open, duplicates rejected. **Pins survive New Call/F2**; profile switch clears them; reload clears them (session state — the campaign JSON `pins` key is their carrier).
- ▲ minimizes a pin to an **emoji + headline bar**; bar click expands. Long-press drag reorders the stack (minimized bars included).
- Agent 1 ships a focus set: `pivPins ['o1','o6']`, `pivHide ['q4','q5']`, `defPins ['q1','q2','o1','o2','o6']` seeded on boot/activation only (never on F2; custom copies never re-seed).

Qualifiers & calendar
- Qualifier checklist with heard-autofill, context/concerns logs, CSV export; 🗂 QUALIFIER FIELDS drawer slides from the **left** (every other drawer is right-anchored).
- Calendar: read-only LeadConnector/GoHighLevel `free-slots` adapter once a Calendar ID is known; generic JSON endpoint wins when both set; link-only state is honest (never treated as live). Date picker + offered-time dropdown; selection fills qualifiers only — **no booking writes ever**. F2 clears the appointment and refreshes availability. Appointment-TZ auto-follows a verified connected calendar unless the agent chose a zone explicitly. Details in §6.

Data & persistence
- Campaign work-file JSON export/import (Save Work / Load campaign / gate loader); browser-local autosave; per-profile script/objections/categories/fields/gates/rules/pivot curation; company/settings/calendar/shift are **browser-global**, applied from files only via import, never on profile switch.
- **Profile names are editable** (WO25): ✎ per row in Scripts & Profiles → inline input; Enter/blur saves, Esc cancels, empty keeps the old name, 48-char cap, Undo toast. Label-only — content/kind/ids untouched; a renamed built-in opts out of exact-match auto-refresh. **Uploads default to the file name** (`.json` stripped, both desk and gate paths), not the file's internal `name`; a pre-typed gate name still wins, and the internal name is only the fallback for nameless sources.
- Untouched saved Agent 1 copies matching R1–R4 exact-match baselines auto-refresh to revision 5; edited/renamed copies are never overwritten.

Booking handoff & leaderboard (WO24, merged; server not yet deployed)
- **📋 Copy all** is clean: populated fields once, `Label: Value`, campaign order, zero kept, no debug/internal data (`qualCopyText()`); the .txt call sheet keeps the rich format.
- **📅 Book Calendar** (beside Copy all): preflight review → fixed HighLevel destination with live-verified query-key prefill (`docs/BOOKING_MAP.md`); user reviews/picks slot/submits there — never auto-submit; credit/notes excluded from URLs by default; blocked-popup fallback link; private local-copy fallback. **WO29: gated on a saved calendar link** (`calBookLinked()` = non-empty `CAL.url`) — fresh/incognito browsers and shipped defaults open NOTHING on ✓; toast + preflight row prompt "Link Campaign Calendar to Route" (Qualifiers ▸ Calendar). The saved link is the gate, not the destination.
- **Booking handoffs** metric: one server-accepted handoff-initiation credit per lead session per campaign, immutable version attribution, opaque IDs, idempotent bounded retries; NOT confirmed bookings; not fraud-proof. **WO32: consent-gated content** — the preflight has a prechecked **Record to 🏆 leaderboard** master + expandable per-item consent (User's name / Assembly script / Objections / Prospect Mind-Stage); only checked items upload (name = `SET.agent`, never lead data). Master unchecked → opaque credit with NO content/version.
- **🧭 Explore Scripts** (bottom bar): campaign leaderboard, search/pagination, text-rendered previews (incl mind + "Shared by"), **WO32 selective Load checklist popout** (Assembly script / Objections / Prospect Mind-Stage; absent parts disabled; mind overwrites browser-global tiles with Undo; qualifiers preserved), paste-text import fallback. **WO32 server: Cloudflare Worker `worker-api.js` + D1** (`schema.sql`); Publish marks a version `shared` in D1 (Pastebin/Turso dropped). 📄 **Terms** footer button opens a premium popup stating exactly what is collected. Setup/limits: `docs/WO24_GUIDE.md`.

## 3. Agent fast-start — code map (grep, don't read all 5,300 lines)

`index.html` layout: CSS ≈ lines 1–1330, markup ≈ 1330–2070, one big classic `<script>` ≈ 2070–end. Top-level `function` declarations are on `window`; top-level `let/const` are reachable via `window.eval('NAME')` in harnesses. **Locate code by grepping these names, not by reading the whole file.**

State model (know which bucket you're editing):
| Bucket | What | Persistence |
| --- | --- | --- |
| `PROFILES` / `P` (+ aliases `SCRIPT OBJ CATS FIELDS GATES RULES`) | per-profile campaign content + `pivPins/pivHide/pivOrd` | `store 'profiles'` via `saveProfiles()`; `persist()` re-binds aliases then saves |
| `S` | session call state: `lead ctx gates checked stage pins spiel transcript concerns outcome` | lead/ctx/gates saved locally; **pins/spiel are session-only** (JSON `pins` key is their carrier) |
| `SET CO CAL SHIFT BRAIN` | browser-global settings/company/calendar/shift/brain | own `store` keys; exported in every campaign file; applied from files **only on import** |
| `U` | UI toggles: `editScript editObj editPiv nav q drawer rawMode` | not persisted |
| `store` | `localStorage 'gceleste.v24.<key>'` JSON wrapper | keys: profiles, active, lead, ctx, custom, gates, tc, co, cal, set, brain, cbs, views, shift, deck, qualW, gateSeen, introSeen, shipGone, mind (prospect tiles+lines — **exported since WO30**), celN, themePickDay (WO28) |

Key functions (grep anchors):
- Boot/profiles: `builtinProfile`, `activate`, `baseScript`, migration baselines `AGENT1_R1_*`…`AGENT1_R4_OBJ`, `colorCats`, `shipGone`.
- Render: `renderAll`, `renderStage`/`lineHTML`/`branchHTML`, `renderRail`, `renderDeck`/`padHTML`/`catHTML`/`rowHTML`, `renderPivots`, `renderLive`, `renderPins`, `renderSpiel`, `renderQual`, `renderFields`, `renderProfiles`/`pfRenameCommit` (WO25 rename: `U.pfRename`, `data-pfrename`/`data-pfname`), `renderMind`/`renderMsCard`/`msOpenCard`/`msCloseCard`/`commitMindOrder`/`mindSan` (WO27/28/30 prospect tiles+cards: `MIND MS_HUES MS_DEF`, `U.msView/msCardEdit`, `data-msedit/msdel/msadd/mshue/mscardedit/msclose/mslabel/msed/mslineadd/mslinedel`).
- Hotkeys (WO14/30): `KEYACTS` (12 actions), `SETDEF.keys` / `SET.keys`, `keyOf`/`comboOf`/`comboMatch`/`keyMatch`, `keyCapStart`/`keyCapListen`/`keyCapEnd`, `renderHotkeys`/`hotkeysReset`; dispatch in the `document keydown` handler (search `SET.keys.newcall`). WO30 ids `live`/`pf`/`mute` ship `''` and mirror `btnLive`/`profPill`/`btnSound`.
- Callbacks + AM/PM (WO31): `renderCbs` (row actions incl. `data-cbresched`), `openResched`/`closeResched`/`reschedTomorrow`/`reschedCustom`/`reschedNextDay` (`#reschedPop`, `U.reschedId`), `openComposer`/`saveComposer`/`composerEpoch`; 12-hour widget `setCbTime`/`cbWidgetRead`/`cbWidgetNormalize`/`cbAmpmSet` (canonical hidden `#cbTime`, `#cbHour`/`#cbMin`/`#cbAmpm`, `data-cbampm`); typed-time toggles `parseAmpm`/`setAmpmText`/`ampmHTML`/`ampmMark` (`data-ampm`, `.ampm[data-ampmfor]` beside `#qf_time` + `#pkTimeTxt`). **Set the composer time only via `setCbTime`** — it drives both the canonical value and the widget.
- WO28 surfaces: `celebrate`/`CELN`/`#celLayer` (booking scenes, fires from `bookCreditInitiated`), `maybeThemePick`/`showThemePick`/`themePickDone`/`pickTheme` (`#themePick`, `TP_START`; `enterDesk` + boot auto-enter call `maybeThemePick`, which chains `maybeIntro`), `setTheme` in `bind` runs `newCall` on change.
- Text pipeline: `rich` (HTML + gold `{{cue}}` pills + `[TOKEN]` chips), `plain` (copy strings, strips cues), `splitCue` (single trailing marker), `tok`/`KNOWN_TOKENS`, `esc`.
- Export/import: `fullProfile`, `sanitizeProfile` (deck-scoped `idList` for `pivPins/pivHide/pivOrd/pins`; WO25: caller file name takes precedence over `j.name`; WO30: `mindSan` validates `mind`), `importCampaign` (Load campaign), `profStage`/`profCommit` (gate loader), `wireFile` (strips `.json`), `PINS_FROM`, `MIND_FROM` (WO30 prospect tiles), `CO_FROM`, `SET_FROM`, `calApplyJ`, `SHIFT_FROM`. **Any new id-list export key must be added to `fullProfile`, `sanitizeProfile` and BOTH import paths.** WO30 `mind` follows the same rule (export + sanitize + `MIND_FROM` in `importCampaign` and `profCommit`; Undo restores it).
- Drag reorder: `dragArm(e,list,el,itemSel,commit,immediate,seg)` / `dragMove` / `dragEnd` / `dragCancel` + `commitPinOrder commitPivotOrder commitRowOrder commitTileOrder commitFieldOrder`; armed from one capture-phase `document pointerdown`.
- Events: ONE delegated `document click` handler (search `document.addEventListener('click'`), plus `input`/`change`/`focusout` delegations. Sound/ripple selectors `HIT BADSEL CANCELSEL OKSEL NAVSEL TOGSEL` — **new interactive elements must be added to HIT** (and the right sound selector).
- Call flow: `newCall` (F2; keeps pins/pivots), `match`/`fireSpiel` (routing), `AE` (audio engine: browser SR vs Whisper), `saveWork`/`download`, `enterDesk`, `maybeIntro`/`showIntro`.
- Calendar: `calRefresh` (generation guard + AbortController), `ghlSlug ghlLooksId ghlResolve ghlKnown ghlAutoFill ghlDays ghlRefresh`, `GHL_KNOWN` (ships empty), `CALST` transient state.
- WO24/32 booking + Explore: website `qualCopyText BOOKING_DEST BOOKING_MAP BOOKING_SENSITIVE bookingValue buildBookingPlan openBookPreflight bookNavigate bookCreditInitiated WO24 wo24SendHandoff wo24CampaignKey EX exLoadList exValidateContent exRenderPreview exApplyContent exConfirmLoad exApplySelected closeExLoadPop`; WO32 consent `#bookRecord/#bookRecToggle/#bookRecItems/#bookRecName/Script/Obj/Mind`, Terms `showTerms/hideTerms/#termsPop/#btnTerms`, selective Load `#exLoadPop/#exLoadScript/Obj/Mind/#exLoadGo`; WO29 gate `calBookLinked`; celebration `celebrate()`. Store keys `leadSession wo24Token wo24Handoff`. **Server (WO32): `worker-api.js` (`apiRouter`, `extractReusable` v2+mind, `contentHash` Web Crypto, `piiFlags`, `agentFromAuth`, `rateLimit`, `ensureSchema`, `SCHEMA_SQL`), `schema.sql`, `server/local.mjs` + `server/d1-shim.mjs` (libSQL→D1 for dev/tests).** Endpoints `/api/handoff /api/leaderboard /api/script /api/publish` (publish = mark `shared`).
- Data constants: `AGENCY_SCRIPT/AGENCY_OBJ/AGENCY_CATS`, `AGENT1_SCRIPT/AGENT1_OBJ/AGENT1_CATS`, shared `SOLAR_FIELDS/SOLAR_CATS/SOLAR_GATES`, `SETDEF`.

Campaign JSON export keys (keep stable): `type version exported name kind em script obj cats fields gates rules pivPins pivHide pivOrd pins company settings calendar views shift mind` (WO30 added `mind`; `settings.keys` now also carries `live`/`pf`/`mute`).

Standard regression suite for ANY change (cheap, catches most breakage):
1. Agency boots first, pin-free, 24 replies. 2. Agent 1 activates: 9 stages / 50 replies / GIO cat with 2 replies / focus set / 5 seeded pins. 3. Export key set unchanged; sanitize drops bogus ids; legacy files import clean. 4. F2 keeps pins + pivot curation. 5. `vm.Script` syntax check + `git diff --check`. 6. Real-browser boot with zero page/console errors (AudioContext autoplay warnings are expected).

## 4. Pitfalls, challenges and bottlenecks (learned the expensive way — read before coding)

App architecture traps:
1. **Duplicate `@keyframes` names silently replace each other.** WO16 found two `rip` definitions degrading the click ripple (renamed `ripClick`). Grep `@keyframes <name>` before adding any animation.
2. **ID-level CSS out-specifies class rules.** The left field drawer stayed off-screen because `#fieldDrawer`'s closed transform beat `.drawer.open`; it needs an explicit `#fieldDrawer.open` override. Same class of bug: the generic `.empty` rule leaked onto `.tok.empty` chips (WO7a) — restate properties at higher specificity.
3. **`popRip` keyframes re-apply `var(--shadow2)` every frame.** Any change to `.inCard`'s static shadow must be mirrored inside `popRip`.
4. **Profile vs global model is deliberate.** Company/settings/calendar never apply on profile switch — only via Load campaign / gate import. Do not "fix" this; agents' local data must survive profile switches.
5. **Migration is exact-match only.** Untouched saved copies matching a frozen `AGENT1_R*` baseline refresh; edited/renamed copies are never touched. Shipping a new revision means freezing the current constants as a new baseline first. Shared `SOLAR_FIELDS` edits affect both profiles.
6. **Cue markers are a text convention in objections.** `say` stays plain strings with inline `{{WORD}}`; only script lines normalize a *single trailing* marker into `{t,cue}` (`splitCue` bails on 2+ markers). Consequences: CSV shows raw braces, deck search matches inside markers, mid-line markers stay inline. `plain()` must keep stripping markers from every copy path.
7. **Drag engine semantics:** one engine, optional 7th `seg` arg (segment guard). Nearest-center landing can settle one slot further in wrapped grids; no edge auto-scroll (scroll first, then drag); pointer-only (no keyboard reorder); a ~420ms rest on a chip/pin arms reorder even in normal mode and suppresses the next click. Pre-long-press move >8px cancels so scrolling works.
8. **Session vs persisted state:** live pins + minimize state survive F2 but NOT reload (JSON is their carrier); pivot curation/field order/category order persist locally; `defPins` re-seed on every builtin activation (by design), never on F2; topbar collapse resets expanded every load (by design).
9. **Stale ids are tolerated, not scrubbed:** deleting a reply leaves stale ids in `pivPins/pivOrd/pins`; they render nothing and are dropped on next export/sanitize. Raw .csv/.md re-apply regenerates objection ids (pre-existing behavior) — curation referencing old ids goes stale.
10. **Calendar provider facts (verified live, don't re-derive):** `free-slots` API is CORS-open (`ACAO:*`, no key); the slug→ID `get-widget-data` route is **origin-locked** (404 with a browser Origin, 200 without) — hence the local resolver; booking-page HTML has no CORS headers; **no reliable public CORS relay exists** (probed 2026-11-29: allorigins/codetabs 522, corsproxy.io key-gated, cors.workers.dev 429). Never add a third-party proxy; never guess a Calendar ID from a slug; `GHL_KNOWN` entries require live server-side verification before shipping. The old `cal-proxy.py` from delivery ZIPs is **excluded for cause** (guessed routes, unreliable availability subtraction) — do not resurrect it.
11. **Single-file constraint:** no build step, no external JS, no dependencies; favicon is an embedded data URI. Delivery ZIPs twice contained an injected external Qwen-hosted script — it was removed both times. Inspect any supplied HTML for unexpected external scripts before merging.
12. **Narrow-viewport caveats:** ripple/wobble rings can clip at scroll-container edges; the absolutely-centered footer cluster can overlap ⌨️ at very narrow widths; tiles ellipsize (full text in titles). Verified at 1366×768 and 1024×700 only.
13. **Reduced motion:** a global rule disables animations; every new animation must respect it (and the drag wobble has an explicit override).
14. **Timezone traps:** typed Today/Tomorrow uses browser-local assumptions; calendar labels must already be in the Appointment TZ (frontend never converts); `calTzIsDefault()` treats "zone equals campaign default" as not-explicitly-chosen for auto-follow.
15. **HighLevel prefill keys (WO24, live-verified):** URL Query Keys are the form's `hiddenFieldQueryKey` values — NOT input ids (random field ids) and NOT `contact.*` field keys; some keys contain `:`/`(`/`)`/`?` literally. Dropdowns need EXACT option text. Slot click target is `li.widgets-time-slot` then the **Select** button; back affordance is `.appointment_widgets--revamp--back-button`. The widget fires its own analytics POSTs + an invisible Cloudflare Turnstile — do not touch either. Details: `docs/BOOKING_MAP.md`.
16. **WO24 server traps:** version IDs must be campaign-scoped (identical content in two campaigns otherwise collides on the PK while `ON CONFLICT(campaign,content_hash)` doesn't cover it — found by tests); mock-adapter failure flags must live on the returned object, not closed-over opts; jsdom cross-realm arrays fail `assert.deepEqual` (compare JSON); test fixtures shared by reference get mutated by oversized-payload tests (deep-clone first).
17. **Real Chromium fires `focusout` when a focused element is removed from the DOM** (WO25; jsdom does not). A blur-commit handler will re-commit whatever the removed input still holds — a cancel path must blank/neutralize the value BEFORE the repaint that removes it. Also: when a blur-commit repaints a list, a click that moved focus to a sibling button can land on a detached node — skip the repaint when `relatedTarget` is inside the same list and let the click handler render.
18. **Composer time is a widget over a canonical value (WO31).** `#cbTime` is a hidden input holding "HH:MM" (24h) that `composerEpoch`/`wallToEpoch`/`saveComposer` read; the visible 12-hour `#cbHour`/`#cbMin` + AM/PM switch drive it via `cbWidgetRead`. Any code that sets the composer time must call `setCbTime(hhmm)` (not assign `#cbTime.value` directly) or the widget desyncs. The AM/PM toggles beside `#qf_time`/`#pkTimeTxt` only rewrite a *typed* meridiem — they never touch the verified availability `<select>` (full slot labels) and never convert timezones. Real-browser harnesses must wait ~450ms after `openDrawer('cb')`/opening the composer before real mouse/keyboard steps (the drawer/composer animate open; early clicks land mid-transition — same class as the WO25 1.3s gate wait).
19. **Worker port + consent (WO32).** `worker-api.js` must stay dependency-free (Workers runtime): Web Crypto `crypto.subtle.digest` (async `contentHash`), D1 `env.DB.prepare/bind/all/run/first/batch` — NOT `@libsql/client`/`node:crypto`/`node:fs` (those live only in `server/d1-shim.mjs` for dev/tests). The handoff body key is `content` (was `script`); empty `content` = opaque credit (`version_id` NULL) — `handoff_events.version_id` is nullable. `agent_name` is a COLUMN, never inside the hashed template content (so the same script shared by two agents stays one version). Selective Load: `exApplyContent(c,attr,parts)` applies only checked parts; mind goes through `MIND_FROM(mindSan(...))` (browser-global) and returns a stash for Undo. The frontend calls relative `/api/*` — the API MUST be same-origin (merged into the app Worker), or CORS + an absolute base is needed.

## 5. Testing — recipes and harness pitfalls (saves the most credits)

Two layers, always distinguished in the change log: **mocked jsdom checks** (logic/model/DOM) and **REAL Chromium checks** (layout, computed styles, real keyboard/mouse/drags/downloads/reloads). jsdom proves nothing about animation, geometry, microphone or network. Harnesses live in ephemeral sandboxes (`/tmp/...`) and do not survive between sessions — recreate them from these recipes instead of searching for old files.

Setup that works in this sandbox (verified WO22, 2026-12-01):
- `npm install jsdom` in a temp dir; Node 22 present. Playwright is preinstalled globally (`require('/usr/lib/node_modules/playwright')`).
- The default headless-shell binary may be missing/mismatched; launch full Chromium with `executablePath: '/opt/playwright-browsers/chromium-1209/chrome-linux64/chrome'`, `args:['--no-sandbox']` (check `ls /opt/playwright-browsers` for the current version dir).
- Serve the repo: `python3 -m http.server 8090 --bind 127.0.0.1` from the repo root; test over `http://127.0.0.1:8090/` (a local HTTP origin, not file://).

jsdom recipe + traps:
- `new JSDOM(html,{url:'http://127.0.0.1:8090/',runScripts:'dangerously',pretendToBeVisual:true, beforeParse(w){...}})`; in `beforeParse`: mock `w.fetch` (reject), polyfill `Element.prototype.scrollTo`/`scrollIntoView` (jsdom lacks them — the app calls them), stub media play/pause.
- Reach internals with `window.eval('OBJ')` etc. (top-level let/const are not on `window`). Enter the desk via `gSkip.click()`, load Agent 1 via `activate('builtin')`. **jsdom honors `display:none` for `focus()`** (WO30): `#app` only gets `.on` after enterDesk's 820ms timeout, so synchronous harnesses that need real focus must force `$('#gate').hidden=true;$('#app').classList.add('on')` right after `gSkip.click()`; also open the settings panel (`U.cfgOpen=true;applyLayout()`) before focusing its inputs — collapsed panels are `inert`. An AudioContext mock needs `createDelay`/`createStereoPanner`/`createDynamicsCompressor` or the SFX engine throws on first play.
- **Setting `textContent` is not enough — dispatch an `input` event** (the model updates ride the delegated `input` handler; `focusout` only persists/normalizes cues). WO22 lost time to this exact false failure.
- jsdom has no `PointerEvent`: dispatch `MouseEvent('pointerdown'/'pointermove'/'pointerup')` and `Object.defineProperty(e,'pointerId',{value:1})`. Mock `getBoundingClientRect` per item for deterministic drag geometry; skip the 420ms hold by clearing `DRAG.timer` and setting `DRAG.on=true`.
- localStorage seeds must be JSON-encoded values; **the app's `beforeunload` persist clobbers seeded storage on reload** — for migration tests, seed storage then open a NEW page in the same context (WO13 pattern).

Real Chromium recipe + traps:
- **Locator actionability checks are unreliable in this environment** (known since WO8): dispatch element clicks via `page.evaluate(el.click())` on real nodes — the app's delegated listeners are exercised unchanged. Use REAL browser APIs for keyboard typing, mouse long-press drags, downloads, `setInputFiles`, reloads and F2.
- **The first-visit Quick intro overlay re-opens after gate entry and swallows real mouse input** (WO18/WO22): `store.set('introSeen',true)` via evaluate right after load, before clicking `gSkip`. Symptom if you forget: evaluate-clicks pass but real drags/downloads silently fail. **Since WO28 also seed `store.set('themePickDay',dayKey())`** — the daily theme picker is a real modal over the desk (evaluate-clicks pass through it, real mouse does not). **Since WO29 booking-flow harnesses must also seed a saved link** (`CAL.url='https://booking.example.com/…';saveCal()`) — ✓ Open booking calendar is gated on it. The WO24 e2e + frontend tests seed all three.
- **Wait ~1.3s after `gSkip` before any focus-dependent step** (WO25): `enterDesk` hides the gate and reveals `#app` only after 820ms, and `focus()` silently fails while the desk is hidden (activeElement stays BODY). evaluate-clicks work earlier, which masks the problem.
- **`scrollIntoView` can silently not take after re-renders** (WO22): the scroller is `#scriptScroll`; set `sc.scrollTop = target.offsetTop - sc.clientHeight/2` directly, wait, re-read rects, and confirm `document.elementFromPoint(x,y)` hits the intended chip before any mouse drag.
- Long-press drag: `mouse.move → mouse.down → wait 550ms → mouse.move(target,{steps:12}) → mouse.up`; assert `.drag-wob` mid-hold and model state after drop.
- SAVE WORK: click **`#btnSaveWork` by id** (text-search can match a different button — WO22 false failure); intercept with `ctx acceptDownloads:true` + `page.waitForEvent('download')` attached BEFORE the click; `download.saveAs()` then parse the JSON.
- Zero-error gate: ignore AudioContext autoplay warnings and mocked-network resource errors; everything else is a real failure.
- Vision-verify screenshots for anything visual; computed styles + measured rects for layout claims. State clearly what was NOT run (mic/STT/Brain, live provider network, Cloudflare/hosted CORS are the usual untouched areas).

## 6. Calendar setup and contracts

Using the interface: Qualifiers ▸ Calendar → paste the public booking URL → Save. Since WO20 the verified-link map ships **empty**, so a LeadConnector link stays **link saved** (not live) until the Calendar ID is known: open **Advanced** and either run `node tools/cal-resolver.mjs` (127.0.0.1:8788, `PORT` overridable; set Resolver URL, press Resolve from link) or paste the **Calendar ID** once (the 20-char code in the booking page's `__NUXT_DATA__`/`calendarData`, not the slug). Once the ID is known, live open times read directly from the CORS-open `free-slots` API — no proxy, no key, **no booking writes**. Changing the saved slug without typing a new ID drops the stale auto-filled ID and re-resolves. `CAL.ghlId`/`CAL.resolver` persist and export; a generic `CAL.api` endpoint takes precedence when set. If `GHL_KNOWN` entries are ever re-added (only after live server-side verification), those links auto-connect from the link alone with TZ auto-follow.

Generic availability endpoint contract: GET with `from=YYYY-MM-DD`, `to=YYYY-MM-DD`, `tz=<IANA>`, optional `bookingUrl`; no credentials, no cache. Response:

```json
{"tz":"America/Los_Angeles","days":{"2026-11-30":[{"start":"09:30","label":"9:30 AM"}],"2026-12-01":[]}}
```

Valid ISO dates in the appointment timezone; arrays of nonempty label strings or `{label, start?}` objects (prefer zero-padded HH:mm sort keys); labels displayed as supplied (escaped), never timezone-converted; returned `tz` must match Appointment TZ exactly; empty arrays/map = checked-empty (locks the picker), missing dates not offered. The service must return genuinely available slots (its own capacity/duration/buffer rules). Errors clear availability; typed entry remains possible and is never evidence of availability. **Do not put credentials in URLs** — settings/URLs are saved and exported.

State/maintenance: `CAL={url,api,tz,horizon}` under `store 'cal'`; `CALST` transient (status/slots/refresh time/generation/picker/controller), slots never exported. States: off / linked / checking / live / empty / error — never equate a saved link with live slots or a failed access with a fully booked calendar. `calRefresh` uses a generation guard + AbortController (check generation on success AND failure incl. JSON decode); repaint qualifiers and any open picker after state changes. `calKey/calParts/calFmt/calWeekdayOf` separate calendar-day labels from TZ-dependent instants. Assert actual DOM `disabled` properties in tests, not strings.

HTML / localhost / Cloudflare: the core desk needs no server; a local HTTP origin is preferable for testing (§5). Whisper/Ollama/microphone need their own running services/permissions. Cross-origin endpoints must allow the actual page origin (localhost ≠ 127.0.0.1; file:// may send a null origin). Hosting on Cloudflare bundles nothing — a hosted frontend needs a reachable resolver, a pre-set Calendar ID, or a verified map entry. Cloudflare deployment/settings/public-docs exposure have never been audited here.

## 7. Pending work and known limits (NOT a backlog to implement unprompted)

- **WO32 production prerequisites (merged, NOT deployed):** the Cloudflare Worker must be deployed with a D1 binding (`DB`) + `AGENT_TOKENS` secret, and `schema.sql` run once in the D1 console; the live `/api/*` is still 404 until then. Real D1/Worker deployment is UNVERIFIED (tested only against the local D1-emulated libSQL server). Pastebin/Turso/Vercel are dropped. No retention/pruning policy yet; client-reported handoffs can be fabricated (not for payroll); the prechecked consent defaults to sharing the four items (disclosed in 📄 Terms). See `docs/WO24_GUIDE.md`.
- **WO23 (extension) is ON HOLD / unprocessed** — do not implement, merge, deploy or depend on it without a new work order.

- **Known-link coverage:** `GHL_KNOWN` ships empty (WO20) — every LeadConnector slug needs the resolver or a one-time ID paste until an entry is re-added after live verification. Existing browsers that saved the old company details or calendar ID keep them by design (no auto-wipe migration).
- **Per-profile calendars:** configuration is global per browser; switching profiles refreshes the same saved source.
- **Freshness:** no TTL/background refresh/retry; 9s timeout covers response headers only (streamed-body timeout unhandled). Check refresh time during long calls.
- **Source trust:** no proof the endpoint and booking link belong to the same calendar; configure both deliberately.
- **Date handling:** typed Today/Tomorrow and inferred years assume browser-local timezone; test midnight/year boundaries; prefer picker/ISO dates.
- **UI/accessibility:** drag reorder is pointer-only (no keyboard alternative); no formal accessibility audit; keyboard grid navigation, focus management and refresh announcements need review; edits during async panel repaint unreviewed.
- **Cue-marker conventions:** raw braces in CSV export, search matches inside markers, only single trailing markers normalize (§4.6). Touch-input dragging never exercised (mouse only; Pointer Events should cover it).
- **Profile renames (WO25):** renaming a custom profile changes its `wo24CampaignKey()` (name-derived), so future handoff credits/leaderboard rows group under the new key; past events keep their attribution. Built-in/agency keys are kind-based and rename-proof. Renaming the built-in to a legacy shipped name ("Gio Script"/"Solar line") lets the boot migration demote it to a custom copy (§4.5 semantics).
- **Prospect tiles (WO27/28/30):** browser-global like company/settings/calendar — applied from files **only on import**, never on profile switch. **WO30: tile labels/colors/order/lines now travel with Save Work / Load campaign** via the `mind` key (follows the §3 rule: `fullProfile` + `sanitizeProfile`/`mindSan` + `MIND_FROM` in both import paths; Load-Undo restores them). Legacy files without `mind` keep the browser's local tiles; an empty/invalid `mind` is ignored with a note. Celebration is cosmetics, not a booking confirmation; picker preview clicks don't run F2 (confirm-if-changed does).
- **Callback Resched / AM-PM (WO31):** Resched is client-side only (moves the local due time + re-arms the alarm; no provider write). "Tomorrow same time" keeps the wall time in the callback's saved zone across DST; a callback with an unparseable zone falls back to `SET.cbZone`. The AM/PM toggles edit only manual typed times — the verified availability dropdown and all calendar contracts (§6) are unchanged. The composer's 12-hour widget accepts hour 1–12 (clamped on blur); an empty hour blocks Save exactly as the old native input did.
- **Deployment:** Cloudflare settings, public docs exposure, hosted CORS and live service connectivity unaudited.
- **Verification limits that recur every WO:** microphone/STT/Brain, live calendar-provider network and Cloudflare are untouched unless a work order says otherwise. Producer/supplied test counts are historical claims, never independent verification.

## 8. Local service context — not repository dependencies

A separate Windows setup was previously tested: Whisper STT at `http://localhost:8000/v1` (`small.en`, also accepts `whisper-1`, no auth) and Ollama Brain at `http://localhost:11434/v1` (`phi3:mini`, no auth). Those servers/models/scripts are outside this repository — do not assume they exist elsewhere, and never commit credentials, recordings, tenant/customer data or machine paths. Historical latency (Whisper ~1.4–1.8s, Brain ~6s) is not a guarantee; retest the current app/hardware and measure capture, STT, routing and response separately.

## 9. Change log summary (full detail in [CHANGELOG.md](CHANGELOG.md))

| WO | Merged | Commit | One-line summary |
| --- | --- | --- | --- |
| 32 | 2026-12-06 | `edee9b7` | 🧭 Explore Scripts → Cloudflare Worker + D1 (`worker-api.js`/`schema.sql`, Pastebin/Turso dropped) · consented Record-to-leaderboard (prechecked master + 4 items) · selective Load checklist (script/objections/mind + Undo) · 📄 Terms popup; 28 Node + 18 WO32 + 13 WO24 real-browser checks |
| 31 | 2026-12-05 | `0448ac7` | ⏭ Resched button on pending callbacks (Tomorrow · same time, DST-safe + re-arm + Undo / Custom time… prefilled composer) · AM/PM is a toggle everywhere a time is typed: 12-hour composer widget + qualifier/picker manual-time switches; 39 jsdom + 15 real-browser checks, WO24 23+13 re-run |
| 30 | 2026-12-04 | `ebbb3ad` | 🧠 Prospect tiles + power phrases export/import with the campaign file (`mind` key, both import paths + Undo; legacy files keep local tiles) · 3 new hotkeys (Toggle Live panel / Scripts & Profiles / Mute-unmute) ship unset, remappable; 58 jsdom + 22 real-browser checks, WO24 23+13 re-run |
| 29 | 2026-12-02 | `d969bce` | ✓ Open booking calendar gated on a saved calendar link — unlinked (fresh/incognito, shipped defaults) opens nothing + "Link Campaign Calendar to Route" prompt · celebration moved to 📅 Book Calendar press; 22 jsdom + 11 real-browser checks, WO24 23+13 re-run (setups seed CAL.url) |
| 28 | 2026-12-02 | `e921b0e` + `1d5cb63` (main tip includes docs) | Prospect tiles drag-reorder + stage-like editable cards with prefilled power phrases · alternating Book Calendar celebration scenes + ~4s happy music · theme change = F2 · once-per-day theme picker before intro; 37+15 jsdom + 21+3 real-browser checks, WO24 23+13 re-run |
| 27 | 2026-12-02 | `5cd498e` | 🧠 Prospect Stage tiles user-authored: click-to-edit label + 7-color picker, ✕ remove (Undo) / ＋ add, defaults INTEREST·EMOTION·DESIRE·TRUST·URGENCY; browser-local, export unchanged; 27 jsdom + 16 real-browser checks, WO25/WO24 suites re-run 34+23+13 |
| 26 | 2026-12-02 | `5ceffd3` | 📜 Scripts & Profiles pill moved next to ✎ Edit script (first in the topbar button group; stays visible when the group collapses); 12 real-browser checks at two viewports, WO25/WO24 suites re-run 34+23+13 |
| 25 | 2026-12-02 | `d00f1a6` (main tip `a0a8820`) | ✎ Rename any profile in Scripts & Profiles (Enter/blur saves, Esc cancels, Undo) · uploads default to the file name (`.json` stripped) instead of the internal name; 34 jsdom + 17 real-browser checks pass, WO24 suites re-run 23+13 |
| 24 | 2026-12-01 | `4f308b5` (main tip `3cea281`) | Clean Copy all · 📅 Book Calendar with live-verified HighLevel prefill (14/14 fields) · Booking-handoffs metric + idempotent events · libSQL server API + Pastebin outbox · 🧭 Explore Scripts leaderboard; 23 unit/API + 13 real-browser checks pass |
| 22 | 2026-12-01 | `c48bbb1` | WO21 completion audit (62 jsdom + 25 real Chromium, all pass; Raw-editor round-trip gap closed) · docs restructured: compact manual + CHANGELOG.md + pitfalls/fast-start |
| 21 | 2026-12-01 | `df8792f` | Authorable gold cue pills (＋ cue buttons + typable `{{WORD}}`, `plain()`-stripped copies) · Quick Pivots long-press drag, pinned-first segment lock, `pivOrd` persisted/exported · emoji on minimized pin bars |
| 20 | 2026-12-01 | `304697f` | Shipped defaults carry no company details (blank `CO`) and no calendar details (`GHL_KNOWN` empty); saved local data untouched |
| 19 | 2026-11-30 | `dfbe44b` | Agent 1 revision 5 verbatim from upload (rewritten REASON/PAIN/SWAP, GIO category, 50 replies, rev-3 o6/d1, standard labels); WO18 focus set kept per user choice; Agency verified identical |
| 18 | 2026-11-30 | `0956ceb` | Focus Pin ▲ minimize + long-press drag engine (pins/desk pills/tiles/field grip) · left-side QUALIFIER FIELDS drawer · Agent 1 rev 4 + shipped focus set |
| 17 | 2026-11-30 | `8470834` | Desk/live head-text collapse · embedded PNG favicon · topbar ▶️/🫲 collapse · live pins in campaign JSON (`pins` key, survives F2) |
| 16 | 2026-11-30 | `86076ce` | Premium intro/Features popups (`popRip`) · `ripClick` keyframe-collision fix · stage-card edit ripple · Quick Pivots strip edit + 📌 Pin to Pivot |
| 15 | 2026-11-29 | `8cf5883` | iOS-style edit wobbles (reply pills use water ripple per user revision) · bigger shift/break cluster · CALLBACK LOG head-close |
| 14 | 2026-11-29 | `958c5ed` | Shift timer + break timer + ⌨️ Hotkeys popup (9 remappable mappings, five ship unset) · attention animations |
| 13 | 2026-11-29 | `d72ca52` | Agent 1 revision 3 from upload; Agency verified identical; R1/R2 migration baselines |
| 12 | 2026-11-29 | `ac687ab` | Shortened Prospect Stage labels · ✨ Features modal · category add/rename/delete with Undo |
| 11 | 2026-11-29 | `8410445` | Prospect Stage button icon-only while expanded |
| 10 | 2026-11-29 | `94c2884` | Prospect Stage tiles under the rail, red→yellow→green, contrast-safe |
| 9 | 2026-11-29 | `a31986b` | Mind-state strip (later PROSPECT STAGE) · pins survive New Call/F2 |
| 8b | 2026-11-29 | `87716e4` | Agent 1 rev 2 · second verified calendar + TZ auto-follow refinement · multi-pin Live stack |
| 8 | 2026-11-29 | `7a258c0` | Agent 1 replaces Gio Script (migration baselines) · link-only calendar + `GHL_KNOWN` mechanism · pin-while-transcription-off fix |
| 7/7a/7b | 2026-11-28 | PRs #3/#4/#5 | LeadConnector free-slots adapter + `tools/cal-resolver.mjs` · decluttered date/time row · placeholder chip fixes · resizable qualifiers · settings rail/hide controls |
| 6 | 2026-11-28 | (v9 merge) | Reviewed frontend merge: Calendar panel, date picker, TZ, refresh states; excluded `cal-proxy.py` and an injected external script |
| 5 | — | `461c3f7` | Transcription setup guide + fallback · typography · separate Agency deck |
| 4 / earlier | — | `d32735e` / `18ac987` | Desk UX update · desktop onboarding + campaign work files (inspect commits for detail) |

## 10. How to approach the next change (credit-efficient workflow)

1. Read this manual (§3 fast-start + §4 pitfalls + §5 testing cover most needs). Open CHANGELOG.md only for the specific feature's history. Check main's latest commit and any repository instructions.
2. Grep the code map (§3) for the functions you'll touch; read only those regions of `index.html`. Don't read the whole file.
3. The current work order defines scope and authorization. Implement only the requested items — not the pending backlog (§7). Preserve unrelated features, campaign separation, export/import shape, hotkeys and layout.
4. Inspect supplied files before executing helpers or replacing the app; compare patches/hashes; investigate unexpected external scripts (§4.11).
5. Test the changed surface + the standard regression suite (§3). Recreate harnesses from §5 recipes. State exactly what ran, mocked vs real, and what's unverified.
6. Record the result: add a full entry to CHANGELOG.md (template below) and a one-line row to §9; update §2/§4/§7 if behavior/pitfalls/limits changed. Never label local work as merged.
7. Commit/push/merge/deploy only as authorized by the current request. After an authorized push, verify the remote blob (`git ls-tree origin/main index.html`).

Entry template for CHANGELOG.md:

```text
### Work order N — <title> — <status date>
Status: proposed | implemented locally | merged (commit, base, app blob)
What changed: (only the requested items)
Checks actually performed: (mocked vs real, counts, harness notes)
Not run: (untouched areas)
Known limitations / follow-up:
```

Keep operational logs on the machine that runs the services. Record concise findings, never raw transcripts, tokens or personal data.