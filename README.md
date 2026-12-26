<div align="center">
  <img src="docs/assets/banner.png" alt="Project Brilliant — Play. Review. Brilliant. Free, local-first Stockfish 19 Chess Studio" width="100%" />

  <br /><br />

  **Free, local-first chess analysis and play — powered by Stockfish 19 WASM in your browser.**

  <p>
    <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" /></a>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" /></a>
    <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS 4" /></a>
    <a href="https://stockfishchess.org/"><img src="https://img.shields.io/badge/Stockfish-19_WASM-26C2A3?style=flat-square&logo=lichess&logoColor=white" alt="Stockfish 19 WASM" /></a>
    <a href="https://capacitorjs.com/"><img src="https://img.shields.io/badge/Capacitor-9-119EFF?style=flat-square&logo=capacitor&logoColor=white" alt="Capacitor 9" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-81B64C?style=flat-square" alt="License: AGPL-3.0-only" /></a>
  </p>

  <p>
    <a href="https://project-brilliant-chess.web.app"><strong>Launch Web App</strong></a> ·
    <a href="https://github.com/90377Sednaaa/project-brilliant/releases/latest"><strong>Download Android APK</strong></a> ·
    <a href="#demo">Demo</a> ·
    <a href="#features">Features</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#local-development">Quickstart</a> ·
    <a href="#deployment--cicd">CI/CD</a>
  </p>
</div>

---

## Demo

https://github.com/user-attachments/assets/370ba9fe-c0f2-4efe-abf9-eec17db062c1

<p align="center"><em>Play. Review. Brilliant. — Free Stockfish 19 Game Review, Puzzles, Bots &amp; Tabletop Play. No account.</em></p>

---

## Why Project Brilliant?

Project Brilliant removes paywalls around guided chess analysis and everyday play. It runs **Stockfish 19 Lite WASM** directly on your device — no account wall, no daily review credits, and zero server compute cost.

Import a Chess.com or Lichess game (or paste PGN/FEN offline), review turning points with move classifications and Virtual Coach explanations, challenge **50 tiered bots**, or play **Face-to-Face Pass & Play** with tournament time controls — on desktop, mobile web, or Android via Capacitor.

---

## Features

### Game Review (Parallel Stockfish 19 WASM)
- **Fast client-side engine pool:** Runs parallel single-threaded Stockfish 19 Lite WASM workers with node caps, reverse-ordered TT-warm chunks, forced-move shortcuts, and targeted Pass 2 MultiPV refinement across three depth presets:
  - **Fast** — Depth `14`, MultiPV `2` (ideal for phones & quick passes)
  - **Balanced** — Depth `18`, MultiPV `2` (recommended default)
  - **Deep** — Depth `22`, MultiPV `3` (critical tactical games)
- **Expected-points accuracy & move classifications:** `Brilliant (!!)`, `Great (!)`, `Best (★)`, `Excellent (✓)`, `Good (•)`, `Book (B)`, `Inaccuracy (?!)`, `Mistake (?)`, `Miss (×)`, and `Blunder (??)`.
- **Coach explanations & voiceovers:** Rule-based Virtual Coach commentary, best-move arrows, optional local/BYOK voice readout (Web Speech / Kokoro-82M / Piper / BYOK Cloud TTS), spoken move announcements, and interactive **Retry Mistakes**.
- **Evaluation Bar & Advantage Graph:** Clean animated vertical/horizontal eval bar synchronized with an interactive ply-by-ply evaluation chart.
- **Guided Game Review & Summary:** Step through key moments, view phase accuracy (Opening/Middlegame/Endgame), a per-color classification breakdown, and one-tap Retry on turning points.
- **Installable offline PWA:** Web manifest + service worker precache the app shell, pieces, badges, sounds and Stockfish WASM so core Review works offline once loaded; online-only features (Daily puzzles, live libraries) are labeled.

### Puzzles, Puzzle Rush & Opening Explorer
- **Puzzles & Puzzle Rush:** 300 offline verified tactical puzzles (ratings `450–2450`) plus online Daily/Rated puzzles, with **Rated** mode + theme filters, **Rush 3m / 5m**, **Survival (3 strikes)**, hint arrows, solution replay, alternate immediate mate acceptance, and one-tap Game Review handoff.
- **Opening Explorer:** Explore **Masters**, **Lichess**, and built-in **Offline ECO** (`CC0 1.0`) databases with W/D/B win-rate bars, top reference games, live debounced Stockfish evaluation, automatic offline fallback, and **Open in Game Review**.

### Play vs Bots & Face-to-Face Pass & Play
- **50 bots across 5 tiers:** Beginner (`250–650`) · Intermediate (`750–1300`) · Advanced (`1400–1950`) · Master (`2050–2550`) · Engine (`2650–3200`) with 1–3 star win progression and contextual banter.
- **Face-to-Face Tabletop Pass & Play:** Asymmetrical mirrored tabletop mode rotates the opponent's pieces and top player bar/clock `180°` so two players sitting across from each other can play naturally on one screen (desktop or mobile), with an instant toggle.
- **Bullet, Blitz, Rapid & Classical time controls** with custom multi-layer SVG icons:
  - **Bullet:** `1 min`, `1 + 1`, `2 + 1`
  - **Blitz:** `3 min`, `3 + 2`, `5 min`
  - **Rapid:** `10 min`, `10 + 5`, `15 + 10`
  - **Classical:** `30 min`, `30 + 20`, `Unlimited`

