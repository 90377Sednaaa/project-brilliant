# ADR 0015: Workspace Monorepo and API Layout

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Capacitor packages a static frontend export (`out/`), which cannot host Next.js server API routes inside the mobile app binary. Likewise, stateless serverless functions cannot host persistent WebSocket rooms for Phase 3 live multiplayer. Project Brilliant needs a repository structure that serves web, Capacitor mobile, the Phase 1 import proxy, and future multiplayer cleanly.

## Decision

Organize the repository as an **npm workspaces TypeScript monorepo** with three top-level packages/apps:

- **`packages/chess-core`:** Pure TypeScript domain core—chess rules wrapper, TCN decoder, PGN/FEN parser, move classifier, deterministic Virtual Coach, `EngineAdapter`, `GameSession`/`GameTransport`, ECO opening matcher, and theme definitions. Zero browser/DOM dependencies so it is cleanly unit-tested and shared across frontend, mobile, and server.
- **`apps/web`:** Next.js + React + TypeScript + Tailwind frontend with static-export compatibility, wrapped by Capacitor for iOS and Android builds.
- **`apps/api`:** Lightweight TypeScript server (Hono or Fastify) deployable on free-tier hosting (Render, Fly.io, or Cloudflare), serving the Phase 1 Chess.com/Lichess import proxy, Phase 2–3 optional sync/auth, and Phase 3 live multiplayer WebSockets.

## Consequences

- **Positive:** Painless Capacitor static builds, single `npm run dev` monorepo workflow, shared types between client and server, and WebSocket readiness from day one.
- **Negative:** Slightly more initial workspace configuration than a standalone Next.js app.
