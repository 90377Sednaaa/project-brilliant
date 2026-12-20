# ADR 0012: Local-First Persistence and Optional Cloud Sync

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Requiring account creation before reviewing a Chess.com URL creates unnecessary friction and blocks offline mobile usage. However, returning users and Phase 3 online multiplayer still benefit from cross-device persistence and player identity.

## Decision

Operate **local-first with zero login wall**:

- Guest users can immediately import games, run unlimited Game Reviews, customize themes, solve puzzles, and play bots with zero signup.
- Persist saved reviews, preferences, bot progress, and local stats in browser/device storage (`IndexedDB` / `localStorage`).
- Offer optional free accounts (email/OAuth) later for cross-device cloud sync and Phase 3 rated online multiplayer.

## Consequences

- **Positive:** Instant first-run value, full offline capability, and lower backend storage costs.
- **Negative:** Data model must separate local IDs from synced server IDs and support clean guest-to-account migration when a user signs in.
