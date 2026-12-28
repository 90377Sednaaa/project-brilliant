# Changelog

All notable changes to **Project Brilliant** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

---

## [0.4.4] — 2026-12-28

### Changed
- **Faster Stockfish Game Review** (`stockfish-engine.ts`, `BrilliantApp.tsx`):
  - Game Review now runs MultiPV 2/3 at the selected preset depth in a **single pass** instead of a MultiPV 1 pass followed by a deeper (depth + 2, doubled node-cap) MultiPV refinement pass. This removes duplicate searching on most positions — roughly **2–3× faster on complex middlegames** (e.g. Balanced depth 18 MultiPV 2 ≈ 0.45–0.86 s per position vs depth 20 MultiPV 2 ≈ 1.3–3.0 s) — and gives every analysed position a consistent second-best line for Brilliant/Great detection, matching the “Depth 18 · MultiPV 2” preset label.
  - Added a warm pool for auxiliary review workers so they are reused across reviews instead of recompiling Stockfish WASM every time.
  - Starting a review now hands the warm live-evaluation worker over to Game Review instead of compiling a second WASM instance while the first sits parked.
  - Worker scaling: up to 3 parallel workers on high-end phones (8+ cores, 8 GB class memory), up to 6 on 12+ core desktops with 8+ GB, and multi-threaded builds use up to 8 Stockfish threads.
  - Review progress is a single continuous “Analyzing X / Y positions” pass (no separate tactics-refinement phase).

---

## [0.4.3] — 2026-12-28

### Added
- **Proper Android back gesture / hardware back handling** (`@capacitor/app`, `mobile-back.ts`, `BrilliantApp.tsx`):
  - Registered the Capacitor App plugin so predictive back and hardware back no longer finish the Activity immediately.
  - In-app back now dismisses open sheets, full-screen pages, dialogs, promotions, resign confirmations, game-over cards and result overlays first.
  - Workspace-aware back: exits an active lesson to the course hub, pauses an active bot match back to the bot picker, closes puzzle/opening/friend sub-states and leaves active friend rooms to the lobby.
  - Back traverses real history instead of pushing duplicate entries (fixes the More hub ↔ secondary view back loop); at the root Review view it minimizes the app to the background (`minimizeApp`) so state is preserved.
- **Native haptics permission** (`AndroidManifest.xml`) so light haptic ticks work on tab switches, header actions and in-game feedback.

### Changed
- **Smoother, more native Android shell** (`MainActivity.java`, `capacitor.config.ts`, `styles.xml`):
  - Dark-only theme (`Theme.AppCompat.NoActionBar`), explicit `SystemBars` dark style with native inset handling, no system-bar contrast scrims, and a `#22211f` window background to remove light flashes between splash and UI.
  - Disabled WebView pinch/double-tap zoom and popup windows; enabled offscreen pre-rasterization and disabled nested scrolling for smoother board scrolling.
  - Removed unused Keyboard/SplashScreen plugin config blocks.
- **Mobile web native-feel layer** (`globals.css`, `layout.tsx`, `MobileTabBar.tsx`, `MobileAppHeader.tsx`, `MobileReviewSummary.tsx`, `chessground.base.css`, `haptics.ts`):
  - Disabled viewport zoom, tap-highlight flashes, text selection/callouts on app chrome (inputs and `.select-text` stay selectable), image drag, font boosting and visible mobile scrollbars.
  - Added overscroll containment and momentum scrolling on app scroll containers, snappier mobile view/sheet/dialog transitions, and solid (non-blurred) sticky review footer.
  - Scoped piece GPU layers to active drag/animation only.
- **Board scroll performance** (`ChessBoardStage.tsx`): scroll measurements are coalesced to one per animation frame and skipped while the board is off-screen.
- **Bottom sheet drag** (`MobileBottomSheet.tsx`): attached a non-passive `touchmove` listener so pulling the sheet down no longer fights page scrolling in React 19 / Android WebView.

---

## [0.4.2] — 2026-12-28

### Fixed
- Black pieces now leave a black move trail instead of a white one, while white piece trails and cyan trail mode stay unchanged (`ChessBoardStage.tsx`).
- Mobile interactive lessons layout: board sized to fit the available viewport space, coach explanation bubble aligned with the dark-studio design tokens and internally scrollable instead of being clipped by the bottom action dock, plus a cleaner compact header and safe-area handling.

