<div align="center">
  <img src="docs/assets/banner.png" alt="Project Brilliant — Play. Review. Brilliant. Free, local-first Stockfish 19 Chess Studio" width="100%" />

  <br /><br />

  <h1>♔ Project Brilliant</h1>
  <p><strong><em>Play. Review. Brilliant.</em></strong><br />
  Free, open-source, local-first chess studio — powered by <strong>Stockfish 19 WASM</strong> in your browser and on Android.</p>

  <p>
    <a href="https://project-brilliant-chess.web.app"><img src="https://img.shields.io/badge/Live_App-Firebase_Hosting-81B64C?style=for-the-badge&logo=firebase&logoColor=white" alt="Launch Web App" /></a>
    <a href="https://github.com/90377Sednaaa/project-brilliant/releases/latest"><img src="https://img.shields.io/badge/Android_APK-v0.4.9-27C6BB?style=for-the-badge&logo=android&logoColor=white" alt="Download Android APK" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-3B3833?style=for-the-badge" alt="AGPL-3.0-only" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Stockfish-19_WASM-26C2A3?style=flat-square&logo=lichess&logoColor=white" alt="Stockfish 19 WASM" />
    <img src="https://img.shields.io/badge/WebRTC-PeerJS_P2P-E5A349?style=flat-square" alt="WebRTC P2P" />
    <img src="https://img.shields.io/badge/Capacitor-9-119EFF?style=flat-square&logo=capacitor&logoColor=white" alt="Capacitor 9" />
  </p>

  <p>
    <a href="#-match-card">Highlights</a> ·
    <a href="#-gallery">Screenshots</a> ·
    <a href="#-features">Features</a> ·
    <a href="#-architecture">Architecture</a> ·
    <a href="#-local-development">Quickstart</a> ·
    <a href="#-deployment--cicd">CI/CD</a> ·
    <a href="CHANGELOG.md">Changelog</a>
  </p>

  <br />

  <table>
    <tr>
      <td align="center" width="16%"><strong>♔ 50</strong><br /><sub>Opening Lessons</sub></td>
      <td align="center" width="16%"><strong>⚔ 500</strong><br /><sub>Real-Game Challenges</sub></td>
      <td align="center" width="16%"><strong>♕ 50</strong><br /><sub>Tiered Bots</sub></td>
      <td align="center" width="16%"><strong>♖ P2P</strong><br /><sub>Play a Friend</sub></td>
      <td align="center" width="16%"><strong>♗ 10</strong><br /><sub>Board Themes</sub></td>
      <td align="center" width="16%"><strong>♘ SF 19</strong><br /><sub>Local WASM</sub></td>
    </tr>
  </table>
</div>

---

## ♙ Demo

https://github.com/user-attachments/assets/370ba9fe-c0f2-4efe-abf9-eec17db062c1

<p align="center"><em>Zero account walls. Zero daily review caps. Zero server compute bill.</em></p>

---

## ♚ Match Card

> **1. e4 — Why Project Brilliant?**  
> Great chess improvement shouldn't sit behind a subscription. Project Brilliant runs **Stockfish 19 Lite WASM** directly on your device so you can review unlimited games, train **50 openings & 500 real-game challenges**, challenge **50 tiered bots**, play **friends online via room code or link**, or flip the phone for **Face-to-Face Tabletop Pass & Play**.

---

## ♛ Gallery

| Game Review & Virtual Coach | Play vs 50 Bots |
| :---: | :---: |
| ![Game Review with Brilliant HD pieces, Stockfish eval bar, and Virtual Coach](docs/assets/screenshots/review-desktop.png) | ![Play vs Bots redesigned sidebar with tiered roster, options drawer, and color tiles](docs/assets/screenshots/play-bots-desktop.png) |
| **Play a Friend (Room Code & Link P2P)** | **50 Opening Lessons & Gambits** |
| ![Play a Friend peer-to-peer lobby with username, room tabs, colors, and time controls](docs/assets/screenshots/play-friend-desktop.png) | ![Opening Guide showing 50 lessons, 500 challenges, search bar, and Gambits filter](docs/assets/screenshots/openings-desktop.png) |
| **Real-Game Opening Challenges (500)** | **Puzzles, Rush & Survival** |
| ![Sicilian Dragon real-game Mate in 2 challenge with live Stockfish -M2 evaluation](docs/assets/screenshots/openings-challenge-desktop.png) | ![Puzzles workspace with clean hierarchy and one-tap Hint, Reveal, and Review](docs/assets/screenshots/puzzles-desktop.png) |

