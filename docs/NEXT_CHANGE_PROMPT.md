# Reusable CallAssist change prompt (optimized for credit efficiency)

Copy the text below into the next AI-agent task. Replace the requested-changes block and choose the publishing scope. The prompt is written so the agent reads the compact manual and greps the app instead of re-reading full history/source — the docs it points to carry the pitfalls, code map and test recipes.

---

Work on https://github.com/Kelestios/CallAssist using the latest `main` branch.

Read `/docs/PROJECT_CONTEXT.md` first — it is a compact operating manual: §3 code map + standard regression suite, §4 pitfalls, §5 test-harness recipes. Open `/docs/CHANGELOG.md` only for the history of the specific feature you're changing. Then grep `index.html` for the functions §3 names and read only those regions; don't read the whole file or re-derive known provider/harness facts.

The application is `/index.html` (single file, no build step). If I say "main.html," I mean this entry point — do not create a duplicate app or rename it.

Preserve all previous merged work and unrelated functionality: the separate Agency Script / Agent 1 decks, export/import shape, hotkeys, read-only calendar (no booking writes), and the browser-global company/settings/calendar model. Implement ONLY the changes below — not the pending backlog in §7.

CHANGES I WANT:
1. [First change]
2. [Second change]
3. [Constraints, expected behavior, or reference files/screenshots]

DELIVERABLES:
- Implement and test the changes: the affected surface + the standard regression suite (manual §3), using the harness recipes in §5 (known traps: intro overlay vs real mouse input, scrollIntoView, jsdom input events, #btnSaveWork by id).
- Distinguish real integration/browser tests from mocked tests; list anything unverified.
- Update the docs: full entry in CHANGELOG.md, one-line row in PROJECT_CONTEXT.md §9, and amend §2/§4/§7 if behavior, pitfalls or limits changed. Never label local work as merged.
- Provide a reviewable diff/patch; identify the tested revision and verify any authorized push against remote main.
- Summarize what works, what remains unresolved, and any configuration needed. No credentials in the app, docs, URLs or campaign JSON.

PUBLISHING:
Prepare locally first. Ask for my approval before pushing, merging, or deploying.
[Replace with "Push right away" (or similar) to pre-authorize a fast-forward push to main.]