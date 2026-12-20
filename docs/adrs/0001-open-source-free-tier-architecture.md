# ADR 0001: Open-Source, Free-Tier Baseline Architecture

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Project Brilliant is built to give players access to Chess.com-class premium features—unlimited Game Review, Bots, Puzzles, Interactive Lessons, and Online Play—completely free without paywalls. Hosting heavy chess engines or paid per-request APIs on a central server would quickly become unsustainable without charging users.

## Decision

Build Project Brilliant as an **open-source, free-for-all** platform architected for a **$0/mo free-tier hosting baseline**, while keeping module boundaries clean enough to scale publicly over time:

- Offload heavy compute (such as Stockfish game evaluation and bot play) to client devices.
- Prefer static assets, open/CC0 datasets (e.g., Lichess puzzles/opening data), and serverless or free-tier infrastructure for lightweight tasks such as proxy imports or optional sync.
- Exact open-source license selection (AGPL-3.0 vs. MIT with isolated GPL-3.0 engine worker) is pending Round 2 (`Q14`).

## Consequences

- **Positive:** Zero mandatory server-side chess engine compute cost; unlimited free reviews for every user; architecture remains sustainable even if public adoption grows.
- **Negative:** Core user paths must strictly avoid paid third-party APIs; client devices bear engine evaluation runtime and battery usage.
