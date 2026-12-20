# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

npm workspaces monorepo: Next.js + React + TypeScript + Tailwind CSS v4 + `chessground` + Capacitor for iOS/Android packaging (`apps/web`), lightweight Hono TypeScript API server (`apps/api`), pure TypeScript `chessops` domain core (`packages/chess-core`), client-side Stockfish 19 Lite WASM engine workers, and optional client-side Kokoro-82M / Piper ONNX local TTS (`TtsAdapter`).

## Users

Chess players—especially players who currently use Chess.com—who want unlimited post-game review, accuracy metrics, move explanations, customizable themes, bots, puzzles, lessons, and eventually live play without paying for a premium subscription.

## Product Purpose

Project Brilliant is an open-source (AGPL-3.0), free-for-all chess web and mobile application that removes paywalls around Chess.com-style analysis and training. Phase 1 delivers the core pain point: paste any Chess.com game URL (or browse by username, import from Lichess, or paste PGN/FEN) and run unlimited free client-side Stockfish Game Review with accuracy percentages, move classifications, an evaluation bar, rule-based Virtual Coach explanations, optional voiceovers, and interactive mistake retry.

## Positioning

Unlike Chess.com (which paywalls unlimited Game Review, Virtual Coach, full lessons, and puzzle modes) and unlike bare engine GUIs (which show raw centipawn lines without coached feedback), Project Brilliant delivers guided Game Review, move classifications (`Brilliant !!` through `Blunder ??`), retry-mistakes drills, customizable boards/pieces, real acoustic sound effects, and opt-in natural neural TTS at \$0 server compute cost by running Stockfish and optional voice models locally on the user's device.

## Operating Context

- Players finish a game on Chess.com or Lichess, copy the game link (such as `https://www.chess.com/game/live/190011007216?move=1`) or pick it from their username archive, and review key turning points immediately without creating an account.
- Works offline once loaded for PGN/FEN imports, Game Review, ECO opening identification, saved reviews, and themes; mobile builds wrap the static web export via Capacitor.
- Players step through moves quickly using keyboard arrows, move-list rows, board drag/tap, or playback controls while glancing at the white-and-black Evaluation Bar, clock bars, and Virtual Coach commentary.

## Capabilities and Constraints

- **Phase 1 (Current Target):** Chess.com live/daily URL import proxy + TCN decoder, Chess.com PubAPI username browser fallback, Lichess URL/username lookup, raw PGN/FEN paste and `.pgn` upload; unlimited client-side Stockfish 19 Lite WASM Game Review (Fast Depth 14, Balanced Depth 18, Deep Depth 22; `MultiPV` 2–3); single-threaded WASM default with auto multi-thread upgrade when `crossOriginIsolated`; expected-points accuracy & move classifications (`Brilliant !!`, `Great !`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder`); deterministic rule-based Virtual Coach with optional BYOK AI hook; animated vertical white-and-black Evaluation Bar; advantage chart; Retry Mistakes; local-first `IndexedDB`/`localStorage` persistence with zero login wall; curated board themes, open SVG piece sets, real non-AI recorded chess audio; zero-download OS/Web Speech TTS default plus strictly opt-in local neural TTS (Kokoro-82M / Piper ONNX).
- **Planned Phases (Interfaces Prepared Now):** Phase 2 Bots (`BotEngine`: humanized Stockfish + opening books + opt-in Maia ONNX), Rated Puzzles + Puzzle Rush/Survival (15k–25k Lichess CC0 subset), Opening Explorer (offline ECO + live Lichess Explorer API). Phase 3 Interactive JSON/PGN Lesson Packs + Stockfish Drills (+ optional video URLs), Live Play vs. Humans via `GameSession`/`GameTransport` WebSockets, optional accounts & cloud sync. Phase 4 Variants via `chessops` (Chess960, Crazyhouse, Three-Check, King of the Hill, Atomic, Antichess; Bughouse stretch goal), Puzzle Battle, Clubs/Social, Year-in-Chess stats.
- **Technical & Licensing Constraints:** GNU AGPL-3.0 license; \$0/mo baseline hosting; no mandatory paid server APIs; no Lichess proprietary `public/sound/standard` files; no AI-generated or synthetic bleep game sound effects; no copyrighted Chess.com artwork, trademarks, or GM video lessons; no global `COOP`/`COEP` requirement that would break embeds or mobile WebViews.
- **Deliberately Undecided / Deferred:** Cloud sync auth provider details (Phase 3), production API host selection (Render/Fly.io/Cloudflare free tier), exact curated puzzle subset build pipeline (Phase 2), and Bughouse dual-board state model (Phase 4).

## Brand Commitments

- **Name:** Project Brilliant
- **Emblem:** Original cyan/teal Brilliant (`!!`) symbol
- **Workspace Expectation:** Familiar Chess.com-style dark layout ergonomics, left navigation rail, green/cream default board, move list with clock bars, classification summary pills, green primary action CTAs, and an animated white-and-black Evaluation Bar—built exclusively with original or open-licensed assets.
- **Audio Commitment:** Genuine recorded, open-licensed acoustic game sound effects (no AI-generated audio, no synthetic tones).
- **Voiceover Commitment:** Instant OS/Web Speech fallback plus strictly opt-in user-downloaded natural neural TTS (Kokoro-82M / Piper ONNX) with speaker button and off-by-default Auto-Read toggle.

## Evidence on Hand

- User-uploaded Chess.com Game Review reference screenshot (Caro-Kann Defense: Two Knights Attack, `FarawayMonkey (564)` vs `90377Sedna (582)`, clock bars, classification summary pills, dark workspace, green CTA).
- Verified live Chess.com sample game `https://www.chess.com/game/live/190011007216?move=1` (44 half-moves, `0-1`, `B10`, 10-minute Rapid, TCN + timestamps confirmed).
- Architecture Decision Records `docs/adrs/0001` through `0019`, `docs/architecture.md`, and `docs/glossary.md`.
- No user accounts, backend database, puzzle corpus, or lesson packs exist yet (explicitly absent for Phase 1; do not invent fake ratings, testimonials, or user counts).

## Product Principles

1. **Free & Local-First by Construction:** Core analysis and training never sit behind a login wall, credit limit, or paid server compute dependency.
2. **Earned Familiarity:** Mirror the speed, clarity, and muscle memory experienced chess players expect during analysis and play without copying proprietary assets.
3. **Honest Assets & Real Craft:** Every piece set, sound recording, opening entry, and coach line is transparently licensed, authentic, and deterministic.
4. **Built to Grow Without Rewrites:** Early boundaries (`EngineAdapter`, `GameSession`/`GameTransport`, `BotEngine`, `TtsAdapter`, `chessops`) keep later phases pluggable.
5. **Opt-In Weight Only:** Keep initial load fast and universally compatible; heavy neural models (Kokoro-82M, Piper, Maia ONNX) are strictly user-initiated downloads.

## Accessibility & Inclusion

- Keyboard-first game navigation (arrow keys to step plies, Home/End for start/end, flip board shortcut, accessible button labels) alongside full mobile touch/tap-to-move support.
- Screen-reader-friendly move descriptions and spoken notation helpers (`sanToSpokenText`), visible focus rings, and ≥4.5:1 body/placeholder text contrast across all UI surfaces.
