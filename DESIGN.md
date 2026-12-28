---
name: Project Brilliant
description: Open-source dark-studio chess analysis and play workspace (apps/web).
colors:
  rail: "#22211f"
  stage: "#2f2d2a"
  panel: "#2a2825"
  panel-deep: "#1f1e1c"
  surface: "#3b3833"
  surface-hover: "#47433d"
  line: "rgba(255, 255, 255, 0.08)"
  line-strong: "rgba(255, 255, 255, 0.14)"
  ink: "#f3f0e9"
  ink-muted: "#b9b4a9"
  ink-dim: "#a19b90"
  cta: "#4f7f24"
  cta-hover: "#5c912d"
  cta-shadow: "#2f4d14"
  accent-green: "#7fbf45"
  cyan: "#1baca6"
  cyan-bright: "#27c6bb"
  danger: "#ca3431"
  warn: "#e58f2a"
  coach-bubble: "#e7e3da"
  coach-ink: "#1c1b19"
typography:
  sans:
    fontFamily: "Figtree, system-ui, -apple-system, sans-serif"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
rounded:
  sm: "7px"
  md: "12px"
  lg: "24px"
  sheet: "28px"
  pill: "999px"
components:
  button-primary:
    backgroundColor: "{colors.cta}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
  button-primary-hover:
    backgroundColor: "{colors.cta-hover}"
  button-secondary:
    backgroundColor: "#3f3b36"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
  coach-bubble:
    backgroundColor: "{colors.coach-bubble}"
    textColor: "{colors.coach-ink}"
    rounded: "{rounded.md}"
---

# Design System — Project Brilliant

Realized design tokens and component grammar for **Project Brilliant** (`apps/web`).

## Mode & Visual Direction

- **Mode:** `Operate` (code-led, task-first analysis workspace)
- **Scene:** Focused post-game analysis and play session in dim or ambient light, matching the muscle memory and dark studio ergonomics familiar to Chess.com players while maintaining original/open-licensed artwork.
- **Art Style:** Clean, flat 2D vector — solid color blocking, crisp geometry, tactile flat buttons with a simple bottom lip, flat semi-transparent board arrows and crisp vector piece sets. No gradients, gloss, neon glows, or decorative indicator dots.
- **Brand Emblem:** Custom rounded Brilliant Cyan squircle with two white pawns forming `!!` (`BrilliantLogo.tsx` using `/icons/logo.webp`, 256×256 WebP, and `apps/web/src/app/icon.png` 128×128 favicon).

## Colors

Warm charcoal dark-studio shell paired with WCAG AA green CTAs, unified green interactive controls, cyan reserved for brand/`Brilliant`/What-If semantics, and dynamic user-chosen colors for board arrows.

### Dark Studio Shell
| Token | Value | Role |
| --- | --- | --- |
| `--color-rail` | `#22211f` | Left navigation rail, mobile header/bottom nav, panel headers/footers |
| `--color-stage` | `#2f2d2a` | Primary canvas / workspace background behind board and Eval Bar |
| `--color-panel` | `#2a2825` | Right Game Review / inspector panel |
| `--color-panel-deep` | `#1f1e1c` | Deep nested surface and input well |
| `--color-surface` | `#3b3833` | Secondary buttons, inline chips, neutral controls |
| `--color-surface-hover` | `#47433d` | Hover & active move-row highlight |
| `--color-line` | `rgba(255,255,255,0.08)` | Hairline structural borders |
| `--color-line-strong` | `rgba(255,255,255,0.14)` | Stronger input/card borders |

### Text & Ink
| Token | Value | Role |
| --- | --- | --- |
| `--color-ink` | `#f3f0e9` | Primary headings, active moves, clocks (12.06:1 on `--color-stage`) |
| `--color-ink-muted` | `#b9b4a9` | Secondary labels, ratings, inactive nav (6.64:1 on `--color-stage`) |
| `--color-ink-dim` | `#a19b90` | Move numbers, timestamps, metadata (4.97:1 on `--color-stage`) |

