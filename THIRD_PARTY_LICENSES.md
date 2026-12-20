# Third-Party Licenses & Asset Attributions

Project Brilliant is released under **GNU AGPL-3.0-only**. All bundled code, engines, piece sets, sound recordings, fonts, and datasets listed below are compatible with open-source AGPL-3.0 redistribution.

## Bundled Engines, Core Libraries & Data

| Asset / Dependency | Author / Source | License | Notes |
| --- | --- | --- | --- |
| **Stockfish 19 / stockfish.js** | Stockfish authors & Nathan Rugg (`nmrugg/stockfish.js`) | GPL-3.0 | Client-side WASM chess engine (`apps/web/public/engine/`) |
| **chessops** | Niklas Fiekas (`niklasf/chessops`) | GPL-3.0 | Chess rules, PGN/FEN/SAN/UCI parsing, and legality core |
| **chessground** | Lichess (`lichess-org/chessground`) | GPL-3.0 | Interactive chess board UI component |
| **ECO Openings (`eco-openings.ts`)** | Lichess (`lichess-org/chess-openings`) | CC0 1.0 | Public-domain ECO opening names and move lines |
| **Tactics Puzzle Catalog** | Project Brilliant contributors | AGPL-3.0-only | Built-in `chessops`-verified tactical puzzles (`packages/chess-core/src/data/puzzles.ts`) |

## Chess Piece Sets (`apps/web/public/pieces/`)

| Piece Set | Author / Source | License | Notes |
| --- | --- | --- | --- |
| **`brilliant-hd`** (default) | Project Brilliant | AGPL-3.0-only | Custom HD WebP chess piece set (`Project Brilliant`) |
| **`brilliant-classic`** | Uray M. János (`pieces-basic-svg`, Wikimedia Commons), refined by Project Brilliant | CC BY-SA | Clean flat 2D vector cleanup with warm studio fills; attribution retained in each SVG |
| **`chessnut`** | Alexis Luengas (`LexLuengas/chessnut-pieces`) | Apache-2.0 | Vector SVG set |
| **`merida`** | Armando Hernandez Marroquin (via `lichess-org/lila`) | GPL-2.0+ | Vector SVG set |
| **`spatial`** | Maurizio Monge (`maurimo/chess-art`) | MIT | Vector SVG set |
| **`fantasy`** | Maurizio Monge (`maurimo/chess-art`) | MIT | Vector SVG set |
| **`pirouetti`** | pirouetti (via `lichess-org/lila`) | AGPL-3.0+ | Vector SVG set |

## Sound Effects (`apps/web/public/sounds/`)

| Audio Pack | Author / Source | License | Notes |
| --- | --- | --- | --- |
| **`classic` (`sfx`)** (default) | Enigmahack (via `lichess-org/lila` `public/sound/sfx`) | AGPL-3.0+ | Real recorded game sound effects (`Castle` and `Promote` alias `Move.mp3`; `Checkmate` aliases `Check.mp3`) |
| **`piano`** | Enigmahack (via `lichess-org/lila` `public/sound/piano`) | AGPL-3.0+ | Real recorded piano game cues (`Castle` and `Promote` alias `Move.mp3`; `Checkmate` aliases `Check.mp3`) |
| **`custom`** (user-imported) | Supplied by the end user at runtime | User-owned (local only) | Imported privately into browser IndexedDB via **Themes & Audio → Import Custom Sound Pack**; never bundled or uploaded |

> **Explicit Exclusion:** Non-free or restricted sound packs (including Lichess's `public/sound/standard` exception and third-party proprietary audio themes) are **not** bundled or redistributed in this repository.

## Frameworks, Icons, Fonts & Optional Integrations

| Dependency / Service | Author / Source | License | Notes |
| --- | --- | --- | --- |
| **Next.js** | Vercel | MIT | Web framework & static export |
| **React & React DOM** | Meta Platforms, Inc. | MIT | UI runtime |
| **Tailwind CSS** | Tailwind Labs | MIT | Styling engine |
| **Hono & `@hono/node-server`** | Hono contributors | MIT | Lightweight import proxy API (`apps/api`) |
| **Capacitor (`@capacitor/core`, `@capacitor/android`)** | Ionic / OutSystems | MIT | Android packaging wrapper |
| **lucide-react** | Lucide contributors | ISC | Stroke UI icon library |
| **Montserrat** | Julieta Ulanovsky et al. (Google Fonts) | SIL OFL 1.1 | Primary UI typeface |
| **JetBrains Mono** | JetBrains s.r.o. (Google Fonts) | SIL OFL 1.1 | Move notation & eval monospace typeface |
| **Kokoro-82M (optional runtime download)** | hexgrad (`kokoro-js`) | Apache-2.0 | Optional local neural coach TTS downloaded only if enabled by the user |
| **Piper TTS (optional runtime download)** | Rhasspy / OHF-Voice | MIT | Optional lightweight local TTS downloaded only if enabled by the user |
| **Lichess Opening Explorer API (optional live fetch)** | Lichess (`explorer.lichess.ovh`) | Public API | Used only when **Masters** or **Lichess** tabs are selected online; falls back automatically to CC0 offline ECO theory |
