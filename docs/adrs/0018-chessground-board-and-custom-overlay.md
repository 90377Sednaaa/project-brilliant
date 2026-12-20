# ADR 0018: chessground Board and Custom Overlay Layer

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

The chessboard is the centerpiece interaction surface across Game Review, Bots, Puzzles, Lessons, and Play. It requires smooth 60fps animations, responsive drag-and-drop and tap-to-move on mobile touchscreens, right-click arrows/highlights, premoves, theme switching, move classification badges (`!!`, `!`, `★`, `??`), and an adjacent animated Evaluation Bar.

## Decision

Use **`chessground`** (Lichess's open-source TypeScript board engine) wrapped in a React component inside `apps/web`, paired with a **custom overlay and chrome layer**:

- Delegate piece physics, drag-and-drop, tap-to-move, premoves, animations, and board arrow/highlight drawing to `chessground`.
- Layer Project Brilliant's custom theme tokens (board colors, coordinates, piece SVG sets), corner-pinned Move Classification badges (`!!`, `!`, `??`, etc.), and the animated vertical white-and-black **Evaluation Bar** outside/above `chessground` without mutating library internals.

## Consequences

- **Positive:** Proven desktop and mobile touch responsiveness out of the box; engineering effort focuses on Game Review, themes, and `impeccable` UI/UX craft rather than debugging low-level pointer/drag edge cases.
- **Negative:** Requires maintaining a clean React ref/effect synchronization bridge around `chessground`'s imperative API.
