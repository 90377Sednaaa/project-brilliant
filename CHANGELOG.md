# Changelog

All notable changes to **Project Brilliant** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

---

## [0.6.0] — 2027-01-01

### Added
- **Stockfish 19 Full NNUE engine choice** (`stockfish-engine.ts`, `engine.ts`, `SettingsPanel.tsx`, `BrilliantApp.tsx`, `setup-assets.mjs`):
  - Choose between **Stockfish 19 Lite** (~1.8 MB, instant multi-worker review) and **Stockfish 19 Full** (~99 MB NNUE, maximum precision) in Settings → Engine, with live download progress reporting (`MessageChannel`) and on-demand CDN fallback so Android APKs stay lean (~5.6 MB).
  - Engine-aware Game Review strength time estimates (`getReviewPresetTimeLabel`) dynamically update between Lite (`~1 sec` / `~2 sec` / `~8 sec` / `~30 sec`) and Full (`~3 sec` / `~9 sec` / `~30 sec` / `~1 min 30 sec`).
- **Complete mobile Play a Friend experience** (`PlayFriendWorkspace.tsx`, `LocalPlayWorkspace.tsx`, `friend-room.ts`):
  - Added mobile lobby switcher, move-browsing filmstrip, captured material & material diff, checkmate reveal animations (`kingBadges`), shareable Capacitor Android room links, and direct mid-game & post-game **Game Review** handoff.

### Changed
- **Adaptive two-pass Game Review engine optimization** (`stockfish-engine.ts`, `engine.ts`, `review.ts`, `bots.ts`):
  - Rebuilt client Game Review with a persistent 2,500-entry LRU evaluation cache, parallel MultiPV=1 reverse-order TT-warm sweeps, decided-position short-circuits, and targeted MultiPV=2/3 refinement (including after-move **Tricky (`!?`)** refinement).
  - Wired `analysisMaxTimeSec`, `analysisMultiPv`, and calibrated `UCI_LimitStrength` + `UCI_Elo` bot strength end-to-end, fixed **Maximum** depth tracking (Depth 26), and added **Tricky (`!?`)** support across EvalGraph, MobileReviewSummary, GameOverOverlay, and board callouts (`#A855F7`).
- **Chess.com-style Win / Loss / Brilliant / Tricky / Great board tiles** (`BrilliantMoveOverlay.tsx`, `MateResultOverlay.tsx`, `ChessBoardStage.tsx`, `globals.css`):
  - Removed yellow `last-move` tinting behind special classification/outcome squares and tuned translucent tile opacity (`0.80`) so pieces remain subtly visible underneath.
- **Hardened OPEN / MID / END phase detection & grading** (`review-insights.ts`):
  - Hardened opening/middlegame/endgame boundaries with home-color `isBackrankSparse`, Lichess 2×2 `computeBoardMixedness`, Stockfish tapered endgame scoring, custom FEN support, honest `book` grading for book-only openings, and blunder-capped phase grades.
- **Mobile Settings UI/UX overhaul** (`SettingsPanel.tsx`, `BrilliantApp.tsx`, `globals.css`):
  - Replaced overflowing mobile tabs with a sticky 4-column segmented bar (`Engine`, `Voice`, `AI Coach`, `Data`), unified duplicate engine/strength selectors into 2-column engine cards + a 2×2 strength grid + 1-tap Live Analysis segmented pills, upgraded all toggles to full-row 48px switches and all controls to ≥44px touch targets, fixed AI Coach horizontal overflow and range-slider vertical scroll (`touch-action: pan-y`), and portaled mobile confirmation sheets to `document.body`.

---

## [0.5.1] — 2026-12-31