### Accents & Actions
| Token | Value | Role |
| --- | --- | --- |
| `--color-cta` | `#4f7f24` | Primary green action CTA (`Game Review`, `Import & Review`, `Analyze`) — 4.78:1 AA contrast with `#ffffff` text |
| `--color-cta-hover` | `#5c912d` | Hover fill for primary CTA |
| `--color-cta-shadow` | `#2f4d14` | 4px tactile bottom lip on primary green buttons (`0 4px 0 #2f4d14`, compressed to `1px` on `:active`) |
| `--color-accent-green` | `#7fbf45` | Unified interactive controls: toggles, sliders, active selection cards, focus rings, and EvalGraph curve |
| `--color-cyan` | `#1baca6` | Brand `!!` emblem, `Brilliant` move badge, and What-If variation chip (with `#141311` ink, 6.63:1 AA) |
| `--color-cyan-bright` | `#27c6bb` | What-If reply arrow and brand highlight accents |
| User arrow hue | `arrowHue` (default `94°` = `#79c142`) | Board arrows and arrow-customization sliders/previews follow the user's chosen color dynamically |
| `--color-danger` | `#ca3431` | Errors, Blunder badge, low-time clock alert |
| `--color-warn` | `#e58f2a` | Mistake classification badge |

### Evaluation Bar
- White side fill: `#f0eee9` (dark label ink `#24221f`)
- Black side fill: `#403d39` (light label ink `#f0eee9`)
- Neutral 1px midline tick (zero cyan seam or glow)
- **Real-time by default:** streams Stockfish 19 Lite depth-14 lines (debounced 120ms, cached per ply, with SAN PV lines) into the bar as soon as a position is shown or stepped to, even before Game Review runs; Game Review replaces it with the deeper review evaluation.
- Neutral pre-eval state: `50% / 50%` with `—` label until the first engine line arrives
- Transition: rAF exponential smoothing (`useSmoothEvalPercent`, time constant `250ms`) driving `.pb-eval-fill` transforms so Stockfish line bursts blend into one continuous glide without velocity resets (instant under `prefers-reduced-motion`); live workspaces skip depth <3 guesses and throttle progress updates to 120ms (mate exempt).

### Optimized Game Review Pipeline (Stockfish 19 Lite WASM)
- **Fast-paths (`packages/chess-core`):** cached standard starting position, instant terminal checkmate/stalemate/insufficient-material scoring, backward resolution for forced single legal moves (promotions count all 4 choices so they are never skipped), shallow search on book interior moves (keeping the exit move at full depth), and 4-field FEN deduplication for repeated positions.
- **Parallel Worker Pool (`apps/web/src/lib/stockfish-engine.ts`):** single-threaded WASM automatically spawns up to 3–4 workers (`16 MB` hash per auxiliary worker) running reverse-ordered contiguous mini-chunks (`high ply → low ply`) with dynamic work stealing for transposition-table hits and balanced completion. Multi-threaded (`crossOriginIsolated`) builds run 1 worker with UCI `Threads`.
- **Two-Pass Accuracy & Speed:** Pass 1 analyzes unique positions at `MultiPV 1` with preset node caps (`Fast`: 90k, `Balanced`: 250k, `Deep`: 650k). Pass 2 refines only strong non-book `Brilliant`/`Great` candidates at full `MultiPV 2–3`. Auxiliary workers are always disposed in `finally`.
- **UCI Hygiene:** skips redundant `stop`/`readyok` after clean `bestmove`, sends `setoption` only when `Skill Level` or `MultiPV` changes, and reports monotonic `progressRatio` across both passes.

### Move Classification Badges
| Classification | Symbol / Icon | Badge Color |
| --- | --- | --- |
| `brilliant` | `!!` | `#1baca6` |
| `great` | `!` | `#5c8bb0` |
| `best` | Star icon | `#81b64c` |
| `excellent` | Thumbs-up medallion (supplied `excellent.svg`) | `#32a650` |
| `good` | Check icon | `#95b776` |
| `book` | Book icon | `#a88865` |
| `inaccuracy` | `?!` | `#f0c15c` |
| `mistake` | `?` | `#e58f2a` |
| `miss` | Cross icon | `#ff7769` |
| `blunder` | `??` | `#ca3431` |

