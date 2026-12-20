# ADR 0002: Phased Vertical Roadmap

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Replicating the full feature surface of Chess.com spans seven substantial subsystems: Game Review & Analysis, Play vs. Humans, Play vs. Bots, Puzzles, Lessons & Drills, Opening Explorer & Endgame Practice, and Variants & Social. Building all seven before shipping would stall delivery indefinitely.

## Decision

Agree on the full target vision up front, but execute in **four shippable vertical milestones**:

1. **Phase 1 — Core Pain Point:** Chess.com URL/Username/PGN import, unlimited free Game Review (accuracy %, move classifications, evaluation bar, coach explanations, retry mistakes), board/piece themes, and the dark Chess.com-inspired shell.
2. **Phase 2 — Solo Play & Training:** Play vs. Bots (human-like + Stockfish tiers), Rated Puzzles + Puzzle Rush/Survival, and Opening Explorer.
3. **Phase 3 — Learn & Play Online:** Interactive Lessons & Drills curriculum, Live Play vs. Humans (friend invite links, open lobby, rated matchmaking), User Profiles, and Game History.
4. **Phase 4 — Extras:** Chess Variants (Chess960, Crazyhouse, etc.), Puzzle Battle, Clubs/Social, and Year-in-Chess stats.

## Consequences

- **Positive:** Users get a complete, working free Game Review tool in Phase 1 without delaying delivery for matchmaking servers or social features.
- **Negative:** Early interfaces (such as game state, engine adapter, and navigation shell) must remain extensible so Phases 2–4 slot in without rewrites.