### Fixed
- **Great / Brilliant / Checkmate / Winner tile wash layering** (`BrilliantMoveOverlay.tsx`, `MateResultOverlay.tsx`): Raised all intro tile washes from `z-[3]` to `z-[12]` (above Chessground's sliding `piece.anim` `z-index: 8`) and restored solid opaque washes (`opacity: 1`) so animating pieces stay cleanly covered during the intro flash and reveal smoothly on settle.
- **Winner & Checkmate intro centering** (`MateResultOverlay.tsx`): Centered `introCy` at exact `(cr.row + 0.5) * sq` instead of `0.57` / `0.60`, and vertically centered `WinnerGlyphGroup` (`translate(0 2)`) and `WinnerGlyphSvg` (`viewBox="14 22 72 56"`).

---

## [0.5.0] — 2026-12-31

### Added
- **Tricky (`!?`) move classification** (`types.ts`, `themes.ts`, `review.ts`, `coach-templates.ts`, `tricky.svg`, `ClassificationBadge.tsx`, `review-insights.ts`):
  - Flags sharp, playable moves where the opponent has only one narrow reply (large win-probability gap between #1 and #2 responses), with a purple `#A855F7` medallion and predetermined spoken/written coach lines.
- **Engine Strength & Analysis settings** (`types.ts`, `engine.ts`, `storage.ts`, `SettingsPanel.tsx`):
  - Added the **Maximum** review preset (`Depth 26 · MultiPV 3 · ~1 min 30 sec · 3560 Rating`) and labeled all presets with approximate time and strength.
  - Added **Game Review** (`Chess Engine` + `Strength` selector) and **Analysis** (`Chess Engine`, `Maximum Time`, `Number of Lines` `1–5`) sections in Settings → Engine.

### Changed
- **Larger evaluation badges & inner SVG glyphs** (`ChessBoardStage.tsx`, `ClassificationBadge.tsx`, `public/badges/*.svg`, `BrilliantMoveOverlay.tsx`):
  - Scaled inner SVG glyphs from `2.75` (~66%) to `3.6` (~86%) across all 12 evaluation medallions and inline `Great`/`Brilliant` morph SVGs.
  - Increased on-board badge sizing (`0.415 → 0.50 × squarePx`, max `54px`) and UI badge sizes (`xs: 20, sm: 25, md: 32, lg: 44`).

### Fixed
- **PlayerBar vertical alignment** (`PlayerBar.tsx`): Only renders the captured-pieces row when pieces are captured or material advantage is positive, centering player names and ratings cleanly beside the avatar.
- **Great / Brilliant intro tile wash** (`BrilliantMoveOverlay.tsx`): Uses translucent `0.52` wash opacity during intro so the piece on the destination square remains visible.
- **FEN import handling** (`ImportHub.tsx`, `BotPickerPanel.tsx`): Handles quoted and 2–6 field FENs cleanly and displays the standard starting FEN (`rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`) in placeholders.

---

## [0.4.9] — 2026-12-31

### Added
- **Dynamic Game Review AI detection & template filling** (`motifs.ts`, `coach-templates.ts`, `coach.ts`):
  - Expanded 4-state deterministic motif detection with pin-aware Static Exchange Evaluation (SEE): **hanging pawns** (with opening-gambit and safe-trade false-positive guards), **hanging pieces**, **bad trades / losing exchanges**, **missed free captures**, **trapped pieces**, **overloaded defenders**, **deflection**, **f2/f7 attacks**, **king safety**, **promotions**, **simplification**, and **sacrifices**.
  - Dynamic written Coach templates fill exact piece, square, refutation, and stronger-move slots while naming pieces in plain English (e.g. **Bishop to d7**, **King to f8**, **Knight takes e4**, **Castling kingside**) across headlines, explanations, What-If cards, and retry hints.
  - Added a finite, coordinate-free predetermined spoken voice catalog (`SPOKEN_COACH_CATALOG`) keyed by `(classification, motif, piece)` so recurring coaching lines reuse the exact same TTS audio across games.
- **Persistent IndexedDB TTS audio cache** (`tts-cache.ts`, `tts-engine.ts`, `SettingsPanel.tsx`, `storage.ts`):
  - Automatically saves synthesized audio clips for **Kokoro**, **Piper**, and **BYOK Cloud TTS** in a dedicated `project-brilliant-tts-cache` IndexedDB store (split metadata/binary stores, 60 MB / 450-clip LRU eviction, silent fallback in private mode).
  - Cache-first playback replays saved voice lines instantly via Web Audio without waiting for Kokoro/Piper WASM models to warm up.
  - Aligned **Listen / Explain** with auto-read and prefetch (`spokenText`), updated mobile review bubbles to display motif-specific headlines, and added a **Cached voice lines** status & **Clear cache** control in Settings → Voice.

---

## [0.4.8] — 2026-12-28

### Fixed
- **Empty AI Coach replies on free & reasoning models** (`coach.ts`, `byok-test.ts`, `CoachCard.tsx`):
  - Auto-detects likely reasoning/free models (OpenRouter `openrouter/free` and `*:free`, Qwen3, Nemotron, GPT-OSS, o1/o3/o4/GPT-5, DeepSeek Reasoner, Magistral) and raises the default output cap from `220` to `1200` tokens so hidden thinking tokens do not starve the final answer.
  - Auto-retries once with `2048` tokens when a provider returns empty content with `finish_reason: "length"`, Gemini `MAX_TOKENS`, or populated `reasoning` / `reasoning_content`.
  - Uses OpenRouter's native `reasoning` payload (`{ enabled: false }` for `Off`, `{ effort }` for `Minimal`–`High`), strips `<think>...</think>` blocks, skips `thought`/`thinking`/`reasoning` content parts, and falls back to `choices[0].text`.
  - `resolveByokCoachModel` now resolves an empty model field using the inferred provider preset (e.g. `openrouter/free` for OpenRouter instead of `gpt-4o-mini`) across `createByokCoachProvider`, `testByokCoachConnection`, and `CoachCard`'s cache key.
  - Raised BYOK timeout from `20s` to `30s` and improved empty-response errors when token limits or content filters trigger.

---

## [0.4.7] — 2026-12-28

### Added
- **BYOK AI Coach provider presets & thinking levels** (`coach.ts`, `SettingsPanel.tsx`, `byok-test.ts`, `storage.ts`, `CoachCard.tsx`):
  - One-tap provider presets for **Google Gemini, OpenRouter, Groq, Cerebras, OpenAI, DeepSeek, Mistral, Ollama and Custom OpenAI-compatible** endpoints, each pre-filling the endpoint URL, default model, model list, free-tier badge and API-key link.
  - Live model loading (`fetchByokCoachModels`) from the provider's `/models` endpoint with free models sorted first, plus manual model override and custom endpoint support.
  - Thinking-level control (`Default / Off / Minimal / Low / Medium / High`) mapped to Gemini `thinkingConfig` and OpenAI-compatible `reasoning_effort` where supported, with matching token budgets and cache keys; connection tests use the same provider params.
  - New preset/thinking fields persist locally with existing BYOK keys (still excluded from backups).
- **Faster TTS start & smoother playback** (`tts-text.ts`, `tts-engine.ts`, `BrilliantApp.tsx`):
  - Opening sentence is split to a shorter first chunk (≤88 chars) so local neural voices (Kokoro/Piper) start speaking sooner while the rest synthesizes.
  - Web Audio API playback (`AudioBufferSourceNode`) with pre-decoded chunks replaces per-chunk `<audio>` elements for gapless output (HTMLAudio fallback), and the AudioContext is unlocked synchronously inside the user gesture before awaiting WASM synthesis so Android WebView autoplay policies don't block playback.
  - Prefetch is capped to the first 2 chunks per line and superseded prefetch jobs are cancelled when moving to a new move (`cancelPrefetch`), preventing background synthesis from delaying the current line.
- **GPU-composited mobile motion** (`globals.css`, `MobileBottomSheet.tsx`, `MobileAppHeader.tsx`, `MobileTabBar.tsx`):
  - View/sheet/page transitions use `translate3d` with `will-change` during animation; bottom-sheet drag caches sheet height and transforms with `translate3d` to avoid per-move layout reads.

### Changed
- **Lower-latency downloadable TTS & smoother mobile shell** (`tts-text.ts`, `tts-engine.ts`, `BrilliantApp.tsx`, `MobileBottomSheet.tsx`, `MobileAppHeader.tsx`, `MobileTabBar.tsx`, `globals.css`):
  - Shorter opening speech chunks (`88` chars) so Kokoro and Piper start speaking faster while later chunks synthesize behind playback (`220` chars).
  - Switched local neural TTS playback from per-chunk `Blob`/`new Audio()` to a shared Web Audio API (`AudioContext` + `AudioBufferSourceNode`) player with decoded buffer caching and automatic `HTMLAudioElement` fallback, eliminating sentence-transition gaps.
  - Added Kokoro WASM kernel warmup, idle-scheduled voice warmup (`requestIdleCallback`), and stale-prefetch cancellation with capped per-move prefetch chunks so rapid stepping never clogs the worker.
  - Cached bottom-sheet height once at drag start, scoped `will-change: transform` to active drags/transitions, switched sheet/page/view keyframes to GPU `translate3d`, and added `contain: layout style` on mobile header/tab chrome.

### Fixed
- **Mobile Game Review summary UI** (`MobileReviewSummary.tsx`, `MobileReviewPlayer.tsx`, `MobileAnalysisView.tsx`, `BrilliantApp.tsx`):
  - Tapping a key moment, **Retry**, or **New Game** inside the full-screen summary now dismisses the summary overlay (`onAfterNavigate`) so the jumped move / retry state is immediately visible instead of the summary staying on top.
  - Phase accuracy table is now fluid on narrow phones (`minmax()` name column, 14px classification badges, `whitespace-nowrap` values, tighter gaps) so names truncate cleanly and percentages/badges no longer wrap or overflow.
  - Estimated-rating labels truncate, the summary body no longer scrolls horizontally, and the sticky Share/New Game footer sits above rows (`z-10`) with extra gesture-bar padding.
- **Native dark fallback**: `activity_main.xml` sets `#22211f` directly on the CoordinatorLayout and WebView so no light/legacy splash color can show through during layout or insets.

---

## [0.4.6] — 2026-12-28

### Fixed
- **Removed the teal splash strip at the top of the Android APK** (`styles.xml`, `res/drawable*/splash.png`):
  - The launch theme inherited `Theme.SplashScreen` with the legacy teal `@drawable/splash` background, and because no splash plugin calls `SplashScreen.installSplashScreen()`, `postSplashScreenTheme` was never applied — leaving the teal pawn splash drawable visible in the exposed status-bar/inset area above the WebView (also affecting pushed screens such as the Game Review summary).
  - `AppTheme.NoActionBarLaunch` now extends the dark `AppTheme.NoActionBar` directly with a `#22211f` window background and native Android 12+ splash attributes (`android:windowSplashScreenBackground = #1b1a18`, `android:windowSplashScreenAnimatedIcon = @mipmap/ic_launcher`), so cold starts are dark with the app icon and no teal ever appears behind the UI.
  - Deleted the 26 unused teal `splash.png` assets across all density buckets (~1 MB smaller APK).

---

## [0.4.5] — 2026-12-28

### Added
- **BYOK AI Coach hardening** (`coach.ts`, `CoachCard.tsx`, `byok-test.ts`):
  - Requests now have a 20s timeout composed with cancellation, retry up to 2× on 429/5xx/network errors with exponential backoff + jitter (honoring `Retry-After`), and clear provider errors (401/403 key, 404 model/endpoint, 429 quota, 5xx) with API-key redaction.
  - Endpoint URLs are validated (`https://`, plus `http://localhost` / `127.0.0.1` for local servers); defaults aligned to `gemini-2.5-flash` and `gpt-4o-mini`.
  - Prompts are leaner: PV/refutation lines capped at 8 plies, motifs at 4, follow-up questions at 300 chars, and shared coach rules moved to a system instruction. Gemini now receives `systemInstruction` + `generationConfig` (`temperature 0.4`, `maxOutputTokens 220`); OpenAI-compatible sends a system + user message.
  - CoachCard adds a 64-entry reply LRU cache, in-flight request dedupe, and per-request AbortController cancellation (move/config change, unmount, manual ask supersedes auto) — no more repeat paid calls when stepping back or stuck auto-loading. AI replies are checked with `validateCoachResponseSan` and flagged if they mention moves that cannot be verified against the position.
  - Connection test now has a 10s timeout/abort and better errors; added **Test connection** for BYOK Cloud TTS in Settings.
- **Faster, more efficient TTS** (`tts-engine.ts`, new `tts-text.ts`, `BrilliantApp.tsx`, `LessonsWorkspace.tsx`):
  - New chess-notation-safe sentence chunker (≤220-char chunks; protects SAN/UCI, decimals, move numbers and abbreviations).
  - Kokoro and Piper now use **chunked pipelined synthesis/playback**: the first sentence starts playing as soon as it is synthesized while later chunks are generated in the worker, with a single in-flight request, a priority queue (speak chunks jump ahead of prefetch chunks), a 96-chunk LRU audio cache, and clean `stop()` that resolves pending speech and drops queued prefetch work.
  - Piper gains `warmup()` (preloads runtime + active voice session); Kokoro init is idempotent and fixes the prefetch-before-init race; failed CDN imports/worker crashes now reset cleanly instead of staying broken.
  - BYOK Cloud TTS adds a 30s timeout, AbortController cancellation on stop, provider error details, `onError` propagation, HTTPS-or-localhost validation, a 16-entry blob cache and deduped prefetch (one request per line to avoid double billing).
  - Game Review now prefetches the current + next move's spoken text and the full Explain text even when auto-read is off; Lessons prefetch the current + next step; the active downloadable voice warms on startup. TTS failures surface a concise notice instead of failing silently.
- **Settings Voice tab clarity:** Kokoro labeled “Best quality · slower on CPU” and Piper “Fastest · CPU” (~3–5× faster synthesis), Piper shows active/ready state and downloaded voice count; BYOK Cloud TTS panel documents the endpoint shape and model examples.

### Fixed
- **Service worker no longer deletes downloaded TTS models**: activation now only retires old `pb-shell-*` caches, preserving transformers.js/Kokoro weight caches (`transformers-cache`) across app updates.
- **Backups no longer export BYOK API keys**: `buildBackup()` strips `byokCoach`/`byokTts`, and `applyBackup()` strips any keys from older/foreign backups; the Data & privacy card documents this.
- Fixed stale BYOK TTS voice/playback state races and worker-error recovery in the TTS engine.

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
