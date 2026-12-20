# Architecture Decision Records (ADRs)

This directory records the architectural decisions made for **Project Brilliant** during the design interview (`/grill-with-docs`).

| ADR | Title | Status | Summary |
| --- | --- | --- | --- |
| [0001](0001-open-source-free-tier-architecture.md) | Open-Source, Free-Tier Baseline Architecture | Accepted | Open-source, free-for-all platform designed for a $0/mo baseline by offloading engine compute to client devices. |
| [0002](0002-phased-vertical-roadmap.md) | Phased Vertical Roadmap | Accepted | Deliver the full Chess.com-scale vision across 4 shippable vertical phases, starting with Import + Game Review. |
| [0003](0003-visual-identity-and-ip-boundary.md) | Visual Identity and IP Boundary | Accepted | Chess.com-inspired dark layout and ergonomics using 100% original/open-licensed brand, art, pieces, and curriculum assets. |
| [0004](0004-client-side-engine-abstraction.md) | Client-Side Engine Abstraction | Accepted | Run Stockfish 100% client-side by default behind an `EngineAdapter` interface, enabling optional cloud workers later. |
| [0005](0005-multiplayer-ready-game-transport.md) | Multiplayer-Ready Game Transport | Accepted | Drive local, bot, and future online games through a shared `GameSession` and `GameTransport` boundary from day one. |
| [0006](0006-single-codebase-web-and-mobile-stack.md) | Single-Codebase Web and Mobile Stack | Accepted | Single Next.js + React + TypeScript UI codebase packaged for iOS/Android with Capacitor. |
| [0007](0007-deterministic-game-review-and-hybrid-coach.md) | Deterministic Game Review and Hybrid Virtual Coach | Accepted | Offline rule-based Virtual Coach, win-probability accuracy, move badges, Evaluation Bar, retry mistakes, and optional BYOK AI. |
| [0008](0008-multi-source-game-import-hub.md) | Multi-Source Game Import Hub | Accepted | Support Chess.com URL proxy + TCN, Chess.com PubAPI username browser, Lichess URL/user lookup, and PGN/FEN upload. |
| [0009](0009-impeccable-ui-themes-and-real-acoustic-audio.md) | Impeccable UI Craft, Themes, and Real Acoustic Audio | Accepted | Drive UI/UX via `impeccable`, ship curated themes + Brilliant Cyan accent + Eval Bar, and use real CC0/open acoustic chess audio only. |
| [0010](0010-tiered-human-like-bots.md) | Tiered Human-Like Bot Architecture | Accepted | Unified `BotEngine` with humanized Stockfish + opening books by default and optional on-demand Maia ONNX models. |
| [0011](0011-open-interactive-lessons-and-drills.md) | Open Interactive Lessons and Engine Drills | Accepted | Community-extensible JSON/PGN interactive board lessons, Stockfish drills, and optional community video URLs. |
| [0012](0012-local-first-persistence-and-optional-sync.md) | Local-First Persistence and Optional Cloud Sync | Accepted | Zero login wall with IndexedDB/localStorage offline storage and optional free accounts for sync and online multiplayer. |
| [0013](0013-agpl-3-open-source-license.md) | AGPL-3.0 Open-Source License | Accepted | License Project Brilliant under GNU AGPL-3.0, matching Lichess and compatible with Stockfish (GPL-3.0). |
| [0014](0014-stockfish-wasm-threading-and-depth-presets.md) | Stockfish WASM Threading and Depth Presets | Accepted | Single-threaded NNUE Lite WASM default with auto multi-thread upgrade, Depth 14/18/22 presets, and MultiPV 2/3. |
| [0015](0015-workspace-monorepo-and-api-layout.md) | Workspace Monorepo and API Layout | Accepted | npm workspaces monorepo (`packages/chess-core`, `apps/web`, `apps/api`) ready for Capacitor and Phase 3 WebSockets. |
| [0016](0016-puzzles-and-opening-explorer-data.md) | Puzzles and Opening Explorer Data Strategy | Accepted | Compact offline ECO tree + Lichess Explorer API and curated 15k–25k CC0 puzzle subset at $0/mo. |
| [0017](0017-chessops-rules-and-variant-engine.md) | chessops Rules and Variant Engine | Accepted | Use `chessops` for rules, PGN/FEN/SAN/UCI, and built-in Chess960/variant support; Bughouse deferred as stretch goal. |
| [0018](0018-chessground-board-and-custom-overlay.md) | chessground Board and Custom Overlay Layer | Accepted | Wrap `chessground` in React with custom theme tokens, move classification badges, and animated Evaluation Bar. |
| [0019](0019-optional-neural-tts-voiceovers.md) | Optional Local Neural TTS Voiceovers | Accepted | Zero-download OS/Web Speech default plus opt-in cached Kokoro-82M / Piper ONNX neural voices and BYOK cloud TTS behind `TtsAdapter`. |