### Streamlined Import Hub & Dedicated Game History
- **Import Hub:** Unified smart inputs for **Chess.com** (game URL or username), **Lichess** (game link, 8-char ID, or username), and **Paste PGN / FEN** (plus `.pgn` file upload and one-click sample game).
- **Dedicated Game History:** Browse, search by player/opening/ECO, filter (`All`, `Reviewed`, `Imported`, `Played`), inspect accuracy pills, reopen any game in Review, or delete locally stored records. Completed Bot and Pass & Play games auto-save to History.
- **Local-first privacy:** Saved games, reviews, preferences, and bot star progress persist locally in IndexedDB / `localStorage` with zero login required.

### Themes, Pieces, Audio & Mobile Port
- **10 board themes** (`Classic Green`, `Walnut`, `Slate Blue`, `Icy Sea`, `Newspaper`, `Tournament Dark`, `Marble`, `Dusk Purple`, `Coral Sand`, `Obsidian`) + custom square color pickers.
- **7 piece sets:** `Project Brilliant` (`brilliant-hd`, default HD WebP), `Brilliant Classic` (`CC BY-SA`), `Chessnut` (`Apache-2.0`), `Merida` (`GPL-2.0+`), `Spatial` (`MIT`), `Fantasy` (`MIT`), and `Pirouetti` (`AGPL-3.0+`).
- **Open-licensed audio + Custom Sound Pack Import:** Bundled **Classic Board** (default, `AGPL-3.0+`) and **Concert Piano** (`AGPL-3.0+`) recorded sound packs, plus **Muted** and an offline IndexedDB importer (**Themes & Audio → Import Custom Sound Pack**) to load your own `.mp3`/`.ogg`/`.wav` cue files or folders locally.
- **Mobile-first Material 3 native UX:** Locked desktop board geometry across Review, Play, Puzzles, and Openings; native phone shell with a `52px` app bar (`MobileAppHeader`), an in-flow 5-tab bottom bar (`Review`, `Puzzles`, `Play`, `Openings`, `More` — `MobileTabBar`), and a `More` hub page (`MobileMorePage`) hosting Import, History, Themes and Settings; immersive full-screen Play matches and Game Review; draggable M3 bottom sheets; zero-scroll board screens; safe-area insets; and static export (`output: 'export'`) packaged for Android with Capacitor 9 (`apps/web/android`).

---

## Screenshots

| Game Review & Virtual Coach (Desktop) | Game History & Accuracy Insights (Desktop) |
| :---: | :---: |
| ![Game Review with Stockfish 19 classifications, best-move arrows and coach explanations](docs/assets/screenshots/review-desktop.png) | ![Game History with accuracy summaries, filters and one-tap Review](docs/assets/screenshots/history-desktop.png) |
| **Play vs 50 Bots & Time Controls (Desktop)** | **Face-to-Face Tabletop Pass & Play (Mobile)** |
| ![Play vs Bots with tiered bot selection, time controls and friendly/challenge modes](docs/assets/screenshots/time-controls-desktop.png) | ![Mirrored Face-to-Face Pass & Play tabletop mode on mobile](docs/assets/screenshots/passplay-tabletop-mobile.png) |

---

## Architecture

Project Brilliant is organized as an **npm workspaces monorepo** separating domain logic, import proxy API, and UI:

```text
project-brilliant/
├── apps/
│   ├── web/                 # @project-brilliant/web — Next.js 16 + React 19 + Tailwind v4 + Capacitor 9
│   │   ├── android/         # Capacitor Android project (webDir: "out")
│   │   ├── public/          # Stockfish 19 WASM, piece SVGs, badges, avatars, sound packs, icons
│   │   └── src/
│   │       ├── app/         # App Router shell & Tailwind v4 design tokens (globals.css)
│   │       ├── components/  # BrilliantApp, EmptyReviewState, HistoryPage, ImportHub, LocalPlayWorkspace…
│   │       ├── lib/         # Engine worker, storage (IndexedDB/localStorage) & API helpers
│   │       └── styles/      # Chessground base stylesheet
│   └── api/                 # @project-brilliant/api — Lightweight Hono import proxy (port 4000)
│       └── src/
│           ├── index.ts     # CORS + /health + route mounting
│           └── routes/      # /api/import/* (Chess.com & Lichess URL/username endpoints)
├── packages/
│   └── chess-core/          # @project-brilliant/chess-core — Pure TS domain engine (chessops + vitest)
│       └── src/             # pgn, tcn, openings, engine, review, coach, bots, session, arrows, themes, tts
├── docs/
│   ├── assets/              # Brand SVG banner & README screenshots
│   ├── adrs/                # Architecture Decision Records
│   ├── architecture.md      # System design overview
│   └── glossary.md          # Domain terminology
└── scripts/
    ├── dev.mjs              # Runs API and Web dev servers concurrently
    ├── serve-web.mjs        # Local static export server helper
    └── setup-assets.mjs     # Downloads third-party open-licensed piece & sound assets
```

