# ADR 0005: Multiplayer-Ready Game Transport

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Live Play vs. Humans is scheduled for Phase 3, after Game Review, Bots, Puzzles, and Lessons. However, designing local pass-and-play or Bot games directly against UI components would force a costly rewrite when real-time remote matches, clocks, and reconnection arrive.

## Decision

Architect all active gameplay around a transport-agnostic **`GameSession`** and **`GameTransport`** boundary from day one:

- `GameSession` owns the authoritative client state machine for the board, legal move list, clocks, draw/resign offers, and game-over state.
- `GameTransport` abstracts opponent communication and game events so **Local pass-and-play**, **Bot opponents** (Phase 2), and **WebSocket remote multiplayer** (Phase 3 friend invite links, open lobby, rated matchmaking) all drive the exact same UI and session model.

## Consequences

- **Positive:** Eliminates a major refactor when introducing Phase 3 online multiplayer; allows consistent animations, clocks, sounds, and post-game Review handoff across every game mode.
- **Negative:** Introduces modest upfront interface discipline during Phases 1 and 2 before online multiplayer is shipped.
