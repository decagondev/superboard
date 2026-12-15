# Screenshots

Every screenshot in `docs/screenshots/` is produced by one repeatable tool, so the docs and the site can be refreshed in a single command whenever the UI changes.

```bash
pnpm shots:list                 # list every shot (id, slice, viewport, title)
pnpm shots                      # capture them all
pnpm shots --only task-drawer   # capture just one (comma-separate for several)
pnpm shots --no-build           # skip the build step when the app has not changed
```

**Before you run it:** stop `pnpm dev` (the tool needs port 5173 for itself) and make sure `.dev.vars` exists (copy `.dev.vars.example`; `BETTER_AUTH_URL` must be `http://localhost:5173`). Chrome or Edge must be installed; no browser is downloaded.

## What it does

1. Builds the app and serves the **production build** (not the dev server, whose React StrictMode opens extra live-sync sockets and shows a misleading "2 online") against a **throwaway database** in `.wrangler/state-shots`, so your own dev data is never touched. Pass `--no-build` to reuse the last build.
2. Seeds the demo workspace (`scripts/dev/seed.mjs`) anchored to the manifest's fixed `today`.
3. Drives your installed Chrome with the **browser clock frozen** to that day, a fixed viewport, dark theme and reduced motion, so due-date chips and relative times read the same every time.
4. Captures each shot until two consecutive frames are identical, and **keeps the existing file when the new capture is visually the same** (under 0.05% of pixels differ), so re-running does not churn git.
5. Writes `docs/screenshots/<id>.png` and `docs/screenshots/index.json` (id, file, title, caption, slice, viewport, theme), which the docs and the site read.

## The manifest

`scripts/screenshots/manifest.json` is the single source of truth. Each shot has an `id` (kebab-case), `title`, `caption`, the `slice` that introduced the feature, optional `viewport` (`desktop` 1440x900, `wide` 1680x960 for four-column boards, `tall` 1680x1500 for a whole task drawer, `laptop`, `tablet`, `mobile`), `theme`, `scale` (1 or 2), `as` (`ada` or `grace`), `auth: false` for logged-out pages, `clip` (a CSS selector to crop to) and a list of `steps`.

A step is an object with exactly one of these keys:

| Step | Meaning |
| :-- | :-- |
| `{ "goto": "/path" }` | navigate and wait for the network to settle |
| `{ "click": target }` / `{ "hover": target }` | act on an element |
| `{ "fill": { "target": target, "value": "text" } }` | type into a field |
| `{ "press": "Control+k" }` | press a key or chord |
| `{ "waitFor": target }` / `{ "wait": ms }` | wait for something to appear, or for a fixed time |
| `{ "scrollTo": target }` | scroll an element into view |
| `{ "dragHold": { "from": target, "to": target } }` / `{ "mouseUp": true }` | pick a card up and leave it hovering, so the shot shows a drag in progress |
| `{ "viewport": "mobile" }` | resize mid-shot |
| `{ "evaluate": "js" }` | run a snippet in the page |
| `{ "focus": target }` | move keyboard focus to an element (for focus-ring shots) |
| `{ "upload": { "target": target, "files": ["docs/ARCHITECTURE.md"] } }` | choose files in a file input |
| `{ "failRoute": { "pattern": "**/api/x", "status": 500 } }` | make matching network calls fail, to show error handling |
| `{ "fulfillRoute": { "pattern": "**/api/x", "json": {...} } }` | answer matching calls with a crafted payload |

A `target` is a CSS selector string, or `{ "role": "button", "name": "Save" }`, `{ "label": "Email" }`, `{ "placeholder": "..." }`, `{ "text": "..." }` or `{ "selector": ".x" }` (each accepts `nth` and `exact`).

**Companion windows.** A shot can carry `"companion": { "as": "grace", "setup": [steps], "act": [steps] }`: a second browser window signed in as the other demo user runs `setup`, the main window runs its own steps, then the companion runs `act` while the main window watches (used by `realtime-sync`). The companion must be a different user from `as`, and the shot needs a `then` list of steps to run afterwards.

The manifest is validated before anything starts: unknown ids, duplicate ids, missing captions and unknown step kinds are errors, and `--only` with a typo fails instead of silently capturing nothing.

## Adding a shot

1. Add an entry to `scripts/screenshots/manifest.json` with a caption that says what the reader should notice.
2. `pnpm shots --only your-id`, then open the PNG and check it.
3. Commit the PNG together with `index.json`.

## Troubleshooting

- **"Port 5173 is already serving an app"**: stop `pnpm dev`.
- **A shot times out waiting for text**: run `pnpm shots --keep-server`, open http://localhost:5173 in a browser, sign in with the demo account in `scripts/dev/seed.mjs`, and check what is really on screen.
- **Images differ slightly between machines**: fonts and sub-pixel layout vary by OS. Capture on one machine and commit the result; the comparison keeps files stable on that machine.