---

## [0.4.1] — 2026-12-27

### Fixed
- **Instant, consistent piece grabbing** across touchscreens, hybrid laptops, and desktop (`ChessBoardStage.tsx`, `globals.css`):
  - Removed Chessground's `3px` drag deadzone and touch-only `autoDistance` deferral (`distance: 0`, `autoDistance: false`, `blockTouchScroll: true`) so movable pieces grab immediately on press while keeping tap-to-move intact.
  - Added `touch-action: none` and `-webkit-tap-highlight-color: transparent` on `cg-board` to prevent scroll-vs-drag hesitation in mobile browsers and Android WebView.
  - Fixed dropped touch drags landing on highlighted destination squares by pinning `square.move-dest` to `pointer-events: none` so `touchstart` and `touchend` always share `cg-board` as target.
  - Added subtle centered lift feedback on `piece.dragging` (`width`/`height: 13.5%`, `margin: -0.5% 0 0 -0.5%`) without drifting off Chessground's `transform: translate(...)` coordinates, with `prefers-reduced-motion` support.
- **Service Worker cache bust** (`sw.js`): bumped cache name to `pb-shell-v4` and switched unhashed static asset revalidation to `fetch(req, { cache: 'no-cache' })` so returning users immediately receive the updated `brilliant-hd` chess piece set.

---

## [0.4.0] — 2026-12-27