| Openings on Mobile (`390px`) | Face-to-Face Tabletop Pass & Play (`390px`) |
| :---: | :---: |
| <img src="docs/assets/screenshots/openings-mobile.png" alt="Mobile Opening Guide with 50 lessons and 500 challenges" width="280" /> | <img src="docs/assets/screenshots/passplay-tabletop-mobile.png" alt="Mirrored Face-to-Face Tabletop Pass and Play on mobile" width="280" /> |

---

## ♜ Features

### ♔ Game Review (Parallel Stockfish 19 WASM)
- **Local multi-worker engine pool:** Runs parallel Stockfish 19 Lite WASM workers with node caps, TT-warm reverse chunks, forced-move shortcuts, and Pass 2 MultiPV refinement.
- **Three analysis depths:** **Fast** (`Depth 14, MultiPV 2`) · **Balanced** (`Depth 18, MultiPV 2`) · **Deep** (`Depth 22, MultiPV 3`).
- **Expected-points move classifications:** `Brilliant (!!)`, `Great (!)`, `Best (★)`, `Excellent (✓)`, `Good (•)`, `Book (B)`, `Inaccuracy (?!)`, `Mistake (?)`, `Miss (×)`, and `Blunder (??)`.
- **Virtual Coach & audio:** Rule-based explanations, best-move arrows, optional voiceovers (Web Speech / Kokoro-82M / Piper / BYOK Cloud TTS), spoken moves, interactive **Retry Mistakes**, eval bar, and advantage graph.