## Typography

- **UI Sans:** `Montserrat` (`next/font/google`, weights `400/500/600/700/800/900`, bold weights used for headings, buttons and player names) — navigation, Coach commentary, and all UI text; monospace stays `JetBrains Mono`.
- **Data / Notation Mono:** `JetBrains Mono` (`next/font/google`, weights `400–700`) — clocks, evaluation numbers, ECO codes, URLs, PGN input, best lines, accuracy readouts.
- **Tabular Numerals:** `font-variant-numeric: tabular-nums` enforced on all clocks, ratings, move numbers, percentages, and evaluations.

## Board Themes, Piece Sets, Arrows & Audio

- **Default Board:** Classic Green (`#ebecd0` light / `#739552` dark) rendered via crisp CSS `conic-gradient` with lowercase coordinates tucked inside edge squares.
- **Total Themes:** 10 presets (`classic-green`, `walnut`, `slate-blue`, `icy-sea`, `newspaper`, `tournament-dark`, `marble`, `dusk-purple`, `coral-sand`, `obsidian`) plus custom Light/Dark hex color pickers.
- **Default Piece Set:** `brilliant-hd` — crisp flat 2D HD WebP set (Project Brilliant). Also available: `brilliant-classic` (flat 2D vector set derived from `pieces-basic-svg.zip`, Uray M. János, CC BY-SA), `chessnut`, `merida`, `spatial`, `fantasy`, `pirouetti`.
- **Board Arrows:** Flat 2D vector arrows (default 60% opacity, `arrowOpacity` preference clamp 0.2–1.0) with `#79c142` default best move, `#27c6bb` What-If reply, `#e85b52` threat. Arrows are rendered as a single closed seamless `<path>` polygon (flat square tail, mitered 90° elbow on knight L-arrows, triangular head, zero neck overlap seam). Both start and tip sit exactly on square centers so they stay locked to the pieces. The Themes page includes a Board Arrows section with a live preview (L-shaped knight arrow + red right-click tile), eight flat hue presets, a 0–359° hue slider (`arrowHue` preference, default `94°` = `#79c142`), an arrow intensity slider (`arrowOpacity`, 20–100%, default `60%`), and a red-tile intensity slider (`highlightOpacity` preference, 10–90%, default `42%`); the custom hue recolors the best-move arrow and user-drawn arrows while What-If replies and threats keep their semantic cyan/red colors. Engine arrows are positioned against the measured `cg-container` board box (not the wrapper) so Chessground's integer square rounding never leaves them off-center; right-click red tiles use native Chessground `highlight.custom` squares so they match `<square>` geometry exactly. The Arrow intensity opacity lives on the outer arrow group while the `pb-arrow-in` entrance animation runs on an inner group anchored at the arrow origin square, so the animation's opacity keyframes can no longer override the user's intensity.
- **Board Annotations:** Chessground's built-in drawable is disabled. Right-clicking a square toggles a flat red tile (`square.rc-highlight`, `--board-rc-color` in `HIGHLIGHT_RED_HEX` `#e5483d` with alpha mapped from the 10–90% `highlightOpacity` slider onto 0.72–1.00 via `highlightAlphaForOpacity` so it stays red over green squares instead of blending to brown) rendered as a native Chessground `<square>` via `highlight.custom` underneath the pieces so only the tile lights up; right-click-dragging between squares toggles a custom hue-aware arrow (knight moves bend in an L, identical to engine arrows). The king-in-check highlight (`square.check`) is a flat solid red tile (`#e5483d`) with no radial glow or `transform` animation (CSS `transform` animations override Chessground's inline `translate(...)` positioning), and the checked side's color is derived from the displayed FEN via `getCheckColorForFen`. Right-click the same square/arrow again to remove it, left-click anywhere to clear all annotations, and annotations clear automatically when the position changes. Legal-move destination dots on empty squares use a fuller ~32% diameter subtle gray circle (`circle closest-side`), and capturable enemy pieces show a subtle translucent gray circular ring (`background-image` so `last-move` highlights stay visible underneath); neither recolors cyan on hover. While dragging or aiming a piece, the legal destination square under the pointer gets a whitish translucent overlay (`#ffffff` at 34% with a 60% white inner edge) rendered behind the pieces (`BoardArrowOverlay.dropTarget`); dragged pieces carry no drop shadow and Chessground's faded drag "ghost" on the origin square is switched off (`draggable: { showGhost: false }` on init plus a `piece.ghost { display: none }` CSS safety net), so the grabbed piece simply follows the pointer.
- **Sound Packs:** `classic` (default, open-licensed recorded cues), `piano` (recorded AGPL-3.0+ cues), `custom` (user-imported local sound pack), and `muted`.
- **Play Mode (Play vs. Bots & Local Pass & Play):** Persists mode, selected bot, side (`White` / `Random` / `Black`), and assist mode (`Friendly` / `Challenge`) in `localStorage` (`pb_play_setup_v1`) plus W/D/L, beaten flags, and best 0–3 star rating (`bestStars`) in `pb_bot_stats_v1`. The **Bot Picker** (`BotPickerPanel`) uses a 5-tier tab bar (`Beginner` 250–650, `Intermediate` 750–1300, `Advanced` 1400–1950, `Master` 2050–2550, `Engine` 2650–3200) with **10 unique original bots per tier (50 total, 150 possible stars)**, per-tier star counters (`earned/30`), total `X/150` star pill, hero card, W/D/L record, and `BotStars` on every row (plus gold crown for Challenge-mode victories). **Star Assist System:** winning with `0` hints & `0` undos earns `3★`, `1–2` hints/undos earns `2★`, and `3+` hints/undos earns `1★`; a live `BotStars` indicator sits in the desktop mode strip and mobile top header bar and drops immediately when a hint or undo is used (deduplicated per unique FEN for hints). Every bot has a `256×256` WebP portrait at `apps/web/public/avatars/bots/{id}.webp` (12 original lineless geometric portraits plus 38 supplied character illustrations; `BotAvatar.tsx` keeps the flat-vector SVG as an offline fallback). **Friendly** mode streams real-time depth-14 Stockfish eval and enables Hint/Undo; **Challenge** mode hides the Eval Bar and disables Hint/Undo. Active matches run `HumanizedStockfishBot` through `BotTransport`/`GameSession` in a dedicated Stockfish worker (with `Skill Level`, MultiPV softmax sampling, and opening books), play recorded sounds for both sides, trigger reactive banter (`greeting`, `opening`, `capture`, `check`, `blunder`, `brilliant`, `quiet`, `botWin`, `playerWin`, `draw`), and include `PromotionPicker`, Rematch, Change Bot, and Analyze in Game Review. On phones (`<768px`), the Bot Picker locks to `h-dvh overflow-hidden` with a slim top bar and pinned footer, and active games reuse the app-style fixed-height (`h-[80px]`) coach/bot bubble row, centered full-bleed board, captured-material strip, optional horizontal Stockfish eval bar, move strip, and 4-button bottom bar with Options sheet. Desktop (`≥768px`) keeps the full-height `#262421` right rail beside the board column (up to `760px`, viewport-height capped, 36px vertical Eval Bar on `≥1024px` in Friendly/Local modes).
- **Premoves & Result Screens:** In bot matches, dragging or tapping one of your pieces while the bot is thinking queues a Chessground premove on both mobile and desktop; a dismissible cyan chip above the board shows `Premove e2→e4`, and the queued move plays automatically once the bot reply lands and legal destinations resync. Premoves are cleared on rematch, undo, resign, history browsing, and game end. Resigning opens a confirmation dialog (coach/bot bubble, **Resign game** with a white flag / **Keep playing**) before the game ends. Win, loss, resignation and draw all use one Chess.com-inspired dark result modal: the final board stays unobstructed so the player can see how it ended (`RESULT_CARD_DELAY_MS` = `900ms` for non-checkmate endings, `CHECKMATE_SEQUENCE_TOTAL_MS` = `2500ms` on checkmate) before the full result modal opens. On **checkmate**, `ChessBoardStage` renders a two-stage Chess.com-style board sequence (`MateResultOverlay.tsx`, `isCheckmate` + `'win'`/`'loss'` `kingBadges`): **Stage 1 (`intro`, `1600ms` hold)** keeps the mated king on its flat red `square.check` tile with a large white fallen-king icon and a white "Checkmate" pill (red `#e23535` text), and puts a full flat green tile (`#81B64C`, exact winner square bounds, no radial shadow) + large white crown icon and a white "Winner" pill (`#79b14a` text) on the winner's king; **Stage 2 (`settled`, `540ms` morph)** fades out the pills (`pb-mate-pill-out`), green glow and check tile (sets effective `check: false` plus a fading red wash), and glides/shrinks the white icons into top-right corner medallions rendered from the user's supplied `apps/web/public/badges/checkmate.svg` and `winner.svg` inlined as pure `<svg>` vector paths (red `#DE2A2A` circle with white fallen-king icon on the mated king, green `#81B64C` circle with white crown+base bar on the winner), positioned with pixel `left/top/width/height` and no CSS filters or persistent transform so they stay razor-sharp. Entrance pop animations (`pb-badge-pop`, `pb-brilliant-badge-pop`, `pb-mate-icon-pop`, `pb-mate-pill-in`) use `animation-fill-mode: backwards` instead of `both` so `transform` is released after the pop and badges/SVGs never stay rasterized on a composited `scale(1)` layer. Positions play the intro once per mount (tracked by 4-field FEN + king squares); reduced-motion renders settled badges immediately. Non-checkmate endings keep the simple pop-in corner badges (crown for win, `#` for loss, `½` for draw). The full result modal then opens (share-PGN / close header, no audio-mute toggle, outcome title + reason with trophy for wins, handshake for draws, white flag for resignation, tilted crown for losses, flat confetti on wins, optional bot star rating, avatar + speech bubble, full-width green **Game Review**, and two secondary actions) while its 3-column stat-card row shuffles classification medallions in place (`pb-eval-swap`, Great / Best / Excellent / Brilliant …, with an occasional blunder, every `165ms` for `1.35s`; static under `prefers-reduced-motion`) before settling into the three real classification stat chips with animated counts (Best / Excellent / Blunder or any positive classification present), plus a "Show result" reopen pill after dismissal.
- **Settings Page:** Flat card sections with radio-style depth presets, consistent toggle rows, a flat range slider (`pb-range`), three voice-engine radio cards — Device Voice (instant, 0 MB), Kokoro Neural Voice (most natural, opt-in ~80 MB, CPU/WASM in a worker, ~5–10 s per sentence) and Piper Fast Voice (opt-in ~63 MB per voice, VITS via `@diffusionstudio/vits-web` in a worker, ~1–3 s per sentence; 5 curated English voices) — plus a BYOK AI coach card with provider, model, masked API key with show/hide/clear, local-only privacy note, and a page-scoped "Reset to defaults" action. Settings deliberately avoids cyan/teal accents: selected cards, radio checks, toggles, slider thumbs, status chips and download controls use the primary green (`#7fbf45`) or neutral warm surfaces instead. The three voice-engine cards share one fixed anatomy so controls line up across columns: radio + `13.5px` truncation-safe title, a single mono uppercase meta line ("Default · instant · 0 MB" / "Most natural · ~80 MB" / "Fast · ~63 MB"), a fixed-height (`min-h-[49px]`) three-line description, and a bottom slot (`mt-auto pt-4`) holding a full-width voice `select` plus a `34px` second row that is either a status chip (`bg-white/[0.05]`, green check, "Downloaded", icon-only trash with `aria-label`) or a green download button; download progress bar and inline error sit below the slot. Grid: `sm:grid-cols-2 xl:grid-cols-3`; between `sm` and `xl` the Piper card spans both columns with its select and download button side by side. Voice labels in `KOKORO_VOICES`/`PIPER_VOICES` are kept short (no tier/size suffix) so the closed select never truncates — size lives in the meta line and download button. Selected card = `border-[#7fbf45] bg-[#252d20]`; idle = `border-white/8 bg-[#1f1e1b]`.

