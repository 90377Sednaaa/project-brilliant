# ADR 0006: Single-Codebase Web and Mobile Stack

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Project Brilliant targets both desktop/mobile web browsers and installable iOS/Android apps. Maintaining two separate frontends (e.g., Next.js in TypeScript and Flutter in Dart) would double implementation and polish effort across board themes, Game Review, bots, puzzles, and interactive lessons.

## Decision

Build Project Brilliant on a **single TypeScript UI codebase** using **Next.js + React + TypeScript**, packaged for iOS and Android via **Capacitor**:

- Share all UI components, board rendering, themes, audio playback, review workflows, and state management across web and mobile.
- Mobile builds can later attach a native Stockfish Capacitor plugin behind `EngineAdapter` (see [ADR 0004](0004-client-side-engine-abstraction.md)) without changing application code.

## Consequences

- **Positive:** Fastest shipping velocity for a Chess.com-scale feature set; web and mobile features, animations, and themes stay strictly in sync.
- **Negative:** Capacitor wraps a static web export, so backend API routes and future WebSockets must run in a separate lightweight service (to be finalized in Round 3 `Q16`).
