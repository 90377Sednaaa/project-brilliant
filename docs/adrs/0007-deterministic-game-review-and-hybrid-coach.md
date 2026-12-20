# ADR 0007: Deterministic Game Review and Hybrid Virtual Coach

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Unlimited free Game Review is the core pain point Project Brilliant solves. Relying on a paid server-side LLM for every move explanation would violate the $0/mo baseline ([ADR 0001](0001-open-source-free-tier-architecture.md)), while bare centipawn numbers alone lack the clarity and polish players expect.

## Decision

Implement Game Review with a **100% deterministic engine + rule-based Virtual Coach by default**, paired with an optional **BYOK (Bring-Your-Own-Key) AI Coach** hook:

- Compute per-player **Accuracy %** and **Move Classifications** (`Brilliant !!`, `Great !`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder`) using expected-points / win-probability loss plus custom sacrifice and only-move heuristics.
- Detect tactical and strategic motifs (forks, pins, hanging pieces, missed mates, king safety, endgame conversion) deterministically to produce crisp, offline-capable Coach explanations.
- Render a smooth, animated vertical **Evaluation Bar** (white-and-black advantage gauge that flips with board orientation), an evaluation advantage chart, key turning moments, and a **"Retry Mistakes"** interactive mode.
- Provide an optional BYOK interface so users who supply their own API key (or local model) can ask deeper follow-up questions at zero hosting cost to Project Brilliant.

## Consequences

- **Positive:** Fast, reproducible, offline-capable, and $0 to operate at unlimited scale.
- **Negative:** Rule-based prose is more structured than freeform LLM dialogue unless the user enables BYOK.