## Layout & Responsive Breakpoints

- **Material 3 Mobile Motion & Navigation:** Emphasized decelerate (`cubic-bezier(0.05, 0.7, 0.1, 1)`) for entrances and emphasized accelerate (`cubic-bezier(0.3, 0, 0.8, 0.15)`) for faster exits, with `prefers-reduced-motion` preserving gentle `120ms` opacity fades.
  - **Full-Screen Mobile Pages (`MobileFullPage`):** used on phones (`<768px`) for secondary screens that deserve full space rather than a bottom sheet — `TimeControlPicker` (morphs into a centered `rounded-[28px]` M3 dialog on `md+` via `desktopModal`), Game Review summary (`MobileReviewPlayer`, `MobileAnalysisView`), Puzzle Modes (`PuzzleWorkspace`), and Top Reference Games (`OpeningExplorerWorkspace`). Uses a native `52px` top app bar with a back chevron, safe-area insets, and `.pb-page-enter` / `.pb-page-exit` horizontal transitions.
  - **Modal Bottom Sheet (`MobileBottomSheet`):** reserved for compact quick-action menus (Play **Options** and **Analysis Options**). `rounded-t-[28px]`, dynamic expanding drag handle, body scroll lock, scrim opacity synced to drag distance, pull-to-dismiss from both the handle and the top of the scroll body, and glitch-free glide-out on release past threshold.
  - **More Hub Page (`MobileMorePage`):** dedicated in-shell page (`view === 'more'`) opened from the `More` tab — app identity card plus two grouped row sets (`Library`: Import Game, Game History; `App`: Themes & Audio, Settings) with leading icon tiles, one-line descriptions, and chevrons. Each item pushes its own page with a back chevron returning to **More** (or the originating tab if opened via a header shortcut). Replaces the old bottom sheet (`MobileMoreSheet`, removed) and hamburger slide-out drawer (`MobileNavDrawer`, removed).
  - **Bottom Tab Bar (`MobileTabBar`):** five equal monochrome tabs (`Review`, `Puzzles`, `Play`, `Openings`, `More`) with a Material 3 pill indicator on the active destination (`#2e3a24` pill, `#d9f0ba` label), `pb-press` feedback, safe-area bottom padding, and `aria-label="Mobile navigation"`. It sits **in flow** as the last flex child of the phone shell (never `fixed` overlaying content); the `More` tab navigates directly to the `More` page and stays highlighted while any More destination is open.
  - **Mobile App Bar (`MobileAppHeader`):** `52px` bar with the brand mark + left-aligned `19px` extrabold title on primary tabs (contextual actions on the right: Analysis switch, Stockfish depth chip, settings gear), switching to a back chevron + title on pushed pages (More destinations, Analysis → Game Review).
  - **Phone shell:** every view renders inside a `h-[100dvh] overflow-hidden` flex column — app bar (shrink-0) + scrollable/full-height `main` (`flex-1 min-h-0`) + tab bar (shrink-0). Safe-area tokens `--pb-safe-top` / `--pb-safe-bottom` default to `env(safe-area-inset-top/bottom)` and are overridden inline by the shell (`--pb-safe-bottom: 0px` when the in-flow tab bar already consumes the bottom inset). Full-screen immersive states hide both app chrome bars and let the workspace draw its own header: active Play matches and Pass & Play (`LocalPlayWorkspace` reports `onImmersiveChange`; the Play bot picker stays in the shell with the app bar + tab bar), the loaded Game Review / Analysis player, and interactive Lessons (`LessonsWorkspace` reports `onImmersiveChange`; shell `main` drops its bottom padding so the lesson dock sits flush).
  - **Dialogs (`GameOverOverlay`, `ResignConfirmDialog`):** `rounded-[24px]` surfaces with `.pb-dialog-enter` / `.pb-dialog-exit` animations before unmount.
  - **Android back gesture & native feel:** the Capacitor shell registers `@capacitor/app` (`backButton`) plus a LIFO handler registry (`lib/mobile-back.ts`). Back dismisses open sheets, pushed pages, dialogs, promotions and workspace sub-states first, traverses real hash history (no duplicate pushes), and calls `minimizeApp()` at the Review root so state is preserved. Mobile WebView/CSS disables pinch zoom, tap highlights, chrome text selection/callouts, scrollbars and font boosting while keeping inputs and `.select-text` selectable; light haptics fire on tab/header actions and key game events.
