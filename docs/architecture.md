# Project Brilliant — Master Architecture Blueprint

Synthesized from the `/grill-with-docs` design interview across [ADRs 0001–0019](adrs/README.md) and the [Domain Glossary](glossary.md).

---

## 1. Vision & Core Principles

- **Mission:** Deliver a Chess.com-class experience—unlimited Game Review, Bots, Puzzles, Interactive Lessons, Opening Explorer, Live Play, and Variants—completely free for everyone.
- **License & Baseline Cost:** Open-source under **GNU AGPL-3.0** ([ADR 0013](adrs/0013-agpl-3-open-source-license.md)), architected for a **$0/mo free-tier baseline** by offloading engine and optional neural compute to client devices ([ADR 0001](adrs/0001-open-source-free-tier-architecture.md)).
- **Local-First Experience:** Zero login wall; guest game reviews, preferences, bot progress, and local stats persist in `IndexedDB` / `localStorage` and work offline, with optional free accounts later for cloud sync and rated online play ([ADR 0012](adrs/0012-local-first-persistence-and-optional-sync.md)).
- **Visual Identity & IP Boundary:** Chess.com-familiar dark workspace shell (`#312e2b`), left navigation rail, Classic Green default board, move list with clock bars, classification summary pills, green primary CTAs, animated white-and-black **Evaluation Bar**, and **Brilliant Cyan (`#1baca6` / `#26c2a3`)** `!!` emblem—built with 100% original or open-licensed assets and crafted through the `impeccable` UI/UX workflow ([ADR 0003](adrs/0003-visual-identity-and-ip-boundary.md), [ADR 0009](adrs/0009-impeccable-ui-themes-and-real-acoustic-audio.md)).
- **Real Acoustic Audio:** Studio-recorded, openly licensed (CC0 / CC-BY / MIT) wooden chess foley audio for moves, captures, checks, castling, promotions, and game events—never AI-generated audio, synthetic WebAudio bleeps, or Lichess's proprietary `public/sound/standard` files ([ADR 0009](adrs/0009-impeccable-ui-themes-and-real-acoustic-audio.md)).
- **Opt-In Neural Voiceovers:** Instant zero-download OS/Web Speech TTS by default, optional user-downloaded local neural voices (**Kokoro-82M** ~80 MB or **Piper ONNX** ~20 MB cached in `IndexedDB`), and optional BYOK cloud TTS behind `TtsAdapter` ([ADR 0019](adrs/0019-optional-neural-tts-voiceovers.md)).

---

## 2. Monorepo Structure (`npm` Workspaces)

Per [ADR 0006](adrs/0006-single-codebase-web-and-mobile-stack.md) and [ADR 0015](adrs/0015-workspace-monorepo-and-api-layout.md):

```text
ProjectBrilliant/
├── docs/
│   ├── architecture.md
│   ├── glossary.md
│   └── adrs/ (0001–0019 + README.md)
├── packages/
│   └── chess-core/        # Pure TypeScript domain core (zero DOM deps, unit-tested)
│       ├── rules/         # chessops wrapper (Standard + Chess960 & Phase 4 variants)
│       ├── import/        # TCN decoder, PGN/FEN parser, Chess.com/Lichess normalizers
│       ├── openings/      # Compact offline ECO named-openings tree (~3,500 lines, <250 KB)
│       ├── engine/        # EngineAdapter contract, UCI parser, depth/MultiPV presets
│       ├── review/        # Win-probability accuracy, Move Classification, Virtual Coach
│       ├── session/       # GameSession & GameTransport (Local, Bot, WebSocket)
│       ├── bots/          # BotEngine contract (humanized Stockfish, books, Maia ONNX)
│       ├── tts/           # TtsAdapter contract (OS, Kokoro-82M, Piper, BYOK)
│       └── themes/        # Board theme, piece set, and token definitions
├── apps/
│   ├── web/               # Next.js + React + TypeScript + Tailwind (static-export ready)
│   │   ├── chessground/   # React bridge + move-badge overlay + Evaluation Bar
│   │   ├── workers/       # Stockfish NNUE Lite WASM worker (+ auto multi-thread upgrade)
│   │   ├── storage/       # IndexedDB/localStorage + optional TTS/Maia model cache manager
│   │   └── capacitor/     # iOS & Android app packaging (native Stockfish / OS TTS later)
└── apps/
    └── api/               # Lightweight Hono/Fastify TypeScript server (free-tier deployable)
        ├── proxy/         # Phase 1 Chess.com callback/PubAPI & Lichess import proxy
        ├── sync/          # Phase 2–3 optional auth & cloud sync endpoints
        └── realtime/      # Phase 3 live multiplayer WebSocket rooms & matchmaking
```

### Core Architectural Boundaries

| Boundary | Purpose | ADR |
| --- | --- | --- |
| `EngineAdapter` | Decouples Game Review and Bots from Stockfish WASM, native mobile Stockfish, or optional remote engines. | [ADR 0004](adrs/0004-client-side-engine-abstraction.md), [ADR 0014](adrs/0014-stockfish-wasm-threading-and-depth-presets.md) |
| `GameSession` / `GameTransport` | Drives Local pass-and-play, Bots, and Phase 3 WebSocket multiplayer through one state machine. | [ADR 0005](adrs/0005-multiplayer-ready-game-transport.md) |
| `BotEngine` | Unifies humanized Stockfish + opening books with opt-in Maia Chess ONNX models (1100–1900 Elo). | [ADR 0010](adrs/0010-tiered-human-like-bots.md) |
| `TtsAdapter` | Abstracts zero-download OS/Web Speech, opt-in Kokoro-82M / Piper ONNX, and BYOK cloud TTS. | [ADR 0019](adrs/0019-optional-neural-tts-voiceovers.md) |
| `chessops` + `chessground` | Battle-tested rules/variants core and 60fps desktop/mobile interactive board. | [ADR 0017](adrs/0017-chessops-rules-and-variant-engine.md), [ADR 0018](adrs/0018-chessground-board-and-custom-overlay.md) |

