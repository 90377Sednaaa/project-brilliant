---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: []
---

# Surface Brief: Project Brilliant Workspace

- **Scope:** Primary application workspace (`apps/web/src/app/page.tsx`)
- **Mode:** `Operate` (code-led)
- **Audience & Job:** Chess players pasting a Chess.com or Lichess game link, browsing their archive, or pasting PGN/FEN to run unlimited free client-side Stockfish Game Review, understand key turning points with Coach explanations and optional voiceovers, retry mistakes, customize board/piece/sound themes, and play local games.
- **Constraints:** Chess.com-familiar dark ergonomics (`#312e2b` workspace, `#262421` left rail, `#2b2926` side panel), Classic Green default board, original Brilliant Cyan (`#1baca6` / `#26c2a3`) `!!` emblem, animated white-and-black Evaluation Bar, green primary CTA, real non-AI recorded audio, opt-in local neural TTS, zero login wall, static-export compatible for Capacitor.

## Direction contract

THESIS: Deliver a zero-paywall, local-first Chess.com-class analysis workspace that puts the board, Evaluation Bar, move history, and free unlimited Stockfish Game Review immediately on screen with zero marketing clutter or signup walls.
OWN-WORLD: Layered warm charcoal studio surfaces (`#262421` rail, `#312e2b` stage, `#2b2926` inspector), crisp hairline borders (`rgba(255,255,255,0.08)`), Brilliant Cyan (`#1baca6` / `#26c2a3`) brand mark and Brilliant move badges, familiar green (`#81b64c`) primary CTAs, Classic Green/cream board default with 9 additional themes and 6 open SVG piece sets, `Figtree` UI sans paired with `JetBrains Mono` tabular numerals.
STORY: Visitors immediately recognize the familiar game-review layout on the preloaded Caro-Kann sample game, click Game Review (or paste any Chess.com URL/username) to run real client-side Stockfish 19 Lite analysis, watch the white-and-black Evaluation Bar and Eval Graph track momentum, read or listen to Coach explanations, retry mistakes right on the board, and tailor themes and voiceovers.
FIRST VIEWPORT: Full-height desktop Operate shell (`1280x720+`) with left navigation rail (`192px`: Brilliant `!!` emblem, Review, Import, Play, Themes, Settings), centered square chessboard flanked on its left by the vertical white-and-black Evaluation Bar and framed top/bottom by compact Player Bars (name, rating, captured pieces, material diff, clock), and a right inspector panel (`380px`) hosting Opening header, Coach/Summary card, dense 2-column Move List with clock bars, primary green Game Review button, and playback transport bar; mobile collapses navigation to a clean bottom bar and stacks board then inspector cleanly with zero horizontal overflow.
FORM: Pinned desktop/mobile analysis console; `seed: none (pinned)` — "The Aesthic of the app is also similar to chess.com aswell... The logo of the app is the Brillian Symbol... this white and black bar for which is ahead... impeccable for UI/UX".
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