- **Desktop (`≥1024px`):** Sticky `204px` left navigation rail (`Review`, `Play`, `Puzzles`, `Openings`, `Import`, `History` | `Themes`, `Settings`), centered board + `36px` Evaluation Bar locked to `max-w-[min(960px,calc(100dvh-74px))]` across **all** board screens (Play keeps a fixed `36px` spacer column when the Eval Bar is hidden in Bot Select or Challenge Mode so the board never resizes or jumps!).
- **Puzzles (`PuzzleWorkspace`):** 300 `chessops`-verified offline tactical puzzles (450–2450 Elo) plus online Daily/Rated puzzles, with Rated Elo tracking, theme filter, **Puzzle Rush (3m / 5m)**, **Survival** (3 strikes), Hint arrow, Solution reveal, alternate immediate mate acceptance, and one-click handoff to Game Review.
- **Opening Explorer (`OpeningExplorerWorkspace`):** Live **Lichess Masters / Community** API (`explorer.lichess.ovh`) with LRU cache + automatic **Offline ECO** trie fallback, proportional W/D/B bars, Top Reference Games, debounced live Stockfish Eval Bar, and one-click handoff to Game Review.
- **Audio & Voiceover Polish:** Sound pack cards show transparent license chips (`AGPL-3.0+` / `Local use` / `Silent`). Settings adds **Spoken move announcements**, a **BYOK Cloud TTS** configuration panel, and background next-line pre-fetching for Kokoro/Piper neural voices.
- **Tablet / Mobile (`<768px`):** Native app shell: `MobileAppHeader` + content + `MobileTabBar` (see above). No hamburger menu — secondary destinations (Import, History, Themes, Settings) live on the dedicated `More` page and open as pushed pages with a back chevron that returns to `More` (or the originating tab). Sub-screens like Time Control, Game Review Summary, Puzzle Modes, and Top Reference Games also open as full-screen pushed pages (`MobileFullPage`) rather than bottom sheets, leaving `MobileBottomSheet` only for quick contextual action menus. More pages scroll inside `main`; Review, Puzzles and Openings stay full-height zero-scroll surfaces above the tab bar.
  - **Game Review (`<1024px`, `MobileReviewPlayer`):** app bar above, tab bar below (Review active), slim coach row (flat vector `CoachAvatar` + curved-tail `CoachSpeechBubble` with inline `Retry`/`Cancel` pill and `.pb-bubble-swap`), compact top & bottom `PlayerBar` rows, **device-pixel snapped board width** (multiples of 8 device pixels + 0.01px hairline, with the cg-container centered) so the board is pixel-flush with the `12px` slim `EvalBar` (zero overhang below rank 1) at every DPR, move filmstrip, and a 4-button bottom dock (`Explain` / `Best` / `Skills` / primary `Next` with cohesive green/white focus ring). Transitions between `MobileReviewPlayer` and `MobileAnalysisView` use an opacity-only `.pb-m3-fade-through` — never a `scale()` transform, because Chessground measures the board's bounding rect at mount and a scaled ancestor would leave every piece and last-move tile a few pixels off its square. `ChessBoardStage` also re-syncs Chessground's bounds (`updateBounds` + `renderResized`) once the wrapper's untransformed layout settles.
  - **Analysis (`<1024px`, `MobileAnalysisView`):** zero-scroll `100dvh` analysis screen with match title, embedded horizontal Stockfish eval bar, live PV SAN line, full-width square board, opening strip, scrollable 2-column move list, and 5-slot bottom dock with `Options` sheet (including `Game History`) and `Summary` sheet.