### ♗ Opening Guide (50 Lessons · 500 Real-Game Challenges) & Live Explorer
- **50 curated lessons** (**37 Openings + 13 Gambits** — including *Alien Gambit*, *Fried Liver*, *Stafford*, *Englund*, *Evans*, *King's Gambit*, *Sicilian Dragon*, *Najdorf*, *Catalan*, *Nimzo-Indian*, *Grünfeld*, *Caro-Kann*, *London*, and more) with **Learn**, **Practice**, and **Challenge** modes.
- **500 offline challenges (`10` per opening):**
  - **100 handcrafted coach scenarios** branching into real opponent blunders, traps, and critical breaks with **Game Scenario**, **Typical Continuation**, and **Avoid** breakdowns.
  - **400 unique Stockfish-verified real-game puzzles** bundled offline (`89.8 KB`) from `Lichess/chess-puzzles` (`OpeningTags`), tagged with motif (`Mate in 2`, `Fork`, `Pin`, `Skewer`, `Discovery`, etc.) and approximate rating (`~rating`).
- **Instant search & filtering:** Filter by **All / White / Black**, **All / Openings / Gambits**, or search by name, ECO, or idea.
- **Opening Explorer:** Live **Masters**, **Lichess** (with automatic Masters fallback when unauthenticated), and **Offline ECO** (`CC0 1.0`) databases with W/D/L bars, reference games, debounced Stockfish eval, and one-click **Review** handoff.

### ♕ Play a Friend (WebRTC P2P Room Code & Link)
- **Works on static hosting & Android:** Powered by **PeerJS WebRTC DataChannels** — no backend server, no login, zero hosting cost.
- **Room codes & invite links:** Host generates an unambiguous 6-character code (e.g. `42ELXC`) and share link (`/#play?room=42ELXC`). Opening the link jumps straight to **Join Room** with the code pre-filled.
- **Usernames & full match controls:** Persistent username (`pb_player_username_v1`), White / Random / Black color tiles, 6 quick time controls (`1 min`, `3+2`, `5 min`, `10 min`, `15+10`, `No Timer`), synchronized clocks, draw offers, resign confirmation, live color-swapping rematch, **Game Review**, and auto-save to History.
- *Note:* Direct P2P works on most home, Wi-Fi, and mobile networks; rare strict corporate/school symmetric NATs may block direct WebRTC without a TURN relay.

### ♘ Play vs 50 Bots & Face-to-Face Tabletop Pass & Play
- **50 bots across 5 tiers:** Beginner (`250–650`) · Intermediate (`750–1300`) · Advanced (`1400–1950`) · Master (`2050–2550`) · Engine (`2650–3200`) with 1–3 star win progression, pause/continue resume, sliding Options drawer, and custom FEN support.
- **Face-to-Face Tabletop Pass & Play:** Rotates the opponent's pieces, player bar, and clock `180°` for two players sharing one screen.
- **Full time-control suite:** **Bullet** (`1 min`, `1+1`, `2+1`) · **Blitz** (`3 min`, `3+2`, `5 min`) · **Rapid** (`10 min`, `10+5`, `15+10`) · **Classical** (`30 min`, `30+20`, `Unlimited`).

### ♙ Puzzles, Streamlined Import & Themes
- **Puzzles:** 300 offline verified puzzles + online Daily/Rated Lichess puzzles, **Rush 3m / 5m**, **Survival (3 strikes)**, hint arrows, step-through solution replay, and Game Review handoff.
- **Import Hub & History:** Import via **Chess.com** (PubAPI username / URL proxy), **Lichess** (URL / username), **Paste PGN / FEN** (offline), or `.pgn` upload with dedicated searchable Game History.
- **Customization & Offline PWA:** **10 board themes**, **7 piece sets** (default HD WebP **`brilliant-hd`**), custom flat 2D navigation icons, bundled open-licensed sound packs + **Custom Sound Pack Importer**, installable PWA, minimalist **4-item hover-flyout desktop rail**, and **Android APK** (`v0.4.9`) with in-app **Check for update**.

---

## ♝ Architecture

```text
project-brilliant/
├── apps/
│   ├── web/                       # @project-brilliant/web — Next.js 16 + React 19 + Tailwind v4 + Capacitor 9
│   │   ├── android/               # Capacitor Android project (webDir: "out")
│   │   ├── public/                # Stockfish 19 WASM, HD WebP pieces, badges, avatars, sound packs, icons
│   │   └── src/
│   │       ├── app/               # App Router shell & Tailwind v4 tokens (globals.css)
│   │       ├── data/              # opening-challenges-pack.json (400 verified real-game opening puzzles)
│   │       ├── components/        # BrilliantApp, PlayFriendWorkspace, OpeningGuidePanel, BotPickerPanel…
│   │       └── lib/               # stockfish-engine, friend-room (PeerJS), opening-lessons, storage…
│   └── api/                       # @project-brilliant/api — Lightweight Hono import proxy (port 4000)
│       └── src/
│           ├── index.ts           # CORS + /health + route mounting
│           └── routes/            # /api/import/* (Chess.com & Lichess endpoints)
├── packages/
│   └── chess-core/                # @project-brilliant/chess-core — Pure TS domain engine (chessops + vitest)
│       └── src/                   # pgn, tcn, openings, engine, review, coach, bots, session, themes, tts
├── docs/
│   ├── assets/                    # Brand banner & README screenshots
│   ├── adrs/                      # Architecture Decision Records
│   ├── architecture.md            # System design overview
│   └── glossary.md                # Domain terminology
└── scripts/
    ├── dev.mjs                    # Runs API & Web dev servers concurrently
    ├── serve-web.mjs              # Local static export server helper
    └── setup-assets.mjs           # Fetches open-licensed piece & sound assets
```

| Workspace | Purpose | Key Stack |
| :--- | :--- | :--- |
| `@project-brilliant/web` | Static-exported web app & Capacitor Android shell | `next ^16.5.3`, `react ^19.2.0`, `tailwindcss ^4.3.5`, `chessground ^9.2.1`, `stockfish ^19.0.2`, `peerjs`, `lucide-react`, `@capacitor/* ^9.2.0` |
| `@project-brilliant/api` | Import proxy for Chess.com & Lichess lookups | `hono ^5.0.3`, `@hono/node-server ^2.1.13`, `tsx ^4.19.0` |
| `@project-brilliant/chess-core` | Pure rules, PGN/FEN/TCN, ECO openings, review & bot engine | `chessops ^0.15.2`, `vitest ^5.1.2` |

---

## ♞ Local Development

```bash
# 1. Clone & install
git clone https://github.com/90377Sednaaa/project-brilliant.git
cd project-brilliant
npm install

# 2. Run API (:4000) + Web (:3000) together
npm run dev

# 3. Verify tests & production static export
npm test      # 45/45 Vitest unit tests in chess-core
npm run build # Builds chess-core, api, and static web export (apps/web/out/)
```

---

## ♜ Deployment & CI/CD

- **Live Web App:** [project-brilliant-chess.web.app](https://project-brilliant-chess.web.app) (Firebase Hosting, static export).
- **Android APK:** [GitHub Releases](https://github.com/90377Sednaaa/project-brilliant/releases/latest) (signed `arm64-v8a` builds) · [Changelog](CHANGELOG.md).
- **Workflows:**
  - [`.github/workflows/ci-deploy.yml`](.github/workflows/ci-deploy.yml) — runs `npm test` + `npm run build` on push/PR to `main`, deploys to Firebase Hosting on push to `main` when `FIREBASE_SERVICE_ACCOUNT` is set.
  - [`.github/workflows/android-release.yml`](.github/workflows/android-release.yml) — builds and publishes the Android APK automatically on `v*` tags or manual dispatch.

---

## ♟ Contributing & License

Contributions are welcome! Fork from `main`, keep pure chess logic in `packages/chess-core`, ensure `npm test` and `npm run build` pass, and record new third-party assets in [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).

Project Brilliant is licensed under **[GNU Affero General Public License v3.0 (AGPL-3.0-only)](LICENSE)**.

<p align="center"><sub><code>1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O · 1-0</code></sub></p>
