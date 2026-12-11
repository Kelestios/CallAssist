# CallAssist

Single-file HTML call-assistance console for solar appointment setting. **`index.html` is the entire app** (markup + CSS + JS, no build step, no runtime dependencies). Live: <https://callassist.lililil.workers.dev> — Cloudflare Workers serves the app; `worker-api.js` + D1 power the calendar-opens scoreboard.

## Start here (agents & contributors)

1. **[docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md)** — the operating manual: feature inventory, code map (grep, don't read the whole file), pitfalls, test recipes, workflow rules. **Read this first.**
2. **[docs/CHANGELOG.md](docs/CHANGELOG.md)** — full verified per-work-order history, newest first. Open only for the feature you're touching.
3. **[docs/NEXT_CHANGE_PROMPT.md](docs/NEXT_CHANGE_PROMPT.md)** — reusable copy-paste prompt for the next change.

Reference: [docs/BOOKING_MAP.md](docs/BOOKING_MAP.md) (live-verified booking prefill keys) · [docs/WO24_GUIDE.md](docs/WO24_GUIDE.md) · [docs/WO38_OPERATIONS.md](docs/WO38_OPERATIONS.md).

## Local development

```bash
npm install
npm test        # 109 mocked jsdom/API checks (WO24 + WO38 + WO42 + WO43 suites)
npm run local   # static desk + /api over a local D1 shim (no secrets needed)
```

Real-browser acceptance suites live in `tests-live/` (wo24 / wo37 / wo38 / wo42 / wo43) — see manual §5 for recipes and harness traps.

## Ground rules

- The entry point is `index.html` — never rename it or create a duplicate app.
- No credentials, tokens or personal data in the app, docs or campaign JSON (this repo is public).
- `.assetsignore` publishes only `index.html` to the live site; docs are not served.
- Commit/push/merge/deploy only with explicit approval; never label local work as merged.
