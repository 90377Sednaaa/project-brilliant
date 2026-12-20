# ADR 0008: Multi-Source Game Import Hub

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Users should be able to paste a Chess.com live game URL (such as `https://www.chess.com/game/live/190011007216?move=1`) and immediately run Game Review. However, Chess.com's internal `/callback/` endpoints are undocumented and could rate-limit or change, and copying URLs one at a time is tedious for frequent players.

## Decision

Ship a **complete Phase 1 Import Hub** supporting four input paths:

1. **Chess.com Live & Daily URL Paste:** Routed through a lightweight backend proxy that fetches `/callback/{live|daily}/game/{id}` and decodes TCN move lists into standard SAN/PGN.
2. **Chess.com Username Browser:** Uses the official, documented **Chess.com PubAPI** (`api.chess.com/pub/player/{username}/games/{YYYY}/{MM}`) to list recent completed games for one-tap review and serve as a resilient fallback if `/callback/` is blocked or rate-limited.
3. **Lichess Game URL & Username Lookup:** Import games from Lichess directly.
4. **Raw PGN / FEN Paste & `.pgn` File Upload:** Offline-friendly fallback supporting any game source.

## Consequences

- **Positive:** Smooth single-link paste UX, faster daily workflows via username browsing, and strong resilience against undocumented endpoint changes.
- **Negative:** Requires a lightweight proxy service to bypass browser CORS and decode TCN.
