# ADR 0004: Client-Side Engine Abstraction

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Game Review and Bot play depend heavily on chess engine analysis. Running Stockfish on centralized backend servers introduces ongoing CPU costs, queues, and rate limits that conflict with free, unlimited Game Review for all users.

## Decision

Run chess engine analysis **100% client-side by default** behind a clean `AnalysisEngine` / `EngineAdapter` abstraction:

- On web, execute Stockfish compiled to WebAssembly (`WASM`) inside Web Workers so the UI remains responsive.
- On mobile, run native Stockfish or WASM behind the same adapter contract.
- Keep Game Review, evaluation charts, move classification, and bot move selection decoupled from where Stockfish runs so an optional cloud engine worker can be plugged in later without rewriting UI or review logic.

## Consequences

- **Positive:** $0 server compute cost, unlimited reviews, offline capability, and game privacy.
- **Negative:** Analysis speed varies by user hardware (especially on older phones); the implementation must handle Web Worker lifecycle, incremental progress streaming, cancellation, and `SharedArrayBuffer` / single-threaded WASM fallback cleanly.