- **Secondary views (`Import`, `Play`, `Themes`, `Settings`):** Share the same flat card grammar (`pb-card`, `pb-subcard`, `pb-input`, `pb-btn-*`, `pb-toggle`, `pb-tab`).

## Components

- **Primary Button (`.pb-btn-primary`):** Flat tactile CTA with `#4f7f24` fill (4.78:1 AA contrast with `#ffffff` text), `0 4px 0 #2f4d14` lip, hover `#5c912d`, `:active` `translateY(3px)`.
- **Secondary & Ghost Buttons (`.pb-btn-secondary`, `.pb-btn-ghost`):** Secondary uses `#3f3b36` fill, `#f3f0e9` ink, `0 3px 0 #1a1817` lip; Ghost uses transparent fill with `#3a3732` hover.
- **Inputs (`.pb-input`):** `#1c1b19` fill, `#f3f0e9` ink, `#918b80` placeholder (5.09:1 AA contrast), green focus border/ring.
- **Toggles & Sliders (`.pb-toggle`, `.pb-range`, `.pb-range-arrow`):** 40×22px pill toggle (`44px` hit area) using `--color-accent-green` (`#7fbf45`) when checked; `.pb-range-arrow` dynamically tracks the user's chosen `--arrow-preview` color.
- **Coach Bubble (`CoachCard.tsx`, `CoachSpeechBubble.tsx`):** Warm muted off-white `#e7e3da` surface with `#1c1b19` primary ink (13.44:1 AA), `#4a463f` secondary ink (7.32:1 AA), and `#d5cfc4` hairline borders to prevent glare in the dark studio.
- **Classification Badges (`ClassificationBadge.tsx`):** Circular SVGs from `apps/web/public/badges/` at 22px (`sm`), 28px (`md`), 40px (`lg`), plus 13px micro-badges in `EvalGraph`.

