# ADR 0016: Puzzles and Opening Explorer Data Strategy

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Lichess's full CC0 puzzle dump contains roughly 4 million puzzles (~1 GB), and maintaining a private masters game database requires storage and compute beyond free-tier hosting budgets ([ADR 0001](0001-open-source-free-tier-architecture.md)).

## Decision

Adopt a **hybrid compact offline dataset + live public API** strategy at $0/mo:

- **Openings:**
  - Bundle a compact offline **ECO named-openings tree** (~3,500 openings, `<250 KB`) in `packages/chess-core` for instant offline opening identification during Game Review (e.g., `B10 — Caro-Kann Defense: Two Knights Attack`).
  - Query Lichess's free public Opening Explorer API (`explorer.lichess.ovh`) for deep Masters and Community move statistics, win/draw/loss bars, and top games.
- **Puzzles:**
  - Bundle or statically serve a curated **15,000–25,000 puzzle subset** from Lichess CC0 covering ratings 400–2800 and all major tactical motifs (mate-in-1/2/3, forks, pins, skewers, sacrifices, endgames) to power offline Puzzles and Puzzle Rush/Survival.
  - Design the puzzle repository interface so the catalog can expand seamlessly to free-tier Postgres or object storage (e.g., R2) later.

## Consequences

- **Positive:** Instant offline opening detection, rich live master statistics, tens of thousands of rated puzzles, and $0/mo database hosting.
- **Negative:** Opening Explorer deep stats require network access; offline puzzle catalog starts as a curated subset rather than all 4M puzzles.
