# ADR 0010: Tiered Human-Like Bot Architecture

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Playing against raw low-skill Stockfish feels unnatural because the engine alternates between superhuman tactics and uncharacteristic blunders. At the same time, bundling heavy neural network weights directly into the initial download would bloat web and mobile startup sizes.

## Decision

Architect Phase 2 Bots behind a unified **`BotEngine`** interface:

- **Default (Zero Bloat):** Pair client-side Stockfish with curated opening books and humanized blunder/candidate-move sampling to simulate ratings from 250 to 3200+ Elo.
- **Optional Human-Like Upgrade:** Support opt-in, on-demand **Maia Chess ONNX** neural network weights (trained on real human games across 1100–1900 Elo) for realistic middlegame play.
- **Original Personas:** Wrap tiers in an original roster of bots with custom avatars, distinct playing styles, and event-reactive chat banter (per [ADR 0003](0003-visual-identity-and-ip-boundary.md)).

## Consequences

- **Positive:** Small initial bundle, believable human-like play across skill bands, and clear community extensibility for new bot personas.
- **Negative:** Requires managing ONNX Runtime Web lazy loading and client-side caching when users opt into Maia models.
