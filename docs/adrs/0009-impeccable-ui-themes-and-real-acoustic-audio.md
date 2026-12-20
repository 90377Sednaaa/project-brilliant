# ADR 0009: Impeccable UI Craft, Themes, and Real Acoustic Audio

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

The user requested a Chess.com-familiar dark interface with high visual craft using the `impeccable` UI/UX workflow, customizable board/piece themes, the white-and-black Evaluation Bar, and authentic **real game audio** (explicitly forbidding AI-generated or synthetic bleep sound effects). Verification also showed that Lichess's default wooden sound files (`public/sound/standard`) are marked **non-free / proprietary** in Lichess's `COPYING.md`, so they cannot be redistributed inside an AGPL-3.0 project.

## Decision

1. **Impeccable UI/UX Workflow:** Drive frontend design and review through `impeccable` (`PRODUCT.md`, `DESIGN.md`, semantic tokens, strict craft floor, and Operate-mode precision for gameplay and analysis surfaces).
2. **Curated Phase 1 Theme Pack:**
   - Default dark workspace shell (`#312e2b`) and Classic Green default board.
   - 8–10 preset board themes plus a custom colorizer.
   - 5–6 crisp, open-licensed SVG piece sets.
   - **Brilliant Cyan (`#1baca6` / `#26c2a3`)** `!!` emblem and brand accent alongside familiar green primary action CTAs.
   - Smooth animated vertical white-and-black **Evaluation Bar** paired with the board.
3. **Strict Real Acoustic Audio Policy:**
   - Use **real, studio-recorded, openly licensed (CC0 / CC-BY / MIT)** acoustic wooden chess foley audio for moves, captures, checks, castling, promotions, and game start/end.
   - Do **not** use AI-generated audio or synthetic WebAudio tones.
   - Do **not** copy Lichess's proprietary `public/sound/standard` files.

## Consequences

- **Positive:** High visual polish, familiar ergonomics, tactile real-world sound feel, and full license compliance for open-source and app-store distribution.
- **Negative:** Audio sourcing requires vetting genuine CC0/CC-BY/MIT wooden foley recordings and documenting attribution where required.