### Added
- **50 Opening Lessons & 500 Real-Game Challenges** (`opening-types.ts`, `openings-extra.ts`, `opening-lessons.ts`, `opening-challenges-pack.json`):
  - Expanded from 24 to **50 curated lessons** (**37 Openings + 13 Gambits**, including *Alien Gambit*, *Fried Liver*, *Stafford*, *Englund*, *Evans*, *King's Gambit*, *Sicilian Dragon*, *Najdorf*, *Catalan*, *Nimzo-Indian*, *Grünfeld*, *Caro-Kann*, *London System*, and more) with **Learn**, **Practice**, and **Challenge** modes.
  - **500 offline challenges (`10` per opening):** **100 handcrafted real-game scenario challenges** (with **Game Scenario**, **Typical Continuation**, and **Avoid** breakdowns) plus **400 unique Stockfish-verified human-game puzzles** bundled offline (`89.8 KB`) from `Lichess/chess-puzzles` (`OpeningTags`).
  - Instant search bar (`Search 50 openings & gambits…`), `0/50` lessons & `★ 0/500` challenge counters, compact 10-pip challenge progress bar, `~rating` badges for real-game puzzles, and non-spoiling hints.
- **Play a Friend (WebRTC P2P)** (`friend-room.ts`, `PlayFriendWorkspace.tsx`):
  - Zero-backend multiplayer compatible with static Firebase Hosting and Capacitor Android APK using **PeerJS WebRTC DataChannels**.
  - Unambiguous 6-character room codes, shareable `#play?room=XXXXXX` auto-join links, persistent player username (`pb_player_username_v1`), White / Random / Black color tiles, 6 quick time controls (`1 min`, `3+2`, `5 min`, `10 min`, `15+10`, `No Timer`), synchronized clocks, draw offers, resign confirmation, color-swapping rematch, Game Review handoff, and auto-save to History.
  - Added custom `Play a Friend` icon (`play-friend.webp`) to the desktop **Play** hover flyout and a **Bots | Friend | Local** switch on mobile.
- **New `brilliant-hd` default piece set** (modern HD WebP) and **custom flat 2D navigation icons** (`daily-puzzle.webp`, `puzzle-rush.webp`, `custom-puzzles.webp`, `survival.webp`, `pass-play.webp`, `play-friend.webp`).
- **Minimalist 4-item hover-flyout desktop sidebar** (`Play`, `Puzzles`, `Learn`, `More`) with subtle bottom utility links (Settings, Android APK, GitHub).
- **Chess.com-inspired Play Bots sidebar** with pause/continue resume, tier accordion, sliding Options drawer, custom FEN validation, and solid White / diagonal split Random / Black king tiles.
- **Chess-stylized README & refreshed screenshots** covering desktop and mobile features.

### Changed
- **Android WebView & mobile performance optimizations** (`MainActivity.java`, `AndroidManifest.xml`, `BrilliantApp.tsx`, `LocalPlayWorkspace.tsx`, `globals.css`):
  - Disabled Service Worker registration inside Capacitor native apps (`Capacitor.isNativePlatform()`) to eliminate SW IPC overhead on locally bundled assets.
  - Enabled explicit `hardwareAccelerated="true"`, `largeHeap="true"`, `LAYER_TYPE_HARDWARE`, `RENDERER_PRIORITY_IMPORTANT`, `OVER_SCROLL_NEVER`, disabled WebView scrollbars, and set `#2f2d2a` launch background.
  - Deferred and throttled the live Stockfish eval bar on mobile/native (`260ms` delay, `depth 10`, `60k` nodes, `200ms` progress throttle).
  - Removed heavy blur shadows from the mobile board shell, added `contain: layout style` and piece GPU layer hints, and scoped `backdrop-blur` to `md:` on overlays.
- **Puzzles, Opening Explorer & UI polish:**
  - Removed the floating premove pill on mobile (keeping clean red board highlights).
  - Polished the Opening Guide `All | Openings | Gambits` filter bar and Import source tabs with subpixel-aligned sliding active thumbs (fixing the delayed white border flash in `ImportHub.tsx`).
  - Improved contrast on the white coach bubble move pill (`bg-[#e7f2dc] text-[#2c5611]`).
  - Cleaned up Lichess 401 fallback notice in Opening Explorer (`Info` icon, accurate active source badge).
  - Enlarged desktop board framing to match Chess.com proportions.

### Fixed
- Eliminated premove double-timer race and properly forwarded `isPremove` on promotion premoves.
- Prevented dev-mode React Hydration errors caused by Service Worker caching unhashed Turbopack chunks.
- Cleared stale Chessground bounds on capture-phase touch/mouse events to fix mobile hit-target drift.
- Fixed Android release version bump (`versionCode 5`, `versionName "0.4.0"`).

---

## [0.3.0] — 2026-12-27

### Added
- **In-app Update Checker** in mobile Settings (`Check for update`).

### Changed
- **Puzzles UX overhaul:** hid tactic spoilers before solving, improved hierarchy, standardized `Reveal` + `Eye` icon, added accessible live announcements, and simplified unlimited practice UI.
- Refined `RematchIcon`, `GameOverOverlay`, and `BrilliantMoveOverlay` animations.

### Fixed
- Fixed move classification badge SVG `viewBox` clipping on the board.
- Improved mobile **Play Bots** layout to reduce clutter and prioritize the bot grid.

---

## [0.2.1] — 2026-12-24

### Added
- Expanded offline puzzle catalog to **300 puzzles** plus Lichess and Chess.com Daily puzzle APIs.
- Interactive Lessons, review variations, and guided Game Review audit improvements.

### Fixed
- Review CTA arrow placement (`Next` / `Resume`), retry resume label, and text contrast.
- Matched desktop classification badge scale and corner inset on the board.
- Updated CI workflows to use Node.js 24 and accept Android SDK licenses directly.

---

## [0.2.0] — 2026-12-20

### Added
- Native-style mobile phone shell with bottom tab bar (`Review`, `Puzzles`, `Play`, `Openings`, `More`), `More` hub, and full-page sub-screens.
- Classification badge shuffle animation inside the game-over result modal.

### Fixed
- Locked board overlays to square geometry, honored custom arrow opacity/hue, and refreshed badges and result modal.

---

## [0.1.0] — 2026-12-20

### Added
- Initial public release of **Project Brilliant** (`AGPL-3.0-only`).
- Local-first **Stockfish 19 Lite WASM** Game Review, Virtual Coach, move classifications, and Advantage Graph.
- Play vs **50 tiered bots**, Face-to-Face Tabletop **Pass & Play**, time controls, Opening Explorer, Puzzles, Import Hub, Game History, Themes, and custom sound packs.
- Firebase Hosting CI/CD and Capacitor Android APK GitHub Actions workflows.
