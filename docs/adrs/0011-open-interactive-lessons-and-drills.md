# ADR 0011: Open Interactive Lessons and Engine Drills

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Proprietary Grandmaster video lessons cannot be copied from Chess.com ([ADR 0003](0003-visual-identity-and-ip-boundary.md)), and relying on external videos alone would break offline study or fail if links go stale.

## Decision

Build Phase 3 Learn / Lessons around open, community-extensible **JSON/PGN interactive board Lesson Packs**:

- Structure tracks from *New to Chess* → *Beginner* → *Intermediate* → *Advanced* → *Mastery*, plus *Openings*, *Tactics*, and *Endgames*.
- Each lesson step supports arrows, square highlights, concise explanations, and interactive "find the right move" board challenges.
- Pair lessons with playable **Endgame & Checkmate Drills** against client-side Stockfish.
- Include an optional community video URL field on lessons as a supplement without ever depending on external video availability.

## Consequences

- **Positive:** Offline-capable, copyright-clean, fast to iterate, and easy for open-source contributors to expand via pull requests.
- **Negative:** Requires authoring or curating a strong starter curriculum to deliver genuine beginner-to-advanced value.