## Craft Floor Rules

- Zero kickers or eyebrows above headings.
- Zero gradient text, glossy button fills, neon halos, or decorative colored dots (including nav active dots and status dots).
- Zero one-sided accent bars on rounded containers (use full hairline borders, soft flat surface tints, or leading icon badges).
- Icon set (`NavIcons.tsx`): supplied high-resolution artwork converted to optimized transparent WebP in `apps/web/public/icons/` (`logo.webp`, `review.webp`, `play.webp`, `themes.webp`, `settings.webp`, `learn.webp`, `puzzle.webp`, `checkmate.webp`) paired with inline `currentColor` SVG action/control glyphs (`GameReviewIcon`, `NewBotIcon`, `RematchIcon`, `BackIcon`, `CloseIcon`, `FirstIcon`, `LastIcon`, `PrevIcon`, `NextIcon`, `PlayGlyphIcon`, `HintIcon`, `ResignIcon`, `UndoIcon`, `RedoIcon`) so hover/active states tint cleanly at full contrast; coach portraits use optimized 256×256 transparent WebP (`coach-male.webp`, `coach-female.webp`); flat 2D vector glyphs for Import, Game Review CTA, Flip, Branch, and Pause; move-classification medallions (`ClassificationBadge.tsx`) render the supplied circular SVG badge set from `apps/web/public/badges/` (`best`, `brilliant`, `great`, `excellent`, `good`, `book`, `inaccuracy`, `mistake`, `miss`, `blunder`, `forced`) at 22px `sm`, 28px `md`, 40px `lg` with a subtle dark rim on-board for contrast; the on-board badge scales with the square (`clamp(20, round(square × 0.40), 44)px`) and its centre sits near the square's top-right corner; `lucide-react` only for small utility icons without supplied artwork.
- Move-list cells always reserve the 19px classification-badge slot so SAN text stays column-aligned even when a move has no visible badge.
- Coach rows in mobile Play/Review have fixed heights (`h-[80px]` / `h-[112px]`) with `line-clamp` on the bubble text so changing commentary never shifts the board's Y position.
- Clean flat surfaces with hairline borders; elevation shadows only on the board frame, panel shell and primary cards.
