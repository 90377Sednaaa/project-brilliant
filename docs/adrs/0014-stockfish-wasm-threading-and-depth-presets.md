# ADR 0014: Stockfish WASM Threading and Depth Presets

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Multi-threaded Stockfish WASM relies on `SharedArrayBuffer`, which requires browsers to enforce strict `COOP`/`COEP` cross-origin isolation headers. Enforcing those headers globally can break third-party embeds (such as optional YouTube videos in Phase 3 lessons) and is not uniformly supported across mobile WebViews (Capacitor iOS/Android).

## Decision

Configure Stockfish WASM for **universal reliability first, automatic speedup second**:

- **Default Engine:** Single-threaded **Stockfish NNUE Lite WASM** running inside a Web Worker. Requires no `COOP`/`COEP` headers, works across Chrome, Safari, Firefox, and mobile WebViews, and keeps iframe embeds working cleanly.
- **Auto Multi-Thread Upgrade:** Automatically switch to multi-threaded Stockfish WASM whenever `crossOriginIsolated` (`SharedArrayBuffer`) is available, and support native Stockfish via Capacitor plugin on mobile later behind `EngineAdapter` ([ADR 0004](0004-client-side-engine-abstraction.md)).
- **User-Selectable Depth Presets:**
  - **Fast:** Depth 14
  - **Balanced (Default):** Depth 18
  - **Deep:** Depth 22
- **MultiPV Strategy:** Run `MultiPV=2` across positions (and `MultiPV=3` on tactical turning points) to reliably distinguish unique winning moves (`Great !`) and qualifying sacrifices (`Brilliant !!`).

## Consequences

- **Positive:** Reliable execution on desktop, mobile WebView, and embed-enabled pages; deterministic depth targets for Game Review.
- **Negative:** Single-threaded evaluation takes slightly longer per game on low-powered hardware than multi-threaded desktop WASM.
