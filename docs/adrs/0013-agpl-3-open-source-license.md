# ADR 0013: AGPL-3.0 Open-Source License

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Project Brilliant is committed to remaining free for all as an open-source platform ([ADR 0001](0001-open-source-free-tier-architecture.md)), and bundles Stockfish (`GPL-3.0`). A license must both prevent closed-source commercialization of hosted forks and remain cleanly compatible with Stockfish and CC0 datasets.

## Decision

License Project Brilliant under the **GNU Affero General Public License v3.0 (AGPL-3.0)**, matching Lichess's proven open-source model.

- All third-party assets (piece sets, audio, fonts, datasets) must carry licenses compatible with AGPL-3.0 redistribution (e.g., CC0, CC-BY, MIT, BSD, GPL-3.0, or original work).

## Consequences

- **Positive:** Guarantees modified and hosted versions of Project Brilliant remain open-source and free for everyone; fully compatible with bundling Stockfish.
- **Negative:** Stronger copyleft terms may deter reuse by proprietary commercial products (which aligns with the project's mission).