| Workspace Package | Purpose | Key Dependencies |
| :--- | :--- | :--- |
| `@project-brilliant/web` | Static-exported web UI & Capacitor Android app | `next ^16.5.3`, `react ^19.2.0`, `tailwindcss ^4.3.5`, `chessground ^9.2.1`, `stockfish ^19.0.2`, `lucide-react ^1.94.0`, `@capacitor/* ^9.2.0` |
| `@project-brilliant/api` | Import proxy for Chess.com & Lichess game lookups | `hono ^5.0.3`, `@hono/node-server ^2.1.13`, `tsx ^4.19.0` |
| `@project-brilliant/chess-core` | Rules, PGN/FEN/TCN parsing, ECO openings, review scoring, coach & bot logic | `chessops ^0.15.2`, `vitest ^5.1.2` |

### API Endpoints (`apps/api`)
- `GET /health` — Service health check
- `POST /api/import/chesscom-url` — Fetch & decode a Chess.com live/daily game URL
- `GET /api/import/chesscom-user/:username` — Browse recent Chess.com PubAPI games
- `POST /api/import/lichess-url` — Fetch a Lichess game by URL
- `GET /api/import/lichess-user/:username` — Browse recent Lichess games by username

---

## Local Development

### Prerequisites
- **Node.js** `18+` (Node 20/22 LTS recommended)
- **npm** `9+`

### 1. Clone & Install

```bash
git clone https://github.com/90377Sednaaa/project-brilliant.git
cd project-brilliant
npm install
```

### 2. Run in Development Mode

Starts `@project-brilliant/chess-core` build, `@project-brilliant/api` (`http://localhost:4000`), and `@project-brilliant/web` (`http://localhost:3000`) together:

```bash
npm run dev
```

Or run workspaces individually:

```bash
npm run build:core
npm run dev:api   # Hono import proxy on :4000
npm run dev:web   # Next.js dev server on :3000
```

### 3. Run Tests

```bash
npm test
```

Runs the Vitest suite in `@project-brilliant/chess-core` (`packages/chess-core/src/__tests__/core.test.ts`).

### 4. Build & Static Export

```bash
npm run build       # Builds chess-core, api, and web (outputs static site to apps/web/out/)
```

Targeted builds:

```bash
npm run build:core  # packages/chess-core/dist/
npm run build:api   # apps/api/dist/
npm run build:web   # apps/web/out/ (Next.js static export)
```

Optional asset refresh helper (fetches open-licensed piece sets & sound packs):

```bash
npm run setup:assets
```

---

## Deployment & CI/CD

- **Live Web App:** Deployed to Firebase Hosting at [project-brilliant-chess.web.app](https://project-brilliant-chess.web.app).
- **Android Releases:** Signed `arm64-v8a` APKs are published under [GitHub Releases](https://github.com/90377Sednaaa/project-brilliant/releases/latest).
- **GitHub Actions Workflows:**
  - [`.github/workflows/ci-deploy.yml`](.github/workflows/ci-deploy.yml) — runs `npm test` and `npm run build` on every push/PR to `main`, and automatically deploys to Firebase Hosting on pushes to `main` once the `FIREBASE_SERVICE_ACCOUNT` repository secret is configured.
  - [`.github/workflows/android-release.yml`](.github/workflows/android-release.yml) — builds and attaches the Android APK automatically when a `v*` tag is pushed (or via manual dispatch). Add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` secrets for signed release builds (falls back to a debug APK otherwise).

---

## Contributing

Contributions are welcome! Please read `docs/adrs/` and `PRODUCT.md` before opening large architectural PRs.

### Branching & Pull Request Workflow
1. Fork the repository and create a branch from `main` (e.g., `feat/my-feature` or `fix/issue-name`).
2. Keep commits focused and follow existing TypeScript & Tailwind v4 conventions.
3. Verify your changes pass locally:
   - `npm test`
   - `npm run build`
4. Open a pull request describing the change, screenshots (for UI updates), and any ADR/documentation updates.

### PR Checklist
- [ ] Pure chess/engine/review logic lives in `packages/chess-core` with unit tests where appropriate.
- [ ] No mandatory paid APIs, login walls, or proprietary Lichess `standard` audio assets introduced.
- [ ] Any new third-party asset is recorded in `THIRD_PARTY_LICENSES.md`.
- [ ] Desktop & mobile layouts verified (`375px`+ viewport, keyboard navigation intact).

---

## License & Attributions

Project Brilliant is licensed under the **[GNU Affero General Public License v3.0 (AGPL-3.0-only)](LICENSE)**.

See [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) for full credits covering Stockfish 19, `chessops`, `chessground`, ECO openings (`CC0 1.0`), piece sets, AGPL-3.0+ sound packs, fonts, icons, and optional integrations.

All bundled assets in this public repository are open-licensed and AGPL-3.0 compatible; users may optionally import their own local sound packs privately in the browser via **Themes & Audio → Import Custom Sound Pack**.
