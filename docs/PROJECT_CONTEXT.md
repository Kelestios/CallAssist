# CallAssist — Project Context and Change Log

Orientation for users and AI agents working on [Kelestios/CallAssist](https://github.com/Kelestios/CallAssist).

**Updated:** 2026-11-30. **Current `main` application blob:** `5dbcc66dd37614743793bbd6d717cb277d3f9478` (work order 18, **merged** by fast-forward push of commit `0956ceb` with the user's approval after they downloaded and tested the patched build; previous main blob `42dd96b881ebbb1a2cf839ab1830b684e929b634` = work order 17 via `8470834`; before that `0e17f6dabb8f096338ef99fc999b4eec7f3ab910` = work order 16 via `86076ce`; before that `a63264c0fb9798f02b38936035c02433cf9c6cef` = work order 15 via `8cf5883`). Use the commit containing each entry for its merge history. **Work order 18 (Focus Pin minimize + long-press drag reorder, left-side QUALIFIER FIELDS drawer with field reorder, live panel rename, Agent 1 revision 4 from the uploaded work files) is merged on top of `6f03701` via commit `0956ceb` (blob `5dbcc66`, verified on remote `main`).** Work order 13 resolved work order 9's pending request 1 (uploaded Agent 1 JSON).

This is a snapshot, not a claim that the repository will remain unchanged. Check the current branch and source before starting a new work order.

## 1. What this project is

CallAssist is a desktop-oriented HTML call-assistance console. It helps an agent follow a campaign script, handle objections, collect qualifier details, maintain call context, and save campaign work.

It combines deterministic objection routing with optional live transcription and an optional off-script LLM Brain. Scripted replies do not require an LLM request. External services are needed for the optional transcription/Brain integrations; a locally saved HTML file is not a bundled AI server.

The app supports separate campaign profiles. Agency Script is the agency default; the shipped solar line is **Agent 1**, built verbatim from the user's uploaded campaign exports — currently **revision 4** (`Agent 1.json`, exported 2026-11-30T03:50, work order 18; reworded o6 "speak to my spouse" reply, d1 expanded to five lines, qualifier labels "Date Times"/"NOMBRE", plus the user's shipped focus set: pivPins o1/o6, pivHide q4/q5, default Focus Pins q1/q2/o1/o2/o6); revision 3 (`Agent 1.json`, exported 2026-11-29T01:27, work order 13) is an exact-match migration baseline as are revisions 1–2. The 2026-11-30 `Agency Script.json` upload was verified byte-identical to the shipped Agency line (content, fields, gates, rules), so work order 18 changes no Agency content. Their scripts and objection decks are distinct and should remain distinct unless a work order specifically changes them.

## 2. Repository layout and source of truth

```text
CallAssist/
├── index.html                 # Current application: markup, styles, and JavaScript
├── tools/
│   └── cal-resolver.mjs       # Optional local LeadConnector slug→Calendar-ID resolver (read-only)
└── docs/
    ├── PROJECT_CONTEXT.md     # Orientation, change log, and pending scope
    └── NEXT_CHANGE_PROMPT.md  # Reusable prompt for future work
```

Keep documentation consolidated into these two files. PROJECT_CONTEXT.md owns the implementation record, change log, calendar setup, pitfalls and pending work. NEXT_CHANGE_PROMPT.md is the reusable task template. Do not create parallel copies of these records.

The `docs/` directory organizes documentation; it does not automatically exclude it from Cloudflare deployment. If the deployment publishes the whole repository root, these documents may also be publicly served. The Cloudflare deployment settings have not been inspected or changed for this documentation update.

**The application file is `index.html`, not `main.html`.** If a request calls it main.html, verify the tree and normally apply the requested app changes to index.html. Do not introduce a duplicate application file or rename the entry point without a reason and explicit scope.

Use current Git source and commit history to resolve implementation questions. Delivery ZIPs, patch manifests, old console copies, and this document are supporting context; inspect them before relying on their claims.

## 3. Current implementation

- Desktop call desk, campaign scripts, objection decks, qualifiers, call controls, and onboarding.
- Campaign work-file JSON export/import and browser-local settings.
- Optional live transcription with separate Whisper STT and Brain connection settings.
- Separate STT URL/model/key fields and Brain URL/model/key fields already exist in the current app.
- Browser speech recognition is a different path from local Whisper transcription. Verify the selected audio source when testing.
- A live-transcription setup guide opens separately and has an in-app fallback when a popup cannot open.
- The call timer and verdict header pills are gated by the live-transcription setting.
- Bodoni Moda is used for the wordmark, byline and campaign pill, with fallback fonts.
- Qualifiers include Calendar settings, a date picker and available-time dropdown when connected to a compatible source. Link-only and error states retain manual entry. The date/time row is decluttered (calendar button + chosen result only); manual/timezone detail lives in titles, the status chip and the picker.
- Calendar configuration saves with campaign JSON. F2 clears the previous appointment and refreshes availability; boot, save/check and imports also refresh. No calendar booking is performed.
- A read-only LeadConnector/GoHighLevel adapter reads live open times via the provider's CORS-open `free-slots` API once a Calendar ID is known; an optional local `tools/cal-resolver.mjs` resolves a booking slug to that ID. The generic JSON endpoint is still supported and wins when both are set. Work orders 8/8b (merged) add a verified slug→ID map (`GHL_KNOWN`: the user's `northvelvetpath` and the public `communityfc`) so those links connect live from the link alone, auto-fill on save/boot/profile-switch, a re-resolve guard when the booking slug changes, and Appointment-TZ auto-follow of the connected calendar's verified zone unless the agent chose a zone explicitly.
- Qualifiers panel width is drag-resizable (`#qualDivider`, persisted browser-local). Collapsed Settings is an amber vertical rail; the expanded Settings hide button pulses. Script placeholder chips are compact inline-blocks.
- The support button has gold styling and a hover effect.
- Agency Script has its own 24-entry objection deck across eight categories (work order 13 verified the uploaded `Default Agency Script.json` export byte-identical to the shipped line — no content change). The shipped solar line is **Agent 1** (work orders 8/8b/13): 9 stages and a 48-entry deck verbatim from the uploaded `Agent 1.json` (**revision 3**, 2026-11-29: rewritten HOOK opening with a "NEW BLOCK" and no branches, reworded SWAP lines, a second reply line on q1 "Not interested", empty `ph` placeholder metadata on five qualifier fields). It sits under Agency Script, is marked built-in, and is deletable like the old shipped line (shipGone). Untouched saved Gio copies migrate to Agent 1; edited or renamed Gio copies are preserved as custom profiles; an untouched saved Agent 1 matching revision 1 **or 2** refreshes to revision 3, while an edited or renamed one is never overwritten (`AGENT1_R1_*`/`AGENT1_R2_*` exact-match baselines).
- **Multi-pin Live** (work order 8b, merged): several objections can be pinned to the Live panel at once, with or without transcription. The stack shows a count header with **Clear all**, each card has a top **✕** to remove just that pin plus Handled/Open actions, duplicates are rejected, and pins clear on profile switch. Pinning the auto-fired live cue adds it to the same stack. **Work order 9 (merged): pins now survive New Call/F2** — see the change log entry.
- **Prospect Stage tiles** (work orders 9–12, merged): a 🧠 PROSPECT STAGE button **under the stage rail** (01 HOOK … 09 BANK, inside the script scroll) expands a one-row tiled strip of the eight prospect states — Guarded → Willing to Talk → Feeling Understood → Seeing PRBLM Clearly → Wanting a Better Way → Seeing Possible Fit → Feeling Reassured → RDY 4 Next Step (full wording in hover titles) — over the same animated conveyor line as the stage rail. Hidden by default, 8px tile type, horizontal clip-path reveal; while expanded the button is icon-only. The field and tiles are **color coded red → yellow → green** (hue 0→120) with self-contained light backgrounds + dark text (contrast ≥ 4.5:1 in every theme, dark included); long labels ellipsize with full text in the title.
- **✨ Features overview** (work order 12, merged): footer button between Quick intro and Support opens a seven-card modal covering Calendar, Company, Qualifiers, Script editor, Objections, Callback timer and AI Live Transcription. Closes via ✕ / Got it / backdrop / Escape. **Work order 16 (merged):** Quick intro and Features share one rule set — larger card (90vh, wider columns, wrapping-safe list type), centered bolder pill titles, hover emboss, and a continuous water-ripple border pulse (`popRip`) while open (violet intro / teal features); the click-ripple keyframes were renamed `ripClick` to end a duplicate-name collision with the deck's `rip`.
- **⚡ Quick Pivots strip** (work order 16, merged): the strip under the script card has its own ✎ Edit / ✓ Done button; in edit mode the chips water-ripple and each shows a ✕ that removes it from the strip only (desk reply untouched, Undo on hides). The objection desk's opened reply gained **📌 Pin to Pivot** (between Pin to Live and Log concern), which moves the reply to the front of the strip with a 📌 badge. Curation (`P.pivPins`/`P.pivHide`) is per-profile, persists locally, survives New Call, and exports/imports with the campaign JSON (unknown ids sanitized on import). While ✎ Edit script is active, the entire `#stageCard` breathes with the same `rip` water ripple (amber tint) on every stage.
- **Category management** (work order 12, merged): in the objections desk's ✎ Edit mode, add a category from the pad, rename its emoji/name/sub in place, or delete it (with its replies) with Undo restore.
- **Shift & break timers + ⌨️ Hotkeys** (work orders 14/15, merged/local): centered footer cluster **⏲️ Break · ■ stop · ⌛ Shift timer · ▶⏸** (12.5px bold, work order 15) with per-day unpaused hours, date-range totals, and campaign-file persistence; break presets 10/15/30/60/custom ring via the alarm voice; a ⌨️ Hotkeys popup replaces the footer key spans with nine click-to-remap mappings (only F2 / ← → / Ctrl+` mapped by default; edit, objections, callbacks, qualifiers, back-to-script ship unset; Ctrl/Alt/Shift combos allowed). Edit mode wobbles categories, reply pills, the ＋ Category button, the script Done buttons and the expanded 📜 pill (iOS-style, work order 15); the opened reply wobbles harder; the CALLBACK LOG top bar click-closes.

An earlier November 19 console had one shared transcription/Brain URL field. **That diagnosis does not describe the current repository.** Do not reintroduce or re-fix the old structure without checking the current code.

- **⇄ Desk head collapse, topbar collapse, favicon, work-file pins** (work order 17, merged): clicking the OBJECTION DESK title or its "X replies" badge collapses the objection desk, and clicking the live panel title collapses the live desk (same result as ▸ Collapse; no added chrome). The live panel head now reads **🎙 Live Transcription & Focus Pins** (work order 18 rename). The browser tab shows the user's uploaded phone icon (embedded PNG data-URI favicon). The topbar's nine buttons collapse to the right via a ▶️/🫲 toggle after 🔔 (expanded by default on every load, not persisted). Live pin ids export/import with the campaign JSON (`pins` key, sanitized against the file's deck) and — like the WO16 pivot curation — survive New Call/F2.
- **📌 Focus Pin curation + long-press drag reorder** (work order 18, merged): every pinned card in the live stack has a **▲** (same size as the ✕) that minimizes it to a headline-only bar; clicking that bar expands it. A **~420 ms long-press** then drag reorders the pin stack (wobble + lift while held; release commits the order). The same long-press drag reorders the Objections desk's **reply pills within a category** and its **category pad tiles** — only while ✎ Edit is on — and a **⋮⋮ handle** drag (immediate, no long-press) reorders the qualifier fields. Category keys and field order persist with the profile; pin order is session/JSON state like the pins themselves. One small Pointer-Events engine serves all four lists; a pre-long-press move (>8px) cancels so clicks and scrolling are untouched, and a suppressed click follows every completed drag.
- **🗂 Left-side QUALIFIER FIELDS drawer** (work order 18, merged): the field-customization drawer slides in from the **left** edge (`#fieldDrawer` overrides the right-anchored `.drawer` rule, with an explicit `.open` override) and sits there until dismissed; every other drawer keeps the right side.

## 4. Verified change log

### Work order 18 — Focus Pin minimize, long-press drag reorder, left-side field drawer + field reorder, Agent 1 revision 4 — merged 2026-11-30

Status: **merged to `main`** 2026-11-30 by fast-forward push with the user's approval ("ok push and or merge it to github main index.html") after the user downloaded and personally tested the patched build — commit [`0956ceb`](https://github.com/Kelestios/CallAssist/commit/0956ceb), base `6f03701`. Application blob `5dbcc66dd37614743793bbd6d717cb277d3f9478` (verified on remote `main`). `index.html` only for the app (160 insertions / 17 deletions); this docs update rides in the merge commit and its follow-up.

What changed (only the requested items; previous merged work preserved):

1. **Live panel rename (item 1 context).** The live desk head now reads **"🎙 Live Transcription & Focus Pins"** (was the WO17 "🎙 LIVE TRANSCRIPTION and Focus Pins"). The head-click collapse, rail, Settings section header and popup card names are otherwise untouched.
2. **Focus Pin minimize (item 1).** Every pinned card gains a **▲** button the same size as the ✕ (`pin-x`+`pin-min` classes); pressing it collapses the card to a **headline-only bar** showing just the objection title (measured 34px vs 294px expanded). Clicking **anywhere on that bar** (`data-expandpin`, role=button, keyboard-focusable) restores the full card. Minimized state lives on the pin (`p.min`) — session state, not exported in the .json (ids only, unchanged).
3. **Long-press drag reorder (item 1b).** One small Pointer-Events engine (`dragArm/dragMove/dragEnd` + commit functions) with the modern long-press pattern: hold ~420 ms to pick an item up — it wobbles (`wob`, the WO15 iOS jiggle) and lifts (shadow + category-tinted ring, `--tc`) — then drag; the list reorders live under the pointer by nearest-center; release commits to the model with a toast. A pointer move >8px **before** the long-press cancels (scrolls/clicks keep working); `pointercancel` restores the pre-drag order; a capture-phase click suppressor (350 ms) stops the drop from re-triggering the item's click action. Wired to:
   - the **Focus Pins stack** (always): commits the new `S.pins` order;
   - the **Objections desk reply pills** (`.orow`, only while ✎ Edit is on): reorders `OBJ` within the category's slot positions and persists;
   - the **category pad tiles** (`.padtile`, only while ✎ Edit is on): reorders the `CATS` key order (colors follow their keys — no recolor) and persists;
   - search results never arm drags. `body.reordering` blocks text selection; the global reduced-motion rule plus an explicit override disables the drag wobble.
4. **QUALIFIER FIELDS drawer from the left (item 2).** `#fieldDrawer` overrides the right-anchored `.drawer` rule (left:0, right border, mirrored shadow, `translateX(-105%)`) with an explicit **`#fieldDrawer.open`** override — without it the ID-level closed transform out-specced `.drawer.open` and the drawer stayed off-screen (caught by the real-browser test). It opens on the normal **🗂 Qualifiers ▸ Fields** click and sits on the left until dismissed; all other drawers keep the right side.
5. **Field reorder (item 2a).** Each field row gets a **⋮⋮ grip** (`role=button`, `touch-action:none`) that starts the same drag **immediately** (no long-press — handles are unambiguous and rows are full of inputs). Commit reorders `FIELDS` in place, persists, and the qualifier checklist follows the new order live.
6. **Quick intro + Features copy (item 1c).** The intro's 🎛 Controls column explains the minimize bar and long-press drag; the ✎ Edit anything column explains desk pill/tile reordering and the field grip. Features' ⚡ Objections card mentions edit-mode drag reorder saved with the campaign file; the 🗂 Qualifiers card mentions the left drawer + ⋮⋮ reorder; the 🎙 AI Live Transcription card states the purpose plainly — Focus Pins exist for **repetition on the objections the agent fumbles most**: pin them, minimize to headline bars, drag the hardest to the top, drill until reflex. The deck's edit-mode pad hint also mentions long-press drag.
7. **Agency Script + Agent 1 replacement (item 3).** Both uploaded work files were diffed field-by-field against the shipped lines:
   - `Agency Script.json` (exported 2026-11-30T03:54): script, objections, categories (minus runtime color props), fields, gates and rules are **byte-identical** to the shipped Agency line — no content change was needed or made; its company/settings/calendar blocks follow the established global model (applied only via Load campaign). Profile order is already Agency Script first, Agent 1 second — unchanged, matching the upload order.
   - `Agent 1.json` (exported 2026-11-30T03:50) is embedded verbatim as **revision 4**. Diff vs revision 3: objection **o6** "I need to speak to my spouse" lines 1/3/4 reworded ("…gonna have either 2 conversations", "…our xyz goal", "…side by side within 10-20 minutes tomorrow…"), **d1** "Can you just send me information?" rewritten and expanded from 2 to 5 lines (includes the explicit A–I–R framework text), and two qualifier labels renamed (**datetime → "Date Times"**, **name → "NOMBRE"**). Script, categories, gates and rules are unchanged. Because the field labels diverge, Agent 1 now carries its own **`AGENT1_FIELDS`** (SOLAR_FIELDS clone + the two labels) — the shared-constant caveat from WO13 is resolved for Agent 1; the Agency line keeps SOLAR_FIELDS.
   - The upload's curation is shipped as the built-in defaults: **`pivPins:['o1','o6']`, `pivHide:['q4','q5']`** on the profile, and **`defPins:['q1','q2','o1','o2','o6']`** seeded into the live pin stack at boot (when Agent 1 is active) and when the profile is activated — only for `kind:'builtin'` (duplicates/custom copies never re-seed). New Call/F2 does **not** re-seed: the agent's pin edits (removals, reorder, minimize) survive within the session exactly as before.
   - Migration: revision 3 becomes an exact-match baseline (**`AGENT1_R3_OBJ`**; its script is identical to rev 4's, so the check reuses `AGENT1_SCRIPT`). An untouched saved Agent 1 matching R1, R2 **or R3** refreshes in place to revision 4 (content, fields, and the shipped focus set); an edited or renamed copy is never touched. Deletion/`shipGone`/Undo semantics unchanged.

Checks actually performed (distinguish real vs mocked):
- **93 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo18/test-jsdom.js`, mocked fetch, deterministic rect mock so the drag engine's geometry math is exercised): rename + head-collapse WO17 regressions; Agency boots pin-free with its deck byte-identical to the upload; activate('builtin') → rev-4 deck/script/fields byte-identical to the upload, pivot strip leads with pinned o1/o6 and hides q4/q5, checklist shows NOMBRE/Date Times; switch-away clears and switch-back re-seeds the five defaults; pin removals survive New Call button **and** an F2 keydown (no re-seed); ▲ minimizes to a headline bar (no body/h4) and the bar click expands; commit/cancel/pointercancel drag paths; reply-row drag reorders OBJ within the category and persists to localStorage; pad-tile drag reorders CATS keys; **rows do not arm outside edit mode**; grip drag reorders FIELDS immediately, persists, and the checklist follows; WO17 import round-trip (file pins win on custom profiles — no defPins interference), topbar toggle and callback head-close regressions; **two extra boot instances** for migration: seeded untouched R3 refreshes to rev 4 (deck, fields, pivPins, boot-seeded pins) and an **edited R3 is preserved** (no focus set applied).
- **41 REAL Chromium checks, all passing** (patchright headless driving the full Chromium binary over `http://127.0.0.1:8090`, **no mocks**): profile order verified through the real 📜 UI; **real mouse long-press drags** — a Focus Pin dragged to the bottom of the stack (wobble class observed mid-drag, new order committed to the model), a reply row dragged in real Edit mode (q1↔q2 swap **survives a real page reload**), pad tiles dragged on the real 2-column grid, and a field row dragged by its grip; the reorder survives **real F2**; ▲ minimize measured 34px vs 294px expanded and the bar click expands; real clicks through the profile drop load Agent 1 with the five shipped pins rendered, pivot curation applied and the new labels on the checklist; the QUALIFIER FIELDS drawer measured flush-left (x=0) after the specificity fix; **real SAVE WORK intercepted as a genuine Chromium download** — the file carries the rev-4 deck (d1 five lines), NOMBRE/Date Times labels, pivPins/pivHide and the 5 pin ids; **real-browser migration** on a seeded context: untouched R3 refreshes to rev 4 and re-seeds the pins (WO13's seed-then-new-page harness pattern); **zero console/page errors**. Screenshots: `focuspins-default.png`, `focuspins-minimized.png`, `focuspins-reordered.png`, `desk-row-drag.png`, `fields-drawer-left.png`. Harness note: clicks use in-page evaluate (this patchright build's actionability checks are unreliable — known WO8 caveat); drags, keys, downloads, file seeds and reloads use the real browser APIs. The first-visit Quick intro overlay swallows real mouse input, so the harness dismisses it (it also explains why evaluate-clicks passed while drags failed pre-fix).
- `vm.Script` syntax check of the final app script; `git diff --check` clean.
- **Not run:** microphone/STT/Brain (untouched), calendar-provider network (untouched), Cloudflare/hosted-CORS (untouched), touch-input dragging (Pointer Events should work, but only mouse was exercised), screen-reader/keyboard-only operation of the drag lists (grip and expand bar are focusable role=buttons, but reordering itself is pointer-only).

Known limitations / follow-up:
- Reordering is pointer-driven only; there is no keyboard alternative for the drag itself yet (minimize/expand and the grip are focusable). Drag inside a scrolled container does not auto-scroll near edges — scroll first, then drag, for long lists.
- Pin minimize state (`p.min`) and pin order are session state: they survive F2 and export as plain ids in the .json (order preserved in the file), but a page reload restores the shipped/default expanded state. Pivot-curation and field-order changes persist locally like all profile edits.
- Category tile reorder keeps each category's color bound to its key (no palette reshuffle); pad positions follow key order.
- `defPins` re-seed on every activation of the shipped Agent 1: an agent who clears pins and later switches profiles away and back gets the shipped five again (by design — profile switch has always cleared pins; defaults define the load state). F2 respects pin edits. Duplicates of Agent 1 (kind `custom`) never re-seed, and the saved work file never carries `defPins`.
- Import/export of a file from a build **without** WO17/18 keys is unchanged and clean; files saved by this build open in older versions minus the pins/curation keys (established forward-compat behavior).
- The tile-drag landing slot in a wrapped grid follows the nearest-center heuristic (a drag aimed at a row boundary can settle one slot further, as the real-grid check documents); commit semantics are exact and covered deterministically in jsdom.

### Work order 17 — head-text desk collapse, favicon, topbar collapse, live pins in the work file, Focus Pins rename — merged 2026-11-30

Status: **merged to `main`** 2026-11-30 by fast-forward push with the user's approval ("you can push and or merge to main") after the user downloaded and personally tested the patched build — commit [`8470834`](https://github.com/Kelestios/CallAssist/commit/8470834), base `a5e5078`. Application blob `42dd96b881ebbb1a2cf839ab1830b684e929b634` (verified on remote `main`). Application changes are in `index.html` only (42 insertions / 8 deletions before the base64 favicon data); this docs update rides in the merge commit and its follow-up.

What changed (only the requested items; previous merged work preserved):

1. **Objection Desk head collapse (items 1/1a).** Clicking the head title **"⚡ OBJECTION DESK"** (`#objHeadHit`) or the **"X replies"** badge (`#objTotal3`) collapses the desk (`setActive(null)` — identical to ▸ Collapse / ✕), mirroring the WO15 CALLBACK LOG head-close. No button or extra graphic was added; the only affordances are `cursor:pointer`, a dim-on-hover, and a title tooltip. The other controls in the same row (✎ Edit, ▣ 50/50, ◨ Focus, ▸ Collapse, ✕) are unaffected. The three collapse targets were added to `HIT`/`CANCELSEL` so they get the standard cancel sound/ripple.
2. **Live head collapse (item 1b).** Clicking the live desk's title text collapses the live desk the same way. The status pill and the head buttons are not triggers.
3. **Favicon (item 2).** The user's uploaded phone icon (`Viber_phone_call_telephone_6628.png`, 128×128 RGBA) was re-saved optimized + 256-color quantized (verified visually lossless: mean channel diff 2.8/255, max 30, imperceptible at favicon size) and embedded as a `data:image/png;base64` **`<link rel="icon">`** in `<head>` (~14.3 KB, keeps the app a single self-contained file). The uploaded `.ico` was **not** embedded — every current browser (Chromium/Firefox/Safari/Edge) accepts the PNG icon, and embedding both would add ~90 KB for no benefit. The tab title is unchanged.
4. **Topbar collapse toggle (item 3).** A `#btnTbToggle` button sits at the rightmost end of `.tb-btns`, after 🔔. The bar **starts expanded on every load** (state intentionally not persisted, per the request). **▶️** collapses: `body.tb-collapsed` hides all nine group buttons (`:not(#btnTbToggle)`), leaving just the toggle at the right. **🫲** expands: buttons return with a short `tbIn` slide-in from the right (0.26s, disabled by the global reduced-motion rule). `aria-expanded`, the button title and its `on` styling track the state; `measure()` re-runs so `--headH` stays correct. The toggle joined `TOGSEL` for the usual on/off pointer sound. Brand, clock, profile pill, timer and verdict pills are not part of the collapsible group.
5. **Pins + pivots in the campaign JSON (items 4/4a).**
   - Live pin stack: `fullProfile()` now exports a flat **`pins: [objection ids]`**; `sanitizeProfile()` runs it through the same `idList()` filter as `pivPins` (only string ids that exist in the file's deck survive); new **`PINS_FROM()`** restores `S.pins` after `activate()` in **both import paths** (Load campaign `importCampaign` and the boot loader `profCommit`). Old files without the key import cleanly with no pins.
   - Pivot curation: `pivPins`/`pivHide` already traveled with the JSON since WO16 — re-verified here by round-trip tests, no change needed.
   - **New Call / F2:** live pins already survived `newCall()` since WO9, and pivot curation is profile data untouched by it — both re-verified (button click and a real F2 keypress); no changes were needed beyond the tests.
6. **Live panel rename (item 5).** The live desk head now reads **"🎙 LIVE TRANSCRIPTION and Focus Pins"**. Deliberately unchanged: the collapsed vertical rail label (`LIVE TRANSCRIPTION`), the Settings section header (`🎙 LIVE TRANSCRIPTION · OPTIONAL`), the topbar Live button, and the Features/intro popup card names.

Checks actually performed (distinguish real vs mocked):
- **74 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo17/test-jsdom.js`, mocked fetch, seeded boot): favicon link type + real PNG signature + 128×128 IHDR decoded from the markup; all markup/CSS assertions for the five change areas; live-DOM behavior — head/badge click collapses (and head buttons don't), rail reopens, ▸ Collapse regression, CALLBACK LOG head-close regression, toggle states/titles/aria + expand-anim class added and removed after ~420ms; pins: real desk-handler pin flow → ids in `fullProfile().pins`, Pin to Pivot → `pivPins`, sanitizer drops bogus ids and keeps known ones, legacy files without the keys sanitize + import cleanly, Load-campaign round-trip restores pins and puts the pinned pivot chip first, **F2 keydown keeps pins and pivots**, unpin/Clear-all work on restored pins, profile switch still clears live pins.
- **30 REAL Chromium checks, all passing** (patchright headless driving the full Chromium binary, served over `http://127.0.0.1:8090`, **no mocks**): the browser really decodes the embedded favicon data URI as a 128×128 image; real clicks on the title/badge collapse the obj desk and the collapsed rail measures visible; ▣ 50/50 in the same row does not collapse; `cursor:pointer` computed; live head text verified in the real DOM and title-click collapses; **measured** 9→0→9 visible topbar buttons across real ▶️/🫲 presses with `tbIn` computed during the expand; two replies pinned through the real pad→row→Pin-to-Live path, plus a real Pin to Pivot; **pins (2 cards) and the pinned pivot chip survive a real F2 keypress**; **real SAVE WORK intercepted as a genuine Chromium download** — the saved file carries `pins:["ae1","ag18"]` and `pivPins:["ag18"]`; after a **real page reload** the pivot pin persists via localStorage while live pins clear (established session-state design — the JSON is their carrier); a **real file-input import** (Load campaign) restores both pins; **zero console/page errors**. Screenshots: `topbar-expanded.png`, `topbar-collapsed.png`, `live-pins.png`. Harness note: this patchright build's locator actionability checks were again unreliable (known WO8 caveat), so element clicks were dispatched via in-page `evaluate` on real nodes — downloads, `setInputFiles`, `keyboard.press('F2')` and reload used the real browser APIs.
- `vm.Script` syntax check of the final app script; `git diff --check` clean; indentation verified byte-identical in style to the surrounding code.
- **Not run:** microphone/STT and Brain (untouched), calendar-provider network (untouched), Cloudflare/hosted-CORS (untouched). The favicon was verified by decoding the data URI in-browser; a headless browser cannot screenshot its own tab chrome, so the actual tab-strip rendering of the icon was not visually captured. No formal accessibility audit (aria-expanded is maintained on the toggle).

Known limitations / follow-up:
- Live pins survive F2 and travel with the .json, but a plain page reload still clears them (session state by design, unchanged from WO9). Pin changes do not mark the work file "dirty" — SAVE WORK always snapshots the current pins regardless.
- Undo on Load-campaign import returns to the previous profile with its (empty) live pins — profile switches clear pins, which is the pre-existing behavior.
- The topbar collapsed state resets to expanded on every load, exactly as requested; if persistence is ever wanted, it belongs beside the other `gceleste.v24.*` layout keys.
- Head-collapse triggers are the title/badge only; dragging or the search row are not triggers. The 🫲 glyph (Unicode 14) renders on any current Chromium/Firefox/Safari with a color-emoji font.
- The favicon data URI adds ~14.3 KB to the single-file app.

### Work order 16 — premium popups, script-box edit ripple, Quick Pivots curation + Pin to Pivot — merged 2026-11-30

Status: **merged to `main`** 2026-11-30 by fast-forward push with the user's approval ("push it to main") — commit [`86076ce`](https://github.com/Kelestios/CallAssist/commit/86076ce0f9c4b672313f9c34dbf7a678b22d1dce), base `b5a37c7`. Application blob `0e17f6dabb8f096338ef99fc999b4eec7f3ab910` (verified on remote `main`). The user previewed the patched app and approved before the push.

What changed (only the requested items; previous merged work preserved):

1. **Quick intro + ✨ Features popups (items 1/2/3 — both share one rule set, so they behave identically).** The card is enlarged (`min(1240px,96vw)`, `max-height:90vh`, still scrollable via the card's own `overflow:auto`), grid columns widen from 206px to 290px minimum with `align-items:start`, list type grows to 11.5px/1.62 and gains `overflow-wrap:break-word;hyphens:auto` so long items wrap cleanly instead of cutting awkwardly (item 1a/1b). Pill titles (`.inCol h4`) are **centered** and bolder (11.5px, weight 800); the window headers are emboldened too (17px/800). **Hover emboss** (item 1c/2b): each pill lifts 2px and catches an inset top-highlight/bottom-shade. **Whole-window water ripple** (item 1d/2a): a new `popRip` keyframe breathes two soft concentric `box-shadow` rings around the card continuously while the popup is open — the same water-ripple family as the deck's `rip` pulse, no rotation/scale — tinted violet for Quick intro and teal for Features; the existing `inUp` entrance runs first. The global reduced-motion rule disables it.
2. **Duplicate `rip` keyframe collision fixed.** The file carried two `@keyframes rip` (the click-ripple size animation and WO15's border pulse); the later one silently replaced the earlier, degrading the click ripple. The click ripple's keyframes are renamed `ripClick`; the border pulse keeps `rip`. Verified the click ripple animates again in real Chromium.
3. **Script box ripples while editing (item 4).** With ✎ Edit script active (`body.editing`), the entire `#stageCard` — the big script box under 🧠 PROSPECT STAGE, on every stage — breathes with the same `rip` water-ripple border pulse as the deck's reply pills, tinted with the edit amber (`--tc:var(--honey)`, 2s loop). Stage navigation mid-edit keeps the ripple (the `stIn` entrance and the ripple are combined on `.in`). Ripple stops when editing ends; reduced-motion disables it.
4. **⚡ QUICK PIVOTS strip is editable (item 5a).** The strip header gains a **✎ Edit / ✓ Done** button (`#btnPivEdit`, `U.editPiv`). In edit mode the strip gets `.pivedit`: every chip pulses with the same water ripple as the deck's reply pills (`rip`, category-tinted via inline `--tc`, staggered 1.6–2.1s like the deck) and shows a round **✕** (`data-pivx`) that **removes the chip from the strip only** — the underlying desk reply is untouched (no navigation, no deck change). Pinned chips unpin; category chips go on `P.pivHide` with an **Undo** toast. The ✕ handler runs before `data-openobj`, so removing never opens the reply. The edit button wobbles while on, matching the other edit buttons.
5. **📌 Pin to Pivot (item 5b).** The opened reply's action row now reads **📋 Copy reply · 📌 Pin to Live · 📌 Pin to Pivot · ＋ Log concern · ◀ More in …**. Pin to Pivot adds the reply to the front of the Quick Pivots strip with a 📌 marker and `pinned` styling; the button toggles to **Unpin from Pivots**. Curation lists `P.pivPins` / `P.pivHide` live on the profile (persisted with `saveProfiles()`, survive reload and New Call, are per-profile, and reset strip-edit on profile switch). They **export/import with the campaign file**: `fullProfile()` adds flat `pivPins`/`pivHide`; `sanitizeProfile()` keeps only string ids that exist in the file's deck; both import paths (Load campaign + boot loader) carry them; files without the keys import cleanly.
6. **Docs in-app:** the Quick intro "✎ Edit anything" pill and the Features "⚡ Objections" card mention the new strip edit / Pin to Pivot.

Checks actually performed (distinguish real vs mocked):
- **49 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo16/test-jsdom.js`, mocked fetch): popup CSS (size, popRip, per-popup tints, centered/800 titles, hover emboss, wrapping), ripClick rename + single remaining `@keyframes rip`, stage-card ripple rules, pivot CSS; live DOM on Agent 1: strip renders the 10 quick replies, edit toggle (class/label/aria/✕ on every chip), ✕ hides chip only (OBJ intact, persisted to localStorage profiles, Undo restores), Pin to Pivot → front + 📌 + label flip, unpin, Pin to Live regression, chip-open regression, profile-switch resets strip edit + per-profile lists, export→import round-trip incl. bogus-id sanitization, New Call keeps curation, popup open/close regressions, `body.editing` hook.
- **39 REAL Chromium checks, all passing** (Playwright/patchright headless over `http://127.0.0.1:8090`, no mocks): intro card measured 1240px, computed `inUp,popRip infinite`, box-shadow sampled over 8 frames actually breathes, h4 computed centered/800, li 11.5px, real hover raises + inset-shadow embosses, Escape/✕ close regressions; Features identical with a distinct teal tint; click ripple computes `ripClick`; stage card idle-clean → edit-on computed `rip` with amber `--tc`, shadow breathes over frames, **ripple follows across stages via a real → keypress**, Done stops it; pivots: real ✎ Edit toggles pivedit/Done, chips compute `rip` + tint, real ✕ click removes without opening, Undo restores, chip click still opens the reply, real Pin to Pivot clicks pin (front/📌/label) → **survives a real page reload** → unpin; button order verified in the real DOM; reduced-motion (emulated) sets popup/stage/chip animations to `none`; **zero console/page errors**. Screenshots: `intro-open.png`, `features-open.png`, `script-edit-ripple.png`, `pivots-edit.png`.
- `vm.Script` syntax check of the app script; `git diff --check` clean.
- **Not run:** microphone, calendar-provider network, Cloudflare/hosted-CORS (untouched). Ripple/emboss feel verified via computed styles + screenshots, not a formal motion/accessibility audit.

Known limitations / follow-up:
- The ripple rings are `box-shadow`; at very narrow panes the stage-card ring (~8px) can clip against the `#scriptScroll` edge, same caveat as WO15's deck pills. The popup rings fit inside the overlay's 18px padding.
- `popRip` replaces the card's static `--shadow2` box-shadow while running; the keyframes re-apply `var(--shadow2)` in every frame, but any future change to `.inCard`'s shadow must be mirrored in `popRip`.
- Pivot curation (`pivPins`/`pivHide`) references objection **ids**; deleting a reply in the desk leaves a stale id that renders nothing and is dropped on the next export. Pins to Pivot persist across New Call by design (they profile the desk, not the call).
- Quick Pivots strip edit is separate from ✎ Edit script and ✎ Edit (objections) — three independent edit toggles, as the areas are independent.
- Old campaign files without `pivPins`/`pivHide` import with empty lists (no warnings); files from this build opened in an older app version simply ignore the two keys.

### Work order 15 — iOS-style edit wobbles, bigger shift/break cluster, drawer head-close — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's approval — commit [`8cf5883`](https://github.com/Kelestios/CallAssist/commit/8cf58838f9086220aa07642dccbc72cc7435917a), base `7b0fd4d`. Application blob `a63264c0fb9798f02b38936035c02433cf9c6cef` (verified on remote `main`). Includes the user's pre-merge revision: input-ready reply pills and the opened reply use a gentle water-ripple border pulse (`rip`) instead of the rotation wobble.

What changed (only the requested items; previous merged work preserved):

1. **Objections desk edit flow.** Pressing ✎ Edit while on the **All-categories pad no longer jumps into the first category** — it stays on the pad, the category tiles **wobble** (iOS-style `wob` rotation jiggle, staggered durations/delays), the **＋ Category** button wobbles too, and the hint prompts "pick a category". Clicking a wobbling tile opens that category exactly as before. **User revision (pre-merge):** the **reply pills** and the **opened reply** — the items ready for input — no longer rotate; they pulse with a gentle **water-ripple border animation** (`rip`: two soft concentric `box-shadow` rings breathing outward in the category colour `--tc`, no rotation/scale) so editing isn't disorienting. Reply pills ripple at 1.6–2.1s (staggered), the opened reply at 2s; the `wobBig` keyframe was removed (no longer used). Category tiles, ＋ Category, the script Done buttons and the 📜 pill keep the rotation `wob`. Edit off removes all animation. Category add/rename/delete and reply editing unchanged.
2. **Break timer moved + cluster enlarged.** ⏲️ Break Timer now sits **inside the centered cluster, immediately left of ■ stop** (order: ⏲️ ■ ⌛ ▶). All four cluster buttons are **12.5px bold** (was 9px), padding 3px 10px — measured 23.3px tall inside the 33.3px footer bar, so they maximize size without exceeding it. Break popover/ring behavior unchanged.
3. **Script Done buttons wobble.** While script edit is active, the transforming **✎ Edit script / ✓ Done editing** header button and the strip's **✓ Done** both run the `wob` shake (both buttons kept, as requested). The objection desk's ✓ Done editing keeps its WO14 pulse.
4. **⏰ CALLBACK LOG head-close.** Clicking the drawer's **top bar** closes it (✕ still works); the head shows a pointer cursor and a "Click the bar to close" title. Other drawers unchanged.
5. **📜 pill animation swapped** from the WO14 brightness/scale pulse to the same iOS-style `wob` rotation jiggle while expanded; rotation-only so it stays inside the topbar (clipped). `pfAttn` keyframes removed. All new animations are disabled by the global reduced-motion rule.

Checks actually performed (distinguish real vs mocked):
- **29 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo15/test-jsdom.js`, mocked fetch): edit-stays-on-pad, tile/＋Category/pill wobble classes, hint text, stronger selected-reply rule, edit-off cleanup, category add/delete regression; cluster order + 12.5px bold CSS; script Done-button wobble rules + label transform; drawer head-click and ✕ close; pill wob rule (pfAttn gone); reduced-motion; shift/break/hotkeys/pins-F2/tiles/Agent 1 regressions.
- **8 REAL Chromium checks, all passing** (Playwright over `http://127.0.0.1:8090`, no mocks): cluster order/size/weight and **measured fit inside the footer bar**; computed `wob` on pad tiles and ＋Category, `wob` on reply pills, `wobBig` on the opened reply; `wob` on btnEdit + edDone while editing; drawer closes via real head click and ✕; pill `wob` sampled over 8 frames stays inside the topbar; shift/break/hotkeys/pins/Agent 1 regressions; zero console errors. Screenshots captured.
- `vm.Script` syntax check; `git diff --check` clean.
- **User ripple revision verified separately:** 18 jsdom checks pass (ripple CSS on pills/opened reply, `wobBig` gone, tiles/Done/📜 still `wob`, edit-stays-on-pad, wob/selwob classes, edit-off cleanup, head-close, reduced-motion). Real Chromium confirms computed `rip` on reply pills (1.6–2.1s, `transform:none`, category-tinted `box-shadow`) and opened reply (`rip` 2s, no rotation); tiles/Done/📜 still `wob`; reduced-motion sets the pill animation to `none`. Screenshot captured.
- **Not run:** microphone, calendar-provider network, Cloudflare/hosted-CORS (untouched). Wobble feel verified via computed animation + screenshots, not a formal motion/accessibility audit.

Known limitations / follow-up:
- Category-tile / Done / 📜 wobble is rotation-only (±1.6°); at very small deck widths the rotated corners may clip slightly against the scroll container — amplitude kept small for this reason. The reply pills/opened reply now use a border ripple (`box-shadow` extends ~8px), which can clip at the scroll edge in very narrow decks.
- The cluster's 12.5px size was fitted at 1366×768; the footer wraps at narrow widths and the absolutely-centered cluster can overlap the ⌨️ button (WO14 limitation, unchanged).
- Head-close applies to the CALLBACK LOG drawer only, as requested.

### Work order 14 — shift timer, break timer, hotkeys popup, attention animations — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's approval — commit [`958c5ed`](https://github.com/Kelestios/CallAssist/commit/958c5ed1f47600daa852b6f8058ddcff6d2981dd), base `3d912fc`. Application blob `c9e63cf0b725464d6a8eeb89a6b6e5445486e1cf` (verified on remote `main`). Includes the two pre-merge revisions: the ⌨️ Hotkeys popup replacing the footer key spans, and the five unset default mappings with Ctrl/Alt/Shift combo support.

What changed (only the requested items; previous merged work preserved):

1. **⌛ Shift timer (item 1).** A centered cluster in the footer bar: **■ stop** (left), **⌛ Shift timer H:MM:SS** (middle, opens the log), **▶/⏸ combined pause-play** (right, one button whose icon flips). States: idle → running → paused → stopped; stop finalizes the day, play restarts. Unpaused milliseconds accrue per local calendar day on the 1s heartbeat (only while the desk is open), persist browser-local (`gceleste.v24.shift`), save on pause/stop/every 10s/beforeunload, and **travel with the campaign file**: `fullProfile()` adds `shift.days` + `settings.shiftKey`; import (`SHIFT_FROM`) validates and restores them at both import paths.
   - **1a/1c hotkey + ⌨️ Hotkeys popup (revisions before merge):** **Ctrl+`** pauses/plays. The footer's hotkey text spans were **removed** (clutter) and replaced by a **⌨️ Hotkeys** button opening a popup that lists **all nine mappings** — Edit script, Objections, New call (F2), Callbacks, Qualifiers, Back to script, Next/Previous stage (←/→), Shift pause/play (Ctrl+`) — each a click-to-remap capture button. **Final defaults: Edit script, Objections, Callbacks, Qualifiers and Back to script ship UNSET (shown as —)**; only F2, ←/→ and Ctrl+` are mapped out of the box. **Ctrl / Alt / Shift (and Meta) combos are allowed** for every mapping (verified with Ctrl+Alt+Shift+K). Conflicting combos are rejected, Esc is reserved, ↺ Defaults restores the shipped set. Mappings persist in `SET.keys` (+`SET.shiftKey`), export with the campaign file and restore on import; previously saved mappings are preserved on upgrade. The Settings ▸ ⌛ SHIFT TIMER capture remains as the settings-side control for the shift key. Plain single-key mappings stay shift-tolerant; New call keeps working while typing. Quick-intro, Features and dialpad hint text updated to stop advertising the now-unset keys.
   - **1d date range:** clicking ⌛ opens the SHIFT LOG popover — from/to date pickers (default last 7 days), per-day unpaused rows, and the **range total** when a valid from/to range is selected. Esc or outside click closes.
2. **⏲️ Break Timer (item 2).** Footer button after the hotkeys (extra spacing). Opens a popover with **10 / 15 / 30 / 60 min presets + custom minutes** (1–480). The button shows the live countdown; at zero it rings via the existing alarm voice (`Alarm.burst`, respects alarm volume) until pressed again or cancelled from the popover. Session-only (not persisted).
3. **📜 Scripts and Profiles attention animation (item 3).** While expanded, the pill runs `pfAttn` (scale 1↔1.03 + brightness/saturation pulse, 1.5s loop) and its title says "Press again to close". `#topbar` now clips overflow, so the animation cannot extend past the bar.
   - **3a ✓ Done editing:** while objection editing is on, the Done button carries `.attn` (`doneAttn` scale + glow pulse, 1.4s loop) with a "Press again to finish editing" title; `.deck-nav` clips overflow. Both animations are disabled by the existing global reduced-motion rule.

Checks actually performed (distinguish real vs mocked):
- **55 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo14/test-jsdom.js`, mocked fetch): cluster order/idle defaults/start/accrual/pause-freeze/resume/stop/persistence; Ctrl+` toggles; log open, 3-day/1-day/invalid range totals, Esc close; export carries shift+hotkey+keys, sanitize keeps them, SHIFT_FROM/SET_FROM restore, reload restores; hotkey capture/reconfig/reset (old combo dead, new combo live); **⌨️ popup: decluttered footer, 9 rows, five unset defaults (—), remap edit→Ctrl+x and plain-key remap, Ctrl+Alt+Shift+K accepted, conflict rejection, defaults reset, keys export/import, default arrows**; break presets/custom/arm/expiry-ring/stop/cancel; animation CSS + state classes + titles + reduced-motion; pins-F2, tiles, Features, Agent 1 rev3 regressions.
- **18 REAL Chromium checks, all passing** (Playwright over `http://127.0.0.1:8090`, no mocks): cluster centered inside the footer; real heartbeat accrual; **real Ctrl+` keypress** pause/resume; log + range total; break countdown label, forced expiry rings, press stops; **pfAttn animation sampled over 10 frames stays inside the topbar rect**; doneAttn inside deck-nav; **⌨️ popup renders 9 rows, real capture remaps edit to Ctrl+x and it works live, real Ctrl+Alt+Shift+K combo accepted, defaults reset to the five-empty set**; shift days survive reload; pins/tiles/Agent 1 intact; zero console errors. Screenshots captured (footer, shift log, pill, hotkeys popup).
- `vm.Script` syntax check; `git diff --check` clean.
- **Not run:** microphone, calendar-provider network, Cloudflare/hosted-CORS (untouched). Audio was not heard in headless tests — ringing verified via state + `Alarm.burst` invocation path, not by ear.

Known limitations / follow-up:
- Shift hours count only while the desk is open and running; time with the tab closed is not counted (honest desk-time measure). A running shift restored after reload resumes accruing from the new open, not retroactively.
- Shift data is global per browser (like settings/calendar), exported with every campaign file; importing a file replaces the day map. It is not split per Agency/Agent 1 profile.
- Break timer is session-only; reloading cancels an armed break. The ring uses the callback alarm volume; the 🔔 sfx mute does not silence alarms (same as callback alarms).
- The centered shift cluster is absolutely positioned in the footer; at very narrow widths the footer wraps and the cluster may overlap the hotkey text (the bar clips overflow). Tested at 1366×768.
- Hotkey capture accepts any modifier+key combo; a combo that collides with a browser shortcut may be intercepted by the browser first.

### Work order 13 — uploaded Agency + Agent 1 exports applied (Agent 1 revision 3) — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's approval — commit [`d72ca52`](https://github.com/Kelestios/CallAssist/commit/d72ca52a698cac7e754f7816d6ac3acebb736813), base `85cf4b8`. Application blob `3c7aac58a598ff7773ae890980d3de3bdfc4c19a` (verified on remote `main`). Resolves work order 9's pending request 1.

What changed (only the requested item; previous merged work preserved):

1. **Both uploaded exports processed.** `Default Agency Script.json` (exported 2026-11-29T01:46) was compared field-by-field against the shipped Agency line: script, obj, categories, fields, gates and rules are **byte-identical** — no content change was needed or made. Its company/settings blocks are generic placeholders ("Name", example@email.com) and, per the established global model, are not applied on profile switch (import via Load campaign still applies them). `Agent 1.json` (exported 2026-11-29T01:27) is embedded verbatim as **revision 3** (`AGENT1_SCRIPT`/`AGENT1_OBJ`). Diff vs revision 2: stage 01 HOOK rewritten ("holding a copy your property record" opening, a second "NEW BLOCK" block, the yes/no branches removed), stage 04 SWAP lines reworded, objection q1 "Not interested" gains a second reply line ("Is it the timing The Fit or The Price?"), and five qualifier fields gain empty `ph:''` placeholder metadata (shared `SOLAR_FIELDS`; renders identically to no placeholder, so the Agency line is unaffected visually). Categories/gates/rules verified identical. Revision 2 is kept as `AGENT1_R2_SCRIPT`/`AGENT1_R2_OBJ` exact-match migration baselines alongside R1: an untouched saved Agent 1 matching R1 **or R2** refreshes to revision 3 in place; an edited or renamed copy is never touched. The upload's company/settings/calendar blocks are not applied on profile switch (global model unchanged); its calendar block matches the verified `northvelvetpath` map entry. Deck claims are the user's script content, embedded verbatim — inclusion is not independent verification of those claims.

Checks actually performed (distinguish real vs mocked):
- **28 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo13/test-jsdom.js`, mocked fetch): Agent 1 script/obj byte-equal to the upload, 9 stages/48 replies, new hook + q1 second line, field `ph` metadata; Agency script/obj byte-equal to its upload (8/24); dropdown order; five migration cases (untouched R2→R3, edited R2 preserved, renamed R2 preserved, untouched R1→R3, edited-not-renamed R2 preserved); Revert restores rev3; delete + shipGone + Undo; both uploads pass `sanitizeProfile`; pins-survive-F2, tiles, Features modal and category add/delete regressions.
- **9 REAL Chromium checks, all passing** (Playwright over `http://127.0.0.1:8090`, no mocks): rev3 script/obj byte-equal in the live page, 9 chips + new hook rendered, q1 shows both lines, Agency intact, untouched-R2 refresh on a real seeded boot, Agent 1 deletable and stays deleted after reload, Undo restore, pins/tiles/Features regressions, zero console errors. Screenshot captured. (Harness note: seeding localStorage then reloading is clobbered by the app's own `beforeunload` persist — the migration check seeds storage and opens a NEW page in the same context instead.)
- `vm.Script` syntax check; `git diff --check` clean; a constant-extraction comparator verified embedded vs uploaded content byte-for-byte.
- **Not run:** microphone, calendar-provider network, Cloudflare/hosted-CORS (untouched).

Known limitations / follow-up:
- Shared `SOLAR_FIELDS` now carries the Agent 1 upload's empty `ph:''` entries; the Agency upload has no `ph` keys. Functionally and visually identical (`placeholder=it.ph||''`); strict per-profile field metadata would require splitting the shared constant (not requested).
- The new HOOK block's branches were removed by the upload itself (verbatim content); agents who relied on the IF YES / IF NOT THE HOMEOWNER branches will no longer see them in stage 01.
- Migration only refreshes exact-match untouched copies; anyone who edited revision 2 keeps their edited copy (by design) and can Revert or re-import the upload to get revision 3.
- Settings/company/calendar from the uploads apply only via Load campaign import, not profile switch (unchanged global model).

### Work order 12 — shortened tile labels, Features button, category add/remove — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's pre-approval ("merge right away") — commit [`ac687ab`](https://github.com/Kelestios/CallAssist/commit/ac687aba508b32d5687a27aea77a30ee49dfe17e), base `70d5df9`. Application blob `36d0b3ff9929669b0cdab83e9bf4c2f49b783b46` (verified on remote `main`).

What changed (only the three requested items; previous merged work preserved):

1. **Shortened Prospect Stage labels.** Tiles now read: Guarded · Willing to Talk · Feeling Understood · **Seeing PRBLM Clearly** · Wanting a Better Way · **Seeing Possible Fit** · Feeling Reassured · **RDY 4 Next Step**. The full wording stays in each tile's `title` (hover). Placement, colors, 8px type, icon-only expanded button and reveal animation unchanged.
2. **✨ Features button + modal.** A teal pill button sits in the footer **between ❔ Quick intro and ☕ Support us!**. It opens a modal (same card pattern/CSS as the quick intro, selectors extended to `#featPop`) with seven cards: Calendar (link-only mirroring of real slots, read-only), Company (campaign identity + token autofill), Qualifiers (appointment-page essentials + context/concerns/export), Script editor (in-place edit, Save Work .json, local autosave), Objections (customizable spiels, category management, pins), Callback timer (pre-slot alarm, snooze/CSV), AI Live Transcription (auto-triggered spiels, heard autofill, setup guide). Close via ✕, "Got it", backdrop click or Escape; `aria-expanded` tracked; focus moves to Close on open and back to the button on close. Escape closes `featPop` before `intro` (it stacks above). No "seen" persistence — it opens on demand only.
3. **Objections desk: add/remove categories.** In ✎ Edit mode: the category pad shows **＋ Category** (creates a `cat…` key, 💬 NEW CATEGORY, palette recolor, opens it for in-place rename); a category view's head (emoji/name/sub) becomes contenteditable (`data-cated`, saved through the existing input/focusout persist path) and its tools row adds **✕ Delete category**. Delete removes the category and its replies with an **Undo** toast restoring the exact prior object order; navigation returns to the pad. Outside edit mode no category tools render and heads are not editable. Single-objection add/delete, search, pins and profile separation unchanged.

Checks actually performed (distinguish real vs mocked):
- **32 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo12/test-jsdom.js`, mocked fetch): tile labels/titles/placement/toggle/icon-only/color CSS; Features button placement, default-hidden, 7 cards, all four close paths, quick-intro regression; category add → rename → add objection → delete → Undo (incl. deleting a shipped category and exact-order restore), no tools outside edit mode; pins-survive-F2, Clear all, profile switch, Agent 1 9 stages/48 replies intact.
- **7 REAL Chromium checks, all passing** (Playwright over `http://127.0.0.1:8090`, no mocks): shortened labels on one row inside the pane at 1366×768 with icon-only button; Features button placement, modal open (7 cards, focus management), real Escape close; full add/rename/add-obj/delete/undo category flow through real DOM events; pins survive real F2; zero console errors. Screenshots captured (tiles, Features modal, category edit).
- `vm.Script` syntax check; `git diff --check` clean.
- **Not run:** microphone, calendar-provider network, Cloudflare/hosted-CORS (untouched). Fit re-verified at 1366px this round; 1024px behavior unchanged from work order 10 (button shrinks, labels ellipsize).

Known limitations / follow-up:
- Category rename is in-place text editing (no separate rename dialog); a new category starts empty and is visible on the pad only in edit mode (existing empty-category rule).
- Deleting a category does not scrub pins that reference its replies (same as the existing single-reply delete); pinned cards render with the fallback category style until removed.
- Escape closes the topmost modal (Features before intro). Toast Undo buttons stack — the newest toast is the intended one.
- Work order 9 request 1 (new Agent 1 JSON) still awaits the user's re-upload.

### Work order 11 — Prospect Stage button icon-only while expanded — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's pre-approval ("merge right away") — commit [`8410445`](https://github.com/Kelestios/CallAssist/commit/8410445049bfcbe3c730108c542b9a4005ec53f9), base `52590f8`. Application blob `8f041a4275b25b5b2c645244642b85acc8ac6e7b` (verified on remote `main`).

What changed (only the requested item):
- **Icon-only expanded button.** The PROSPECT STAGE label is wrapped in `.ms-label`; `#mindBar.open #btnMind .ms-label{display:none}` hides it while the tiles are expanded, so the button disappears into just 🧠 + the rotated caret (measured 134.2px → 38.9px), giving the tiles the full row. Collapsing restores the label. An `aria-label` keeps the button named for assistive tech while the visible text is hidden. No other behavior changed (hidden-by-default, horizontal reveal, conveyor line, colors, 8px type all kept).

Checks actually performed (distinguish real vs mocked):
- **31 mocked jsdom checks, all passing** (work-order-10 harness + 3 new): label wrap + hide-rule, expanded label `display:none` with aria-label intact, label restored on collapse; all prior placement/color/pin regressions rerun.
- **12 REAL Chromium checks, all passing** (Playwright over `http://127.0.0.1:8090`): expanded button shows only 🧠▸ and is narrower than collapsed; label returns on collapse; all work-order-10 checks rerun (placement under rail, hues 0→120, contrast ≥4.5:1 light+dark, fit 1366/1024, pins survive F2, zero console errors).
- `vm.Script` syntax check; `git diff --check` clean.
- **Not run:** microphone, calendar-network, Cloudflare/hosted-CORS (untouched).

Known limitations / follow-up:
- The caret glyph remains beside the icon while expanded (state indicator, not text). Work order 9 request 1 (new Agent 1 JSON) still awaits re-upload.

### Work order 10 — Prospect Stage tiles under the rail, red→yellow→green — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's approval (commit [`94c2884`](https://github.com/Kelestios/CallAssist/commit/94c288430781a02b40c47361c752aa76acf4cdaa), base `dfd3c1a`). Application blob `ea536d5fa3bb66cdfe3913075a5357053dd0ed7f` (verified on remote `main`). Work order 9's pending request 1 (new Agent 1 JSON re-upload) is still open and untouched here.

What changed (only the requested items; previous merged work preserved):

1. **Renamed + tiled (request 1).** The strip is now **🧠 PROSPECT STAGE** (was MIND STATES); the eight states render as tiles. Internal ids (`#mindBar`/`#mindStates`/`#btnMind`) are unchanged.
2. **Relocated under Stages (request 1a).** `#mindBar` moved from below the ASSEMBLY LINE head into `#scriptScroll`, **directly under the stage rail** (`#rail`, the 01 HOOK … 09 BANK chips) and above the stage card. It scrolls with the script content. Hidden-by-default + horizontal clip-path reveal + conveyor line from work order 9 are kept.
3. **Color coded field (request 1c).** The containing field (`.ms-track`) carries a red→yellow→green horizontal gradient, and each tile is hue-stepped across the progression (hue 0, 17, 34, 51, 69, 86, 103, 120 — red through amber/yellow to green) so the agent reads the prospect's position at a glance.
4. **Readable text, same size (request 1d).** Tiles use self-contained light backgrounds (`hsl(h,75%,88%)`) with dark text (`hsl(h,85%,20%)`) — measured contrast 6.38–9.35:1 on all 8 tiles in both light and dark themes. Font stays 8px bold. The toggle button now shrinks with ellipsis (`flex:0 1 auto`) so the row never overflows even when the app's responsive layout squeezes the center pane (observed 139px at a fresh 1024×700 load).

Checks actually performed (distinguish real vs mocked):
- **28 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo9/test-jsdom.js`, mocked fetch): placement under the rail/above the stage card, rename (no MIND STATES label remains), 8 exact labels, default-hidden/toggle/ARIA, reveal + conveyor CSS, hue-step and gradient CSS rules, rail intact; all 15 work-order-9 pin regressions rerun (F2 survival, per-card delete, Clear all, auto-cue interplay, profile-switch clearing, Undo).
- **11 REAL Chromium checks, all passing** (Playwright over `http://127.0.0.1:8090`, no mocks): tiles render below the 01 HOOK…09 BANK rail; horizontal expand + `conv` animation; one row at 8px inside the pane at 1366×768 and 1024×700; measured tile hues 0→120 strictly increasing + field gradient; **computed contrast ≥ 4.5:1 on every tile in light AND dark theme**; collapse; pins survive real F2; rail/script intact; zero console errors. Screenshots captured (light + dark).
- `vm.Script` syntax check; `git diff --check` clean.
- **Not run:** no microphone, calendar-network or Cloudflare/hosted-CORS test (those areas untouched). Fit verified at two viewport widths; at extremely narrow panes labels ellipsize (full text on hover) — the desk's own rails/collapse remain the remedy for tiny windows.

Known limitations / follow-up:
- Tiles are display-only (no per-state selection/tracking requested). Expanded state is session-only, hidden on each load.
- The color progression is a fixed hue ramp, not theme-variable driven; it is deliberately theme-independent for readability. If a future theme needs different tile styling, restyle `.ms`/`.ms-track` together.
- Work order 9 request 1 (new Agent 1 JSON) still awaits the user's re-upload.

### Work order 9 — mind-state strip + pins survive New Call — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's approval (commit [`a31986b`](https://github.com/Kelestios/CallAssist/commit/a31986bcceec1ca0d463f5b49dd8f0913dfa6139), base `984edc7`). Application blob `e94228a6c222fc31d6c91e547f20b6bd6456425f` (verified on remote `main`). Request 1 (new Agent 1 JSON) is still pending the user's re-upload.

What changed (requested items 2/2a and 3; item 1 pending the re-upload):

1. **Agent 1 profile JSON (request 1) — RESOLVED by work order 13.** No attachment arrived with the work order; the user later uploaded `Agent 1.json` (revision 3) with work order 13, which embedded it as the shipped deletable Agent 1 with R1/R2 migration baselines.
2. **Prospect mind-state strip (requests 2/2a).** New `#mindBar` sits directly below the ◧ ASSEMBLY LINE `.p-head`, **outside** the stage rail (`#rail`) and stage card. A small **🧠 MIND STATES ▸** button toggles `#mindStates`, which reveals the eight states (Guarded, Willing to Talk, Feeling Understood, Seeing the Problem Clearly, Wanting a Better Way, Seeing a Possible Fit, Feeling Reassured, Ready for the Next Step) **horizontally** via a `clip-path: inset(0 100% 0 0) → inset(0)` transition (~0.5s) plus opacity. Behind the chips runs the **same `conv` conveyor-line animation** as the stage rail (2px dashed line). Chips are 8px bold type, `flex:1 1 0` with ellipsis + full-text `title`, verified on one row inside the pane at 1366px and 1024px. Hidden by default on every load (session-only, not persisted); `aria-expanded`/`aria-hidden` track state; the existing global reduced-motion rule disables the animation/transition. Handler lives in the delegated click path.
3. **Pins survive New Call (request 3).** `newCall()` no longer clears `S.pins` (it still clears the auto-cue `S.spiel`, transcript, lead, stage, etc.). A pinned auto-cue remains as a normal pin card after F2. `fireSpiel()` now sets `S.pinned` from the pin stack, so a re-fired cue that is already pinned shows the 📌 badge / **Unpin** label and keeps the cue-lock instead of offering a duplicate Pin. Per-card ✕, Clear all, Handled, duplicate rejection, Undo restore and **profile-switch clearing are unchanged**. Pins remain session state (not persisted across reload).

Checks actually performed (distinguish real vs mocked):
- **25 mocked jsdom checks, all passing** (`/tmp/qwenwork/wo9/test-jsdom.js`, mocked fetch): strip placement/labels/default-hidden/toggle/ARIA/CSS rules, rail intact; pin stack of 2–3 survives `newCall()` and a real F2 keydown while lead/stage/transcript still clear; per-card delete, Clear all, Handled logging, duplicate rejection, auto-cue pin → F2 → re-fire (Unpin + lock) → unpin, profile-switch clearing, Undo restore.
- **9 REAL Chromium checks, all passing** (Playwright, served over `http://127.0.0.1:8090`, no mocks): strip hidden by default below the head; press expands horizontally (mid-transition clip captured, final `inset(0px)`), conveyor `conv` animation running; 8 chips on one row at 8px inside the pane at **1366×768 and 1024×700**; second press hides; two pins survive a real F2 keypress with count header; delete-one/Clear all after F2; Agent 1 rail intact (9 stages, "[Confused]" stage 1); zero page/console errors. Screenshots captured.
- `vm.Script` syntax check of the app script; `git diff --check` clean.
- **Not run:** no microphone test, no calendar-provider network test this round (calendar code untouched), no Cloudflare/hosted-CORS test. The strip's fit was verified at two viewport widths, not every monitor; very narrow panes ellipsize labels (full text on hover).

Known limitations / follow-up:
- Request 1 (new Agent 1 JSON) was not implemented in this work order — the attachment never arrived. **Resolved by work order 13** (uploaded `Agent 1.json`, revision 3).
- Mind-state strip is display-only (no per-state selection/tracking was requested). Expanded state is not persisted; it starts hidden on each load.
- Pins surviving F2 means a stale pin can carry into the next call by design — the agent removes it with the card ✕, Clear all, or Handled. Undo after F2 still restores the pre-call pin snapshot.

### Work order 8b — revised Agent 1 JSON, second verified calendar, multi-pin — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's approval (commit [`87716e4`](https://github.com/Kelestios/CallAssist/commit/87716e410cc8c34b19137218eec45e7d47b9afea), on top of work order 8). Application blob `57d31d62b05f86ffb6949c47cd616203c6e62517` (verified on remote `main`).

What changed (the three requested revision items):

1. **New uploaded JSON applies.** `Agent 1_07626559.json` (exported 2026-11-28T18:54) replaces the first upload as the shipped Agent 1 content. Diff vs revision 1: stage 1 title "[Curious]"→"[Confused]", stage 2/3/9 block wording, objection s3's reply now includes "We have a B+ Rating on BBB", and `settings.cbZone` PT→ET (settings are not applied on profile switch — global model unchanged; import via Load campaign still applies them). Categories/fields/gates/rules/company/calendar verified identical. The first revision is kept as `AGENT1_R1_SCRIPT`/`AGENT1_R1_OBJ` exact-match migration baselines: an untouched saved revision-1 Agent 1 refreshes to revision 2 in place; an edited or renamed one is never touched. Deck claims (e.g. the BBB rating line) are the user's script content, embedded verbatim — inclusion is not independent verification of those claims.
2. **Link-only proven on a second public calendar.** `GHL_KNOWN` now also ships `communityfc → PuXqhrj8kqMGPDAdgg5u` (`America/Toronto`, public "Sunday IT Career Networking and Strategy Call"), resolved server-side and verified live 2026-11-29 (free-slots 200 + `ACAO:*` with a browser Origin; 3 open Sundays in a 30-day window). Pasting that link alone connects live with no resolver and no ID paste, and its Toronto zone auto-applies. **Appointment-TZ rule refined:** the form's TZ selector always materializes the campaign default, so "empty CAL.tz" alone never fired on Save; now a zone equal to the campaign default (or empty) counts as "not explicitly chosen" and the connected calendar's verified zone becomes the default (`calTzIsDefault`). Any other zone is the agent's explicit choice and is never overridden; the slug-change guard also releases an auto-set zone from the old calendar. A third public slug (`iul-discovery-call-abqsu3` → `o2kDXd1HSfrpZYdV207x`, America/Chicago, found via its owner's public social post) verified the **resolver fallback** end-to-end with real network — it is deliberately NOT in the map.
3. **Multi-pin Live.** `S.pins` stack replaces the single pinned card. "Pin to Live" from the objections desk adds a card (duplicates rejected with a toast); the stack renders in both the transcription-off gate and the ready live stack, with a 📌 PINNED count header + **✕ Clear all**, a top **✕** on every card (`data-unpin`), and per-card **Handled** (logs to branch log, removes the pin) / **Open**. Pinning the auto-fired cue (`data-spiel="pin"`) joins the same stack and keeps the existing cue-lock; Unpin removes it; Handled on the auto cue also clears its pin. Pins clear on New Call (with Undo restore) and profile switch. New handlers are in the delegated click path and the HIT sound selector; CSS adds `.pin-head`/`.pin-x`.

Checks actually performed (distinguish real vs mocked):
- **106 mocked jsdom checks, all passing** (55 profiles/multi-pin + 51 calendar, mocked fetch): revision-2 content vs the new upload, R1→R2 migration (untouched refresh / edited preserved), all work-order-8 profile checks, multi-pin (stack of 3, count header, per-card top delete, Clear all, duplicate rejection, Handled logging, repaint survival, New Call/profile-switch clearing, auto-cue pin/unpin interplay, ready-branch rendering), second-calendar link-only + TZ auto-follow + slug-switch TZ release + explicit-zone preservation, resolver fallback with a truly unmapped slug, plus all prior calendar regressions.
- **27 REAL integration checks, all passing** (live network, no mock; browser-like Origin): resolver slug→ID matches BOTH shipped map entries; origin lock re-verified; free-slots 200 + ACAO:*; desk link-only → live against `northvelvetpath` (PT labels) AND `communityfc` (Toronto labels, open Sundays); desk via the running resolver for the unmapped `iul-discovery-call-abqsu3` (Chicago TZ auto-applied); dead slug stays link-only. Read-only; no bookings.
- **28 REAL Chromium checks, all passing** (Playwright over `http://127.0.0.1:8090`, real provider traffic): new JSON applied (stage 1 "[Confused]"), three pins stacked with count header/Clear all/top ✕ while transcription OFF, single delete and Clear all, both calendars link-only → live chip with auto IDs, Toronto TZ on switch, picker open days for both (picker opens on the picked date's month — navigate to the open month), delete/reload persistence, zero console errors. Screenshots captured.
- `vm.Script` syntax check; `git diff --check` clean.

Known limitations / follow-up:
- Link-only auto-connect still covers only `GHL_KNOWN` entries (now two). Any other slug needs the resolver or a one-time ID paste; the provider origin lock is unchanged. The map is public non-credential data; entries must be live-verified when added, and updated if a campaign calendar is replaced.
- `communityfc` is a Sunday-only networking calendar — a 7-day window can legitimately show zero open days; the default 30-day horizon shows its 3 open Sundays. An empty checked window is an honest "no availability", not an error.
- TZ auto-follow treats "campaign default zone" as not-explicitly-chosen; an agent who deliberately picks the campaign default zone for a foreign-zone calendar will see it replaced by the calendar's verified zone on connect. The selector always wins afterwards.
- Pins are session state (not persisted), cleared on New Call/profile switch by design. The picker still opens on the currently picked date's month after a calendar switch; navigate months to see the new calendar's openings.
- No microphone test, no Cloudflare deployment/hosted-CORS test. Freshness/TTL and typed-date caveats unchanged.

### Work order 8 — Agent 1 profile, link-only calendar, pin-while-off fix — merged 2026-11-29

Status: **merged to `main`** 2026-11-29 by fast-forward push with the user's approval (commit [`7a258c0`](https://github.com/Kelestios/CallAssist/commit/7a258c0e85d5998f53968c09eb59e5549fada298), base `7578dfe`). Application blob `666510d5d037b78071aae189cb5e6e9d3d06f975`; `index.html` only (71 insertions, 29 deletions, plus two embedded data constants). Superseded in part by work order 8b (revised JSON, multi-pin).

What changed (only the three requested items; previous merged work preserved):

1. **Agent 1 replaces Gio Script (request 1/1a).** The uploaded `Agent 1.json` campaign export is embedded verbatim as `AGENT1_SCRIPT` (9 stages) and `AGENT1_OBJ` (48 replies). Its categories, qualifier fields, gates and hard-DQ rules were verified byte-identical to the solar line's, so those constants are shared. `builtinProfile()` now returns name **Agent 1**, kind `builtin` (shipped, marked built-in, deletable via the existing Delete + Undo flow with `shipGone`), seeded directly **under Agency Script**. `baseScript()`/Revert restores Agent 1, not the old Gio text. Boot migration: an untouched saved Gio/Solar-line copy is refreshed in place to Agent 1; an edited or renamed old copy is converted to a custom profile (content preserved) and a fresh Agent 1 seeds beside it; a builtin that is already Agent 1 — even edited or renamed — is never touched. The old `SOLAR_SCRIPT`/`SOLAR_OBJ` constants remain solely as the migration baseline. The uploaded JSON's `company`/`settings`/`calendar` blocks are **not** applied on profile switch (the per-browser global model is unchanged); importing the file via Load campaign still applies them as before.
2. **Link-only calendar (request 2/2a).** New `GHL_KNOWN` verified slug→ID map ships the user's campaign: `northvelvetpath → HsnCG1cFP5kgDX57I5tC` (`America/Los_Angeles`), re-verified live against the provider on 2026-11-29. `ghlResolve` consults it first (offline, instant), then the configured resolver, then the direct provider call. `ghlAutoFill` fills the ID (and an empty Appointment TZ) from the map on Save, boot (`calInit`) and profile switch (`calAfterSwitch`) — never overriding an agent-set ID or TZ. **Slug-change guard:** saving a different booking slug without typing a different ID drops the stale auto-filled ID and re-resolves, so a new link can never silently read the old calendar. The Calendar ID / Resolver URL fields moved into a collapsed `<details class="calAdv">` **Advanced** disclosure; the primary flow is paste link → Save → live. Unverified links still resolve via `tools/cal-resolver.mjs` or a one-time ID paste (provider origin lock re-verified: `get-widget-data` returns 404 with a browser Origin, 200 without). No third-party CORS proxy was added (module rule; public relays probed 2026-11-29 were unavailable: allorigins/codetabs 522, corsproxy.io key-gated, cors.workers.dev 429). Generic `CAL.api` endpoint still wins when set. No booking writes.
3. **Pin to Live while transcription is off (request 3).** Root cause: `renderLive()`'s off-gate branch did not contain `#spielWrap`, so `renderSpiel()` returned early and the pin set state but rendered nothing. The gate branch now mounts `<div id="spielWrap" class="lv-pin">` above the setup gate and calls `renderSpiel()`; the delegated pin/unpin/handled/dismiss actions work in that mode, the pin survives repaints, and enabling AI later keeps the card in the live stack. `newCall` still clears the pin.

Checks actually performed (distinguish real vs mocked):
- **88 mocked jsdom checks, all passing** (two `/tmp/qwenwork/wo8` harnesses, mocked `fetch`): 44 profiles/pin (fresh seed order and content vs the uploaded JSON, dropdown labels, delete/undo/no-resurrection, five migration cases, Revert, export/import round-trip incl. the uploaded file, pin/unpin/dismiss/handled/repaint/enable-AI/newCall while off) and 44 calendar (known-map lookup, link-only save → live, boot/switch auto-fill, slug-change guard, explicit-ID respect, no override of agent ID/TZ, generic-endpoint precedence, resolver fallback, dead-link honesty, Advanced disclosure markup, export/import + `ghlDays` normalization regressions, GET-only).
- **19 REAL integration checks, all passing** (live network, no mock; jsdom desk uses real fetch with a browser-like `Origin: http://127.0.0.1:8090`): resolver `/health` and real slug→ID **matches the shipped map**; origin lock re-verified (404 with Origin); `free-slots` HTTP 200 + `ACAO:*` with browser Origin and real open days; desk end-to-end **link only** against `northvelvetpath` → live, open days > 0, PT-labelled slots, day/time pick fills qualifiers; resolver path for the public `communityfc` calendar → live; dead slug `northvelvetpath1b` stays link-only with no invented slots. Read-only; no booking made.
- **20 REAL Chromium checks, all passing** (Playwright, served over `http://127.0.0.1:8090`, real provider network from the page): dropdown shows Agency Script + Agent 1 (no Gio), Agent 1 loads with 9 stage chips, pin card **visible** with transcription OFF + gate below + dismiss works, calendar link-only reaches the ✅ live chip with the ID auto-filled, Advanced collapsed by default, picker shows real open days, day pick fills qualifiers and the verified time select, Agent 1 deletable and stays deleted after reload, zero page/console errors. Screenshots captured. (This Playwright build's locator readiness checks were unreliable; reads/clicks used in-page evaluate — the app's delegated click listeners are exercised unchanged.)
- `vm.Script` syntax check of the final app script; `git diff --check` clean.

Known limitations / follow-up:
- Link-only auto-connect covers **verified campaign links in `GHL_KNOWN`** (currently only `northvelvetpath`). Any other slug still needs the local resolver or a one-time Calendar ID paste — the provider's origin lock is unchanged and no reliable public relay exists. If the campaign's calendar is ever replaced (new ID), update the map entry or paste the new ID.
- Migration edge: an old Gio copy that was **both renamed and edited** keeps the `builtin` slot (its content is preserved); Agent 1 is not seeded in that rare case. A prior deletion of the shipped solar line (`shipGone`) carries over to Agent 1.
- Agent 1's `[COMPANY]`/`[COMPANY PHONE]` tokens resolve from the desk's Company panel, not from the uploaded JSON's company block (global model unchanged). Set Norcal Energy Geeks details there if desired, or import the JSON via Load campaign.
- No fresh microphone test, no Cloudflare deployment/hosted-CORS test. Calendar freshness/TTL, per-profile calendars and typed-date timezone caveats from work orders 6–7 remain unchanged.

### Work order 7b — larger placeholder text + dual settings hide controls, merged 2026-11-28

Status: **merged to `main`**. PR [#5](https://github.com/Kelestios/CallAssist/pull/5), implementation commit `c7b91c3`, merge commit [`0dcd647`](https://github.com/Kelestios/CallAssist/commit/0dcd64796d771a817bc3613eebc26fdc0a8e189a). Application blob `f827ec9c8dfc48a6aa828b31cfb45e254630e142` (verified on remote `main`); CSS + small markup/JS in `index.html`.

- **Placeholder font (request 1):** chip text is now the script body size **+2px** (`--tok`/`--tok-empty: calc(var(--read) + 2px)`), keeping the tight centred box from 7a. At the default 17px body the chip is 19px (box ~23px, still within the line).
- **Settings hide controls (request 2/2a):** two ways to hide settings.
  - The top **Hide** button is now **red** (`--badbg`/`--terra2`/`--brick`) and keeps its pulse while expanded.
  - A new **left-pointing triangle** (`#cfgEdgeHide`) sits on the panel's right edge, vertically centred, bouncing left (`cfgEdgeBounce`) to invite closing. It is only visible while expanded; `body.cfg-closed .cfg-edge-hide{display:none}` hides it when collapsed.
  - The collapsed settings **rail is 50% slimmer** (`#configTab flex-basis: calc(var(--rail) * 0.5)` = 23px); the qualifiers rail is unchanged.
- **Checks:** 27 jsdom regression checks pass. Real Chromium verified: chip font 19px (body 17+2), red Hide (`rgb(246,224,218)`/`rgb(142,47,34)`) pulsing, edge triangle flush-right (1px) and vertically centred (0px offset) bouncing; collapsed rail 23px, edge hidden, panel 0, no pulse. Edge click closes settings.

### Work order 7a — placeholder chip box fix, merged 2026-11-28

Status: **merged to `main`**. PR [#4](https://github.com/Kelestios/CallAssist/pull/4), implementation commit `3865dbc`, merge commit [`55cac15`](https://github.com/Kelestios/CallAssist/commit/55cac15e5f9192e18bdcda9106346648954f1470). Application blob `7d81ca0b57ee0012a9abb37fac70fb2253906ac7` (verified on remote `main`); CSS-only change in `index.html`.

- **Root cause:** the empty placeholder chip uses class `tok empty`, and the generic empty-state rule `.empty` (`padding:15px 8px; line-height:1.7`) leaked onto it (equal specificity, later in the sheet), bloating the chip box to ~47px around an ~8.8px word and disrupting paragraph layout.
- **Fix:** `.tok.empty` now restates `padding:var(--tok-pad); line-height:1.1` (higher specificity beats `.empty`); base `.tok` tightened to `--tok-pad:0 3px`, `line-height:1.1`, `border-radius:3px`, `vertical-align:middle` so the small box hugs the word and centres on the line.
- **Checks:** 21 jsdom regression checks pass (chip rules, declutter, rail/pulse, divider, GHL adapter + generic endpoint). Real Chromium verified the computed box: empty chip 11.7px tall / `0px 3px` padding (was 47px / `15px 8px`), filled chip 13.2px; paragraph flows normally. jsdom cannot resolve `var(--tok-pad)` in computed style, so the tight box was confirmed in the browser, not jsdom.

### Work order 7 — merged, 2026-11-28

Status: **merged to `main`**. PR [#3](https://github.com/Kelestios/CallAssist/pull/3), implementation commit `3d2538f`, merge commit [`f16637e`](https://github.com/Kelestios/CallAssist/commit/f16637e1fe161443c77374a8400dc56eb4b214be). Application blob `67b281fdefbcdf558054be38660a7f48b1f019ae` (verified on remote `main`); adds `tools/cal-resolver.mjs`.

What changed (only the requested items; previous merged work preserved):

1. **LeadConnector live-availability adapter (read-only).** The desk can now read real open times from a GoHighLevel/LeadConnector campaign calendar instead of only a custom JSON endpoint.
   - Verified provider facts (live probes, 2026-11-28): `GET https://backend.leadconnectorhq.com/calendars/{calendarId}/free-slots?startDate=<ms>&endDate=<ms>&timezone=<IANA>&sendSeatsPerSlot=true` answers **any origin** (`Access-Control-Allow-Origin: *`), no key and no custom headers; body is `{"YYYY-MM-DD":{"slots":{"<ISO instant>":seats}},"traceId":…}`. The slug→ID resolver `…/calendars/bookings/get-widget-data?slug=` is **origin-locked** to LeadConnector domains (404 from localhost/Cloudflare), and the booking page HTML sends **no CORS headers**. The user's example link `…/widget/bookings/northvelvetpath1b` currently returns **404 (inactive)**.
   - New `CAL.ghlId` (calendar ID) and `CAL.resolver` (optional resolver URL) persist with the campaign JSON (`calExport`/`calApplyJ`, validated). `ghlSlug`, `ghlLooksId`, `ghlResolve`, `ghlDays`, `ghlRefresh` added. `calRefresh` uses the adapter when no generic `CAL.api` is set but a calendar ID is known; the generic endpoint still wins when both are set. Slots are labelled in the Appointment TZ; generation guard, 9s timeout, abort, and live/empty/error states mirror the generic path. **No booking writes.**
   - **`tools/cal-resolver.mjs`** (Node 18+, no deps): a tiny local helper that resolves a booking slug to a calendar ID server-side (no browser Origin, so the provider lock does not apply) and returns `{calendarId,timezone,name}`. It only resolves — it does not parse or proxy slots and never books. Run `node tools/cal-resolver.mjs` (127.0.0.1:8788), set the desk Resolver URL, press **Resolve from link**. Alternatively paste the Calendar ID once. This replaces the previously excluded `cal-proxy.py`; it is deliberately minimal and avoids that helper's guessed routes / free-slot subtraction / ICS fallback.
1b/1c. **Decluttered Qualifiers date/time entry.** The row now shows only the 🗓️ calendar button and the chosen result. Removed the duplicate "manual" pills and the per-row timezone label; that detail moved into field titles, the status chip beside the Calendar button, and the picker. Timezone is decided once by the Appointment TZ selector.
2. **Smaller script placeholder chips.** `.tok` is now `display:inline-block` with reduced font (`--tok:.6em`, `--tok-empty:.52em`), `--tok-pad:0 4px` and `line-height:1.2`, so the chip box no longer overlaps the line above/below.
3. **Resizable Qualifiers.** New `#qualDivider` handle between Qualifiers and the script; drag left/right adjusts `--rightW` (clamped 260–680px), persisted browser-local (`gceleste.v24.qualW`); double-click or Reset Layout restores the CSS default. Hidden when Qualifiers are collapsed.
4/4a. **Settings hide button + collapsed rail.** `#btnCfgHide` carries a continuous gentle pulse (`cfgHidePulse`) while expanded (disabled by the existing reduced-motion rule). Collapsed settings is now an **in-flow vertical rail** (`#configTab`, leftmost in `#cols`) mirroring the Qualifiers rail but with an **amber** line (`--g-sun`) instead of green; it is no longer a fixed floating tab.

Checks actually performed (distinguish real vs mocked):
- **58 mocked jsdom checks, all passing** (`/tmp` harness, mocked `fetch`): adapter unit (slug/ID validation, `ghlDays` normalization/sort/dedupe/timezone), declutter assertions, chip CSS, rail/pulse toggling, divider visibility + `setQualW` clamps/persistence, export/import round-trip + rejection, GHL live/404/empty paths, resolver path, and generic-endpoint regression (live + tz-mismatch rejection).
- **13 REAL integration checks, all passing** (live network, no mock): resolver `/health` and real slug→ID for a known-active public calendar (`communityfc` → `PuXqhrj8kqMGPDAdgg5u`), dead-link and non-GHL rejection; live `free-slots` HTTP 200 + `ACAO:*` from a localhost Origin; and the desk adapter end-to-end in jsdom using **real fetch** (resolve via the running resolver → `calRefresh` reaches `live`, open days > 0, label in Appointment TZ, verified time select). The test calendar is a third-party public calendar used read-only; no booking was made.
- **9 REAL campaign checks, all passing** against the user's corrected link `northvelvetpath` (resolver → `HsnCG1cFP5kgDX57I5tC`, `America/Los_Angeles`): desk reaches `live`, 4 open days, first day 24 slots labelled in PT, verified time select, 0 manual pills, and picking a day/time fills the qualifiers with no booking.
- **Real-browser layout checks** (Chromium via Playwright, served over `http://127.0.0.1:8090`): `.tok` computed `inline-block`; hide button `animation-name:cfgHidePulse`; datetime row has 0 manual pills / 0 tz labels and the pick button; collapsed `#configTab` is `position:relative`, first child of `#cols`, 46px rail with amber line, `#configPanel` animates to 0; dragging `#qualDivider` resized `--rightW` 372→457px and persisted. No JS console errors (only expected AudioContext autoplay warnings).
- `node --check` on the resolver and a `vm.Script` syntax check of the app script.

Known limitations / follow-up:
- The user's first example slug (`northvelvetpath1b`) was inactive (404); the corrected campaign link `…/widget/bookings/northvelvetpath` is **live and verified** (Calendar ID `HsnCG1cFP5kgDX57I5tC`, `America/Los_Angeles`, "North NorCal Energy Geeks Qualified Solar Appointments"). The desk adapter was run end-to-end against it with real fetch (9/9 checks: resolve → live, 4 open days, 24 slots on the first day labelled in PT, verified select, decluttered row, day/time pick fills qualifiers without booking).
- Auto slug→ID resolution still cannot run from a third-party origin without the resolver script (provider origin lock). Without it, paste the Calendar ID once.
- No fresh microphone, Cloudflare deployment, or hosted-CORS test. Animation verified by computed style + screenshot, not a formal accessibility audit. The resolver is a local convenience, not a deployed backend; a hosted frontend needs a reachable resolver or a pre-set Calendar ID.
- Per-profile calendars, freshness/TTL, and typed-date timezone caveats from work order 6 remain unchanged.

### Work order 6 / v9 — reviewed frontend merge, 2026-11-28

Source: user-supplied v9.zip, plus updates.zip and the documentation branch `feat/campaign-calendar-wo6`. Before this merge, main was `2926da5`; the documentation branch still had the same old application blob `574232463219306266848332a4d38b32ccdabec1`. Its seven supplied documentation files matched updates.zip byte-for-byte. The new app code was in v9.zip, not in that branch's index.html.

- Added Calendar beside Fields, animated settings panel, date picker, source-fed Time dropdown, explicit appointment timezone, refresh status, F2 refresh and JSON configuration persistence.
- Added calendar onboarding guidance and Bodoni Moda byline styling; preserved separate Agency/Gio decks and previous work.
- Removed an injected Qwen-hosted external executable script. After removal, the incoming HTML matched the final delivery SHA-256 `826793e636ef2fd5e3b5caa20b716bdf1bc2dbadc082f175392f8847aa9ec3dc` and blob `4140254020f7c7c8a49d6462a9fe901b215b7f42` exactly.
- Review fixes: clearing a connection invalidates pending requests; refresh discards old slots; late JSON errors cannot overwrite newer state; an empty days map locks the picker as a checked-empty result; malformed dates/lists/labels and conflicting source timezone are rejected; identical-config imports refresh; calendar listeners bind only once; unoffered typed times say manual/unverified; the timezone label no longer adds a contradictory campaign abbreviation.
- Consolidated the useful content from Qwen's context, changelog, setup, architecture and pitfalls documents into this file. Removed obsolete references from the app/template. Duplicate `(1)` files, screenshots, manifests and raw logs were not added. Existing remote feature branches were left intact as history.
- **Excluded cal-proxy.py.** Review found guessed provider routes, free-slot parsing dependent on finding busy events, timezone ambiguity, and ICS fallback parsing that omits recurrence and can miss multi-day conflicts. Its working-hours subtraction is not reliable provider availability. Do not install it from the ZIP on the assumption this merge approved it. No replacement backend is included.

Checks actually run on reviewed application blob `cacb78dd16ea896e0b4021e8b1f7f7217c73e74c`: JavaScript syntax plus **21 existing regression checks and 27 calendar checks, all passing**, using jsdom and mocked fetch. Coverage includes initialization, profiles/decks/routes, guide behavior, export configuration, date selection, GET-only requests, empty/error data, timezone mismatch, stale requests, removal and new-call refresh. Git whitespace checks and remote blob verification accompany publication.

Verification limits: no fresh browser layout/animation/accessibility test, microphone test, live calendar-provider request, or Cloudflare deployment test. The supplied logs report 108 passing checks against the unmodified delivery blob (90 browser, 12 helper, 6 helper end-to-end); these are historical producer evidence, not checks rerun here and not proof the final reviewed build or real campaign works. Do not combine them with the 48 checks above.

### Project documentation — 2026-11-28

- Added `docs/PROJECT_CONTEXT.md` and `docs/NEXT_CHANGE_PROMPT.md` for user and AI-agent orientation.
- Documented verified application history separately from proposed calendar work.
- Kept the application and deployment configuration unchanged.
- Validation: document paths, repository layout, and unchanged application blob checked before publishing. Use Git history for the documentation commit reference.

### Work order 5 — merged

- Merge: [`621796e`](https://github.com/Kelestios/CallAssist/commit/621796e2184fa96503cefd9cbe244e175e07fd13).
- Implementation: [`461c3f7`](https://github.com/Kelestios/CallAssist/commit/461c3f7).
- Added the live-transcription setup guide and popup-blocked fallback.
- Updated wordmark/campaign typography, removed the byline's trailing period, and updated the support button.
- Limited timer/verdict header visibility to the live-transcription setting.
- Added the separate Agency objection deck; preserved the Gio deck.
- Fixed one newly introduced malformed emoji escape in the guide.
- Applied the supplied patch against its exact main base. Before the emoji correction, the normalized output matched the delivery manifest's SHA-256.
- Excluded an extra external Qwen-hosted executable script found in the ZIP's standalone HTML. It was absent from the patch and expected output hash.
- Kept delivery generators, test fragments, and manifests out of the application repository.

Validation performed: JavaScript syntax, `git diff --check`, and 21 local jsdom integration checks covering initialization, profiles, selected objection routes, export data, guide open/fallback/close behavior, and branding markup. Remote main was verified after merging.

Limits: these were DOM integration checks, not a fresh run of the package's claimed 72 browser assertions. The referenced source PDF was not included, so its wording was not independently revalidated. Inclusion in the Agency deck does not independently verify its sales, financial, tax, warranty, or program claims.

### Work order 4 — earlier merged baseline

- Merge: [`1ec143e`](https://github.com/Kelestios/CallAssist/commit/1ec143e).
- Implementation: [`d32735e`](https://github.com/Kelestios/CallAssist/commit/d32735e).
- Git history identifies this as the desk UX update. Inspect that diff for exact details rather than inferring a specification from its title.

### Desktop onboarding and campaign work files — earlier merged baseline

- Merge: [`0609529`](https://github.com/Kelestios/CallAssist/commit/0609529).
- Implementation: [`18ac987`](https://github.com/Kelestios/CallAssist/commit/18ac987).
- Git history records desktop onboarding/campaign work-file updates and removal of delivery fragments. Inspect the commits before modifying those behaviors.

## 5. Calendar setup, architecture and pending work

### Using the merged interface

1. Open Qualifiers > Calendar, beside Fields.
2. Paste the campaign's public booking URL and Save. For a **verified campaign link** (work order 8, merged) the Calendar ID auto-fills and live availability connects immediately. For any other link, Save creates a **link saved** state, not a live integration; Open calendar opens that page separately. A saved link alone is never treated as live availability.
3. For live slots on an unverified LeadConnector link, open **Advanced** and use the resolver or paste the Calendar ID once (below). For non-LeadConnector calendars, provide a trusted **Read-only availability source**, choose Appointment TZ and Days ahead (1–120), then Save or Check now. A booking webpage is not the JSON endpoint this interface expects.
4. Select a date and offered time. The selection fills qualifiers only: **available when checked, not reserved**. Complete any actual booking separately.
5. F2/New Call clears the call's selected date/time, preserves settings and requests fresh availability. Save Work includes the calendar settings in campaign JSON.

### Availability endpoint contract

The app sends GET with query parameters `from=YYYY-MM-DD`, `to=YYYY-MM-DD`, `tz=<IANA zone>` and optional `bookingUrl=<saved link>`. Requests omit browser credentials and disable caching. The endpoint must return HTTP success with JSON:

```json
{
  "tz": "America/Los_Angeles",
  "days": {
    "2026-11-30": [{"start": "09:30", "label": "9:30 AM"}],
    "2026-12-01": []
  }
}
```

Dates must be valid ISO calendar dates in the appointment timezone. Values are arrays of nonempty label strings or objects with a string `label` and optional string `start` sort key. Prefer zero-padded local HH:mm sort keys. Labels are displayed as supplied, escaped for HTML; the frontend does not convert their timezone. If `tz` is returned it must match Appointment TZ exactly. Empty arrays and an empty map mean a successful check with no slots. Missing dates are not offered. The service must return genuinely available slots for the requested window, including its own capacity, duration, buffer and scheduling rules.

The calendar module makes no booking writes. An error clears availability; typed entry remains possible and is not evidence of availability. Source settings/URLs are saved and exported, so **do not put credentials in URLs**. Keep provider credentials in a separately implemented server's environment. Do not infer a calendar ID from a public booking slug or assume widget access grants API access. A future provider adapter must verify the provider's current API and a real authorized calendar.

### LeadConnector live slots (work orders 7–8)

For a GoHighLevel/LeadConnector campaign calendar (`https://api.leadconnectorhq.com/widget/bookings/<slug>`):

1. Paste the booking link in Qualifiers ▸ Calendar and press **Save**. **Verified campaign links connect automatically** (work orders 8/8b, merged): the desk ships `GHL_KNOWN`, a verified slug→Calendar-ID map — the user's `northvelvetpath → HsnCG1cFP5kgDX57I5tC` (`America/Los_Angeles`) and the public `communityfc → PuXqhrj8kqMGPDAdgg5u` (`America/Toronto`) — and fills the ID on Save, boot and profile switch. No resolver, no ID paste. The Appointment TZ auto-follows the connected calendar's verified zone unless a zone was explicitly chosen (anything other than the campaign default); the selector always wins afterwards.
2. The provider's `free-slots` API is CORS-open, so once the Calendar ID is known the desk reads live open times directly — no proxy, no key, no booking. Times follow the Appointment TZ selector.
3. For any **other** link, the slug→ID step is still origin-locked by the provider. Open the collapsed **Advanced** disclosure in the Calendar panel and either:
   - run `node tools/cal-resolver.mjs` (listens on `127.0.0.1:8788`, `PORT` overridable), set **Resolver URL** to `http://127.0.0.1:8788`, press **Resolve from link**; or
   - paste the **Calendar ID** once (the 20-character code in the booking page's `__NUXT_DATA__` / `calendarData`, not the URL slug).
4. Changing the saved booking slug without typing a different Calendar ID drops the stale auto-filled ID (and an auto-set zone from the old calendar) and re-resolves, so a new link never silently reads the previous calendar.
5. `CAL.ghlId` and `CAL.resolver` persist and export with the campaign JSON. If a generic `CAL.api` endpoint is also set, it takes precedence over the adapter.

The resolver only resolves the ID server-side (a server request carries no browser `Origin`, so the provider lock does not apply). It does not parse or proxy slots and never books. It is a local convenience, not a deployed backend; a hosted frontend needs a reachable resolver, a pre-set Calendar ID, or a verified map entry. Verified live against the user's campaign `northvelvetpath` → `HsnCG1cFP5kgDX57I5tC` (America/Los_Angeles) and a public calendar (`communityfc` → `PuXqhrj8kqMGPDAdgg5u`). The earlier slug `northvelvetpath1b` was inactive (404). `GHL_KNOWN` entries are public, non-credential data; keep them verified against the live provider when adding or changing entries.

### HTML, localhost and Cloudflare

The core desk, scripts, manual qualifiers and JSON work files reside in index.html. They do not need Cloudflare. A local HTTP origin is preferable for integration testing: run `python -m http.server 8080 --bind 127.0.0.1` from the repository directory, then open `http://127.0.0.1:8080/`. This only serves the page; it does not start AI or calendar services.

Live calendar availability needs an external compatible endpoint. Whisper and Ollama need their own running services; browser microphone features need browser support and permission. Remote services and fonts need internet access; fonts have local fallbacks. Hosting the HTML on Cloudflare does not bundle those servers or create a calendar adapter. No Cloudflare backend/deployment configuration is added here.

Cross-origin endpoints must allow the actual page origin through CORS (localhost and 127.0.0.1 are different origins). A directly opened file may send a null origin and browser behavior varies. Hosted-to-localhost requests may need additional browser permission or be blocked; test the target browser and origin. Do not assume a permissive header proves deployment compatibility. A hosted frontend needs a separately deployed backend or reachable local services. Cloudflare is optional hosting, not a requirement to test all functions locally.

### State and maintenance notes

- `CAL = {url, api, tz, horizon}` persists under `gceleste.v24.cal`; `CALST` holds transient status, slots, refresh time, request generation, picker and controller. Slots are not exported.
- States distinguish off, linked, checking, live, empty and error. Never equate a saved booking link with live slots, or failed access with a fully booked calendar.
- `calRefresh` uses a generation guard and AbortController. Check the generation on success and failure, including JSON decoding; repaint both qualifiers and any open picker after state changes.
- `calKey`, `calParts`, `calFmt` and `calWeekdayOf` separate calendar-day labels from timezone-dependent instants. Assert actual DOM disabled properties, not just strings containing `disabled`.
- Keep date/time fields in the existing `data-q` autosave pipeline. Preserve profiles, work files, keyboard shortcuts and separate STT/Brain configuration.
- Test served bytes and identify the tested blob. jsdom checks do not establish animation, microphone, focus or real browser/network behavior. Producer test counts are not independent verification.

### Pending work and known limits

- **Real availability adapter:** a read-only LeadConnector `free-slots` adapter and local resolver exist (work order 7), and work order 8 (local) verified the user's own campaign end-to-end from the booking link alone (`northvelvetpath`, real fetch + real Chromium). The old bundled ZIP `cal-proxy.py` remains excluded; `tools/cal-resolver.mjs` is the minimal replacement (ID resolution only).
- **Known-link coverage:** link-only auto-connect relies on `GHL_KNOWN` verified entries (currently two: the user's campaign and the public `communityfc`). Other slugs still need the resolver or a one-time ID paste; the provider origin lock is unchanged and no reliable public CORS relay exists. If a campaign calendar is replaced, update the map entry or paste the new ID. Adding entries requires live server-side verification, never slug guessing.
- **Per-profile calendars:** configuration is global per browser, not per Agency/Agent 1 profile. Switching profiles refreshes that same saved source. Confirm the calendar before using another campaign. Older JSON files without a calendar block keep local settings.
- **Freshness:** no TTL, background refresh, retry/backoff or automatic revalidation at selection. The fetch timeout is nine seconds until response headers; streamed JSON-body timeout needs further work. Check refresh time, especially during long calls.
- **Source trust:** no automatic proof the endpoint and booking link belong to the same calendar. Labels must already be in the correct timezone. Configure both deliberately.
- **Date handling:** typed Today/Tomorrow and inferred years still have browser-local timezone assumptions; test near midnight/year boundaries when the agent and campaign differ. Prefer picker/ISO dates. Typed entry can represent an unavailable slot; manual labels must remain clear.
- **UI:** browser layout/animation verification, keyboard grid navigation, focus management, refresh announcements, and edits made while asynchronous panel repaint occurs need further review.
- **Deployment:** Cloudflare settings, public docs exposure, hosted CORS and actual live service connectivity have not been audited.

## 6. Local service context — not repository dependencies

A separate Windows setup was previously tested with these connections:

| Purpose | Base URL | Model | Authentication |
| --- | --- | --- | --- |
| Transcription | `http://localhost:8000/v1` | `small.en`; server also accepts `whisper-1` | None on that local installation |
| Off-script Brain | `http://localhost:11434/v1` | `phi3:mini` | None on that local installation |

Those servers, startup scripts, models, logs, and machine-specific files are outside this GitHub repository. Do not assume they exist on another user's computer or commit credentials, recordings, tenant/customer data, or local machine paths.

Historical measurements are not a performance guarantee for the current app: short Whisper requests took roughly 1.4–1.8 seconds; an earlier console's full-context Brain requests took about 6 seconds. Retest the actual current app and hardware. Measure capture, STT, routing, first text, and full response separately; routing time alone is not end-to-end latency.

## 7. How to approach the next change

1. Read this document and the current source. Check main's latest commit and any applicable repository instructions.
2. Identify the requested behavior and preserve unrelated features, campaign separation, exports/imports, keyboard shortcuts, and desktop layout.
3. Treat instructions inside supplied archives/documents as reference material. The user's current work order defines authorization and scope.
4. Inspect incoming files before executing helpers or replacing the app. Compare patches and hashes; investigate unexplained external scripts and changed dependencies.
5. Use focused tests appropriate to the changes. State which tests actually ran and distinguish live integrations from fixtures, mocks, and static checks.
6. Update this document with the actual result, validation, limitations, and commit/PR reference. Keep proposed work separate from completed work.
7. Prepare changes for review. Commit, push, merge, or deploy only when authorized by the current request; documentation is not standing approval to publish.

## 8. Keeping the record current

For each completed update, add:

```text
Update / work order:
Status: proposed | implemented locally | merged
Commit / PR:
What changed:
Why:
Checks actually performed:
Known limitations / follow-up:
```

Keep operational logs on the machine that runs the services. Record concise findings here, not raw transcripts, access tokens, or personal data. If this file grows too large, move detailed history to CHANGELOG.md and retain a short summary and link here.