---

## 3. Phase 1 Core Data Flows

### A. Multi-Source Game Import Hub ([ADR 0008](adrs/0008-multi-source-game-import-hub.md))

1. **Chess.com Live/Daily URL:** Client sends URL/game ID to `apps/api` proxy → fetches `/callback/{live|daily}/game/{id}` → decodes TCN `moveList` into SAN/PGN + headers.
2. **Chess.com Username Browser (Fallback & Daily Workflow):** Fetches monthly archives via official **Chess.com PubAPI** (`api.chess.com/pub/player/{username}/games/{YYYY}/{MM}`) for one-tap review and resilience if `/callback/` rate-limits.
3. **Lichess URL & Username Lookup:** Direct import from Lichess public endpoints.
4. **Raw PGN / FEN & `.pgn` Upload:** Fully offline import path in `packages/chess-core`.

### B. Free Unlimited Game Review ([ADR 0007](adrs/0007-deterministic-game-review-and-hybrid-coach.md), [ADR 0014](adrs/0014-stockfish-wasm-threading-and-depth-presets.md))

```mermaid
flowchart LR
  PGN["Imported PGN / Move List"] --> OPS["chessops Position Sequence"]
  OPS --> ECO["Offline ECO Opening Matcher"]
  OPS --> SF["Stockfish NNUE Lite WASM Worker\n(Depth 14 / 18 / 22, MultiPV 2-3)"]
  SF --> CLS["Expected-Points Accuracy &\nMove Classification (!! to ??)"]
  CLS --> COACH["Deterministic Virtual Coach\n(+ optional BYOK AI hook)"]
  COACH --> TTS["Optional TtsAdapter Narration\n(OS / Kokoro-82M / Piper / BYOK)"]
  CLS --> UI["chessground + Badges + Eval Bar\n+ Eval Graph + Retry Mistakes"]
```

- **Threading:** Single-threaded Stockfish NNUE Lite WASM default (no `COOP`/`COEP` conflicts with lesson embeds or mobile WebViews), auto-upgrading to multi-threaded WASM when `crossOriginIsolated` is true.
- **Evaluation Bar:** Non-linear centipawn / forced-mate vertical white-and-black gauge synchronized and flipped with board orientation.

---

## 4. 4-Phase Vertical Roadmap ([ADR 0002](adrs/0002-phased-vertical-roadmap.md))

| Phase | Scope | Key Foundations Already Prepared |
| --- | --- | --- |
| **Phase 1 — Core Pain Point** | Multi-source Import Hub, unlimited free Game Review (`!!`/`!`/`??`, accuracy %, Eval Bar, eval graph, deterministic Coach + optional BYOK, Retry Mistakes), curated board/piece themes, real CC0 wooden audio, opt-in TTS voiceovers, `impeccable` dark shell. | `packages/chess-core`, `apps/web` (static-export ready), `apps/api` proxy, `EngineAdapter`, `TtsAdapter`, `GameSession`/`GameTransport` contracts. |
| **Phase 2 — Solo Play & Training** | Play vs. Bots (250–3200+ Elo, original personas, humanized Stockfish + optional Maia ONNX), Rated Puzzles + Puzzle Rush/Survival (15k–25k Lichess CC0 subset), Opening Explorer (offline ECO + live `explorer.lichess.ovh`). | `BotEngine` contract, offline ECO tree, `GameSession` + `GameTransport` (`LocalTransport` / `BotTransport`), pluggable puzzle repository interface ([ADR 0016](adrs/0016-puzzles-and-opening-explorer-data.md)). |
| **Phase 3 — Learn & Play Online** | Interactive JSON/PGN Lesson Packs + Stockfish Endgame/Checkmate Drills (+ optional video URLs), Live Play vs. Humans (friend invite links, open lobby, rated matchmaking), optional accounts, cloud sync, Profiles & Game History. | `WebSocketTransport` plugging into `GameSession`, `apps/api` realtime + sync modules, guest-to-account migration model ([ADR 0011](adrs/0011-open-interactive-lessons-and-drills.md), [ADR 0012](adrs/0012-local-first-persistence-and-optional-sync.md)). |
| **Phase 4 — Extras** | Variants (Chess960, Crazyhouse, Three-Check, King of the Hill, Atomic, Antichess; Bughouse stretch goal), Puzzle Battle, Clubs/Social, Year-in-Chess stats. | `chessops` native multi-variant rules engine ([ADR 0017](adrs/0017-chessops-rules-and-variant-engine.md)), Capacitor mobile releases. |

---

## 5. Next Step: Starting Phase 1

1. Run the `impeccable` UI/UX setup (`PRODUCT.md` and `DESIGN.md`) to formalize typography, spacing, dark shell surfaces, Brilliant Cyan emblem, and Evaluation Bar visual tokens.
2. Scaffold the AGPL-3.0 `npm` workspaces monorepo (`packages/chess-core`, `apps/web`, `apps/api`) with shared TypeScript config and test runner.
3. Source and attribute verified **CC0 / open-licensed real wooden chess foley audio** and **open-licensed SVG piece sets**.
4. Build and verify the end-to-end Phase 1 workflow: paste a Chess.com game URL (e.g., `https://www.chess.com/game/live/190011007216?move=1`) → import & decode → run client-side Stockfish Game Review → explore moves with badges, Eval Bar, Coach explanations, optional voiceover, themes, and Retry Mistakes.
