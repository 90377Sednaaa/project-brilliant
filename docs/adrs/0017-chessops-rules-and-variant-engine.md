# ADR 0017: chessops Rules and Variant Engine

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Project Brilliant plans to deliver Chess.com-style variants in Phase 4 ([ADR 0002](0002-phased-vertical-roadmap.md)). Building exclusively on `chess.js` would restrict the core to Standard chess and require re-architecting move validation, PGN/FEN parsing, and position hashing later to add variants.

## Decision

Adopt **`chessops`** (Lichess's official open-source TypeScript library) inside `packages/chess-core` for:

- Legal move generation, validation, check/checkmate/stalemate/draw detection, and fast SAN/UCI/FEN/PGN handling.
- Built-in support for Standard chess and Phase 4 variants: **Chess960 (Fischer Random)**, **Crazyhouse**, **Three-Check**, **King of the Hill**, **Atomic**, and **Antichess**.
- Treat 4-player dual-board **Bughouse** as a later Phase 4 stretch goal rather than complicating the core single-board `GameSession` model on day one.

## Consequences

- **Positive:** Unlocks Chess960 and 5+ popular variants without replacing the rules core; battle-tested performance and TypeScript typing.
- **Negative:** Slightly steeper API learning curve than `chess.js` for simple standard-chess tasks; Bughouse remains a separate future design effort.
