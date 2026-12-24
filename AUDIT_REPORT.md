# Project Brilliant — UI/UX, Features & Motion Audit

**Benchmark:** Chess.com (live web + mobile web, logged-out, 24 Dec 2026)
**Audited build:** local `HEAD` `ed13141` at `http://localhost:3000` + deployed `https://project-brilliant-chess.web.app`
**Date:** 24 December 2026
**Scope:** Read-only audit — no application code was modified. Evidence: Playwright (Chromium 1255) at 1440×900, 820×1180, 390×844, 360×640; code review; live production smoke tests.
**Raw evidence:** `.workbuddy-ai/audit-2026-12-24/` (`desktop-results.json`, `verify-results.json`, `responsive-results.json`, `mobile-results.json`, `mobile2-results.json`, `mobile3-results.json`, `live-reduced-results.json`, `chesscom-results.json`, and `shots/`).

---

## 1. Executive Summary

Project Brilliant is **not an AI-slop interface**. It has a clear, intentional Chess.com-familiar "Operate" identity, a genuinely fast local Stockfish 19 review (44 plies at Balanced depth 18 in **6.9 s** on desktop), strong board ergonomics, and an unusually broad feature surface for its stage. The foundation is worth building on.

However, the audit found **two blocking defects** and a cluster of parity/accessibility gaps that will be obvious to the Chess.com users this product targets:

1. **The #1 headline flow is broken on the deployed web app.** Pasting the documented Chess.com sample URL (`https://www.chess.com/game/live/190011007216`) fails in production with `Could not import game from Chess.com (Failed to fetch)`. The web client falls back to `http://localhost:4000`, which browsers block from the HTTPS deployment (`api-client.ts:24-25`). PGN import still works.
2. **Retry Mistakes — one of the three pillars Chess.com itself markets — is broken in two ways.** On a correct retry (9…Nc5 → Bb4+), the coach says "Nice find! Bb4+ keeps you right on track", but the board still shows the original mistake (knight on c5, last-move highlight c5/d7, active row 9…Nc5). After any wrong retry attempt, the position flips to the opponent's turn and retry stops accepting moves (`BrilliantApp.tsx:358-365, 824-851`).
3. **Keyboard users are actively blocked.** With focus on any button, `Space` does not activate it — the global review shortcut hijacks it and starts auto-play. `Ctrl+F` flips the board. Verified at runtime (`BrilliantApp.tsx:600-638`).
4. **Core contrast and responsive gaps.** White text on the primary green CTA measures **2.22:1** (`#7fbf45`) to **2.41:1** (`#81b64c`); coach classification labels are as low as **1.68:1** (white on Inaccuracy yellow). At 768–1023 px (tablet) the app shows the mobile review player with no Analysis switch, no flip/import actions, no header and no `h1`.
5. **The review loop is still a ply-stepper, not a guided coach.** `keyMomentPlies` is computed in the engine but never used in the UI. At the end of the game the desktop CTA becomes "Re-run Game Review". Good (4) and Book (5) moves disappear from the summary pills, and the end-of-review state still says "Ready to review your game. Run Game Review…".

### Top 5 opportunities (impact order)

| # | Opportunity | Why it matters vs Chess.com |
|---|---|---|
| 1 | Fix production import + Retry state machine | Without these, the two promises that differentiate the product ("paste any Chess.com game", "retry your mistakes") fail on first use. |
| 2 | Build a guided **Key Moments** review flow + real Summary | Chess.com's Game Review is a curated lesson through turning points, with per-player accuracy, phase splits, and a clear end state. PB currently makes users step through every ply and ends on "Re-run". |
| 3 | Make CoachCard a real two-way coach | Desktop has no Listen / Explain / Ask-AI controls at all; BYOK only auto-fires on every move (cost trap); mobile "Explain" is audio-only. |
| 4 | One responsive system + one design-token source | Four breakpoint definitions (767/768/1023/1280) create the tablet dead zone; docs, `.impeccable/design.json` and CSS disagree on font, default pieces, sound pack and catalog counts. |
| 5 | Ship accessibility and motion hygiene | Fix CTA/badge contrast, dialog focus traps, keyboard guards, 8–28 px touch targets, and JS-driven motion that ignores `prefers-reduced-motion`. |

### What is already working

- **Engine speed and feedback:** 45 positions analyzed in 6.9 s (Balanced, 4 workers); progress shows position count and %, cancel works, and the board plays through the game while analyzing.
- **Board craft:** locked board geometry across Review / Play / Puzzles / Openings, 10 board themes, 7 piece sets, custom arrows, right-click tiles, premoves, flat-2D visual language, crisp HD pieces.
- **Feature breadth:** 50 bots across 5 tiers with original avatars and banter, Pass & Play tabletop mirror, 300 offline puzzles + live daily puzzles, 20 curated + 94 live lessons, opening explorer (Masters / Lichess / ECO) with offline fallback, local TTS + BYOK, and a clean 5-tab mobile shell.
- **Mobile Play picker, loaded mobile Puzzles, History empty state and Settings depth cards** are genuinely polished and should be the visual reference for the rest of the app.
- **Zero horizontal overflow** at 360, 390, 820 and 1440 px; baseline ARIA labels, focus-visible rings and `aria-live` usage are present.

---

## 2. Scores

### 2.1 Audit Health Score (technical audit)

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | **2 / 4** | White-on-green CTA 2.22:1; coach labels down to 1.68:1; Space/Ctrl+F hijack; EvalGraph pointer-only; focus escapes dialogs; 8 px lesson step buttons; reduced-motion ignored by JS playthrough. |
| 2 | Performance | **3 / 4** | Fast review (6.9 s) and WebP assets; but result-modal 115 ms interval re-renders indefinitely, width/box-shadow animations, eager 1.1 MB main chunk, wasted CORS fetch + console error on every Chess.com import. |
| 3 | Responsive Design | **2 / 4** | Works without overflow, but 768–1023 px orphan layout; 53 px + 57 px dead vertical gaps in mobile Review; 47–49 targets <44 px on tablet/small phone; mobile match has no clocks. |
| 4 | Theming | **2 / 4** | Tokens exist, but hard-coded hex values are everywhere, three conflicting sources of truth (DESIGN.md / design.json / CSS), cyan vs green accent semantics drift. |
| 5 | Anti-Patterns | **3 / 4** | Distinct, deliberate product — not generic AI output; but own craft floor is broken by uppercase kickers, spring/bounce overuse, glow/shimmer/gradient effects, and mixed icon styles. |
| **Total** | | **12 / 20** | **Acceptable — significant work needed** |

### 2.2 Nielsen's 10 Usability Heuristics

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of System Status | 3 | Strong progress, eval and active states; but stale "Ready to review" copy during/after analysis, Explain gives no visible feedback, share success is faked on failure. |
| 2 | Match System / Real World | 2 | "DAILY & ARCHIVE APIS", "Live Library (94)", "Parallel WASM · 4 Workers", "Mst / Eng", unexplained elapsed-time bars. |
| 3 | User Control and Freedom | 2 | Cancel/Esc exist, but Retry breaks after a wrong attempt, Reset wipes API keys without confirm, mobile Back exits the app. |
| 4 | Consistency and Standards | 2 | Desktop vs mobile feature divergence, 4 breakpoint definitions, duplicate `h1`s, "Import" / "Import Game" / "Import & Review", sample game behaves differently per entry point. |
| 5 | Error Prevention | 2 | Resign/delete confirmations exist; Reset has none, Retry accepts only PV1, Ctrl+F flips board, import auto-runs a deep review without asking. |
| 6 | Recognition Rather Than Recall | 2 | No shortcut help, no key-moments list, Good/Excellent badges hidden, mobile match lacks move list/clocks, EvalGraph has no axes/legend. |
| 7 | Flexibility and Efficiency | 2 | Review has arrows/Space/Home/End/F/auto-play; no shortcuts in Puzzles, Lessons, Play, Openings; no command palette; no custom-position analysis. |
| 8 | Aesthetic and Minimalist Design | 2 | Review is focused, but desktop Puzzles shows 12+ controls, Lessons has two filter rows, and mobile Review wastes ~110 px vertically. |
| 9 | Error Recovery | 3 | Import errors suggest fallbacks; opening explorer and puzzles fall back offline; review errors are inline. Production import message recommends an unrelated workaround. |
| 10 | Help and Documentation | 1 | No in-app help, glossary, shortcut sheet or onboarding tour; only README and scattered microcopy. |
| **Total** | | **21 / 40** | **Acceptable — significant improvements needed before users are happy** |

### 2.3 Cognitive load (8-item checklist)

- **Review workspace:** 2 failures (minimal choices, progressive disclosure around summary/estimated rating) → low–moderate.
- **Desktop Puzzles / Play picker / Lessons:** **5–6 failures** (single focus, chunking, visual hierarchy, minimal choices, progressive disclosure) → **high extraneous load**. Some density is legitimate for expert chess tools, but the current defaults dump every mode, level, stat and API toggle at once.

### 2.4 Anti-patterns verdict

**Pass with reservations.** This reads as a deliberate, original flat-2D chess studio, not a generic AI-generated template. The tells that remain are *self-inconsistent craft*, not slop:

- Uppercase eyebrow/kicker labels ("STEP 1 · GAME URL OR USERNAME", "START YOUR JOURNEY", "TACTICAL THEME", "CONCEPT") despite `DESIGN.md` explicitly requiring "Zero kickers or eyebrows above headings".
- Spring/bounce curves (`0.34, 1.56, 0.64, 1`, `0.22, 1.2, 0.36, 1`, `--m3-ease-spring`) on toggles, badges, stars, chips, theme cards and result tiles — the Impeccable motion rule says avoid bounce/elastic outside purposeful celebration.
- Glow (`pb-eval-card-glow`, `pb-solved-glow`), shimmer gradient (`pb-eval-shimmer`), SVG gradients in `EvalGraph` — contradict the brief's "No gradients, gloss, neon glows".
- Soft, colorful WebP nav icons next to crisp flat-2D vector pieces and glyphs; the cyan `!!` logo reads as a pause icon at 26–30 px.
- Oversized sparse landing card vs. overloaded training sidebars.

---

## 3. Chess.com Reference Teardown (24 Dec 2026)

Observed live on `chess.com` (desktop 1440×900, mobile 390×844, logged out). Screenshots: `shots/chess-home.png`, `chess-analysis.png`, `chess-puzzles.png`, `chess-play-computer.png`, `chess-lessons.png`, `chess-mobile-home.png`.

| Pattern | What Chess.com does | What Project Brilliant does today | Takeaway |
|---|---|---|---|
| Global shell | ~186 px left rail: Play, Puzzles, Learn, Train, Watch, Community, Other + Search + Sign Up/Log In + Help & Support. Mobile web: hamburger + logo + auth actions. | 228 px rail at ≥1280, 78 px icon-only at 1024–1279; 9 items. Mobile: 5 bottom tabs (Review, Puzzles, Play, Openings, More). | PB's mobile tab bar is actually more app-like; keep it, but put **Learn** in the primary tabs and give the rail a user-controlled collapse instead of a 78→228 px jump. |
| Analysis hub | `/analysis` opens a panel of entry cards: **Set Up Position, New Analysis, Game Collections, Game Search, Explore, Saved Analysis, Classroom**, plus PGN/FEN paste. | Review is a single import/review workspace; variations are transient and cannot be saved or promoted. | Add an Analysis hub (set up position / new board / saved analyses / explore) to close the biggest non-social feature gap. |
| First-run guidance | Each complex tool opens a short 3-bullet value modal: Game Review ("accuracy, brilliant moves, blunders; explore lines; retry mistakes"), Puzzles ("500K+ puzzles"), Bots, Lessons. | No onboarding anywhere; Puzzles/Lessons/Play open straight into dense controls. | Add skippable 3-bullet first-run sheets, and make "Retry your mistakes" actually work. |
| Game Review pedagogy | Marketed as report + explore lines + retry mistakes; guided through turning points, not every ply. | Accurate report exists (fast, local); key moments computed but unused; retry broken; end CTA = "Re-run". | Ship guided Key Moments + Summary + working Retry queue. |
| Post-game / social | Rich result cards, share images, friend challenges, leaderboards, clubs, live events, news. | Local result modal with coach bubble, 3 stat cards, PGN copy. | Out of scope for Phase 1; plan shareable review links/cards and optional sync as the next moat. |
| Copy tone | Short, confident, user-facing; some jargon ("Masters", "Lichess"). | Good microcopy in places, but developer jargon leaks: "APIS", "Live Library", "Parallel WASM · 4 Workers". | Keep chess terms users know; remove implementation words from primary UI. |
| Motion | Minimal UI transitions; emphasis on board/eval changes; sound and haptic feedback on mobile. | Many bespoke keyframes; sometimes charming (result badge reel), sometimes over-animated and slow. | Adopt a small motion system; one signature moment per flow. |

**Do not copy from Chess.com:** paywall/upsell interruptions, notification spam, news/watch bloat, engagement streaks that guilt users, certainty about estimated performance rating, proprietary assets, account walls before value.

---

## 4. Issue Register

Severity: **P0** blocking · **P1** major (fix before release) · **P2** minor · **P3** polish.
Counts: **P0 = 2 · P1 = 10 · P2 = 11 · P3 = 6 · Total = 29**.

### P0 — Blocking

#### [P0-1] Production Chess.com URL import fails
- **Location:** `apps/web/src/lib/api-client.ts:24-25, 150-168, 170-222`; live site `https://project-brilliant-chess.web.app`
- **Category:** Features / Error recovery
- **Evidence:** Live test with `https://www.chess.com/game/live/190011007216` returned:
  `Could not import game from Chess.com (Failed to fetch). Try the Username browser or PGN paste as a fallback.`
  Network log: `https://www.chess.com/callback/live/game/190011007216` (CORS blocked) → `http://localhost:4000/api/import/chesscom-url` (blocked: "Permission was denied for this request to access the loopback address space"). Local dev succeeds in 547 ms only because the Hono API happens to run on localhost:4000.
- **Impact:** The product's primary promise ("paste any Chess.com game URL") fails for every web visitor. Only Android Capacitor (native HTTP) or local dev works.
- **Recommendation:**
  1. Deploy the existing `apps/api` Hono proxy (Cloudflare Worker / Fly.io / Render free tier) and set `NEXT_PUBLIC_API_URL` at build time.
  2. On web, call the proxy **first**; do not attempt the CORS-blocked Chess.com callback fetch at all. Keep direct fetch only for Capacitor native.
  3. Add a CI smoke test that imports the sample URL against the deployed site, and a clearer error state with "Import by username" / "Paste PGN" buttons.
- **Suggested command:** `/harden`

#### [P0-2] Retry Mistakes is broken (two state defects)
- **Location:** `apps/web/src/components/BrilliantApp.tsx:358-365, 824-851, 1230-1231`; `CoachCard.tsx:144-179`
- **Category:** Features / Core UX
- **Evidence (runtime, 9…Nc5, best Bb4+ = f8→b4):**
  - *Direct correct retry:* coach shows "Nice find! Bb4+ keeps you right on track." while `square.last-move` = `["c5","d7"]` (the original mistake), active move row remains "Move 9 black: Nc5", board still shows the knight on c5 and the green f8→b4 arrow. Screenshot: `shots/v04-direct-retry-after-best.png`.
  - *Wrong attempt first (f8→d6):* message "Not the engine's top move — try another candidate (hint: look for B…)" appears, then `retryState` becomes `'wrong'`. Because `activeFen` only pins `fenBefore` while `retryState === 'active'`, the board returns to the post-mistake position with **White to move**; subsequent clicks become a "what-if" variation for the opponent instead of retrying Black's move.
  - Only `bestMoveUci.slice(0, 4)` is accepted; equally good alternative moves are rejected.
- **Impact:** A flagship differentiator (and one of Chess.com's three advertised Game Review pillars) actively misleads learners: it congratulates them while showing the wrong position, then locks up after a single mistake.
- **Recommendation:**
  1. Keep a dedicated `retryFen` / `retryColor` while `retryState` is `'active' | 'wrong' | 'success'`; never fall back to `currentMove.fenAfter` until retry exits.
  2. On success, set the board to `applyMoveToFen(fenBefore, bestMoveUci)`, update last-move/badge/arrow/active row, and show the corrected position; on failure, keep the pre-move position and the same side to move.
  3. Accept alternatives within a centipawn/win-prob tolerance (e.g., eval loss ≤ 0.2 pawns or top-N engine moves), not exact PV1 only.
  4. Add "Show solution" and "Next mistake" actions; add Playwright tests for direct success, wrong-then-right, and alternative-solution paths.
- **Suggested command:** `/harden`

### P1 — Major

#### [P1-1] Global keyboard shortcuts hijack native controls
- **Location:** `BrilliantApp.tsx:600-638`
- **Category:** Accessibility / Interaction
- **Evidence:** With focus on "Import another game", pressing `Space` did not activate the button; `aria-label="Pause replay"` appeared (auto-play toggled). `Ctrl+F` flipped the board from `orientation-black` to `orientation-white`. The handler ignores only `INPUT`, `TEXTAREA`, `SELECT`, and has no `ctrlKey/metaKey/altKey` guard; `f` and `Space` are captured at `window`.
- **Impact:** Keyboard-only users cannot activate buttons with Space in Review; `Ctrl+F` (browser find) flips the board; screen-reader users lose expected button semantics.
- **Recommendation:** Ignore events when the target is interactive (`button, a, input, select, textarea, [contenteditable], [role="button"]`) or when a modifier is held (except explicit `Shift+←/→`). Scope shortcuts to the Review board region or only when focus is on `body`/board. Add a `?` shortcut overlay and a keyboard-only regression test.
- **Suggested command:** `/harden`

#### [P1-2] Contrast failures across primary actions, labels and metadata
- **Location:** `globals.css:137-157` (`.pb-btn-primary`), `CoachCard.tsx:110-116` (`meta.color` + white), `globals.css:232-234` (placeholder), `MobileReviewPlayer.tsx:466`, `PlayerBar.tsx:113-117`
- **Category:** Accessibility (WCAG 1.4.3 AA)
- **Measured ratios:**

| Pair | Ratio | Required | Where |
|---|---|---|---|
| `#ffffff` on `#7fbf45` (primary CTA) | **2.22:1** | 4.5:1 | Import a Game, Game Review, Play Clara, Next Puzzle, Start Lesson 1, Download |
| `#ffffff` on `#81b64c` (mobile CTA) | **2.41:1** | 4.5:1 | Mobile Game Review / Next / Play |
| `#ffffff` on `#5e9a34` (WIN badge, 9–10 px) | **3.42:1** | 4.5:1 | PlayerBar |
| `#ffffff` on `#f0c15c` (Inaccuracy label) | **1.68:1** | 4.5:1 | CoachCard classification chip |
| `#ffffff` on `#95b776` (Good label) | **2.25:1** | 4.5:1 | CoachCard classification chip |
| `#ffffff` on `#e58f2a` (Mistake label) | **2.53:1** | 4.5:1 | CoachCard classification chip |
| `#ffffff` on `#32a650` (Excellent label) | **3.13:1** | 4.5:1 | CoachCard classification chip |
| `#807a70` on `#1c1b19` (placeholder) | **4.04:1** | 4.5:1 | All inputs (violates PRODUCT.md ≥4.5:1 commitment) |
| `#8b8987` on `#262421` (filmstrip) | **4.44:1** | 4.5:1 | Start button, move numbers, disabled/active meta |
| `#a19b90` on `#3b3833` (10 px) | **4.23:1** | 4.5:1 | "Eval & hints" sublabel |

- **Fix options:** Use dark ink `#102008` on bright green (**7.66:1**) or darken the green to `#4f7f24` (**4.78:1** with white) and update `--color-cta`; use dark text on light classification chips (Good, Inaccuracy, Mistake, Excellent) instead of white; raise placeholder to `#9a948a` (~5.4:1); lighten filmstrip secondary text to `#a09a90`. Re-run contrast checks in CI.
- **Suggested command:** `/audit`

#### [P1-3] Tablet 768–1023 px is an orphan layout with no Analysis mode
- **Location:** `BrilliantApp.tsx:640-647` (`isCompact` ≤1023), `MobileAppHeader.tsx:32` (`md:hidden`), `MobileTabBar.tsx:78` (`md:hidden`), `LocalPlayWorkspace.tsx:1540` (`isMobile` ≤767), rail `hidden md:flex` + `xl` labels
- **Category:** Responsive / Features
- **Evidence (820×1180):** Rail is visible (icon-only), app header and tab bar are hidden, yet `MobileReviewPlayer` renders. Visible controls are only filmstrip moves, Explain, Best, Skills, Game Review; **no "Switch to Analysis", no Back, no Flip, no Import, no Settings shortcut, no `h1`**. Screenshot: `shots/t02-review-sample.png`. Play at 820 px uses the desktop layout (breakpoint 767) with 32 px icon buttons, while Review uses mobile until 1023.
- **Impact:** Tablet users (iPad portrait/landscape) cannot reach Analysis mode or flip/import from Review, get 47 touch targets under 44 px, and see three different layout systems across tabs.
- **Recommendation:** Define three explicit breakpoints — phone `<768`, tablet `768–1023`, desktop `≥1024`. Tablet should use the desktop Review shell (or the mobile player **plus** a visible top action bar with Analysis, Flip, Import, Settings) and a single `h1`. Align `LocalPlayWorkspace` to the same table. Replace the 78→228 px rail jump with a collapsible rail.
- **Suggested command:** `/adapt`

#### [P1-4] Dialog focus, keyboard reachability, ARIA and touch targets
- **Location:** `GameOverOverlay.tsx:324-362, 440-520`; `ResignConfirmDialog` (same file); `EvalGraph.tsx:167-179`; `MoveList.tsx:124-129`; `LessonsWorkspace.tsx` step dots; `MobileReviewPlayer.tsx:553-648`; `SettingsPanel.tsx` toggles; `PuzzleWorkspace.tsx` / `OpeningExplorerWorkspace.tsx` tabs
- **Category:** Accessibility / Responsive
- **Evidence:**
  - Resign dialog has `role="alertdialog"` and autoFocus, but Tab escapes: `Keep playing` → `Change Bot` → `Flip board` → `Open settings` → `10 min` → `Resign` → … Background remains tabbable while `aria-modal="true"`. `GameOverOverlay` never moves focus into the dialog.
  - `EvalGraph` is an interactive pointer scrubber (`onPointerDown/Move`, `setPointerCapture`) but exposed as `role="img"` with no `tabIndex`, no keyboard handlers, no slider semantics.
  - Desktop `MoveList` buttons use `aria-label="Move 9 black: Nc5"`, which overrides the descendant `ClassificationBadge` label — screen readers do not hear "Mistake".
  - Touch targets <44 px: 47 on tablet and 49 on 360 px phone (filmstrip moves 33×28, prev/next 40×40, Starting position 47×28); lesson step dots **87×8 px** (5 of 6 <24 px); Settings toggles 40×22, sliders 22 px high; Openings tabs 25 px, candidate rows 36 px; Puzzles tabs 32 px; Play side selector 26 px; desktop Review move rows 36 px.
  - 46–49 targets <44 px on desktop review is acceptable for mouse, not for touch laptops/tablets.
- **Recommendation:** Build one `Dialog` primitive (focus trap, initial focus, restore focus, Esc, `inert` background, portal). Make EvalGraph a keyboard slider (`←/→` step, `Home/End`, `aria-valuetext` with move + eval). Include classification in move `aria-label`. Expand hit areas to ≥44 px using padding/pseudo-elements; replace 8 px step dots with ≥24 px tappable segments (or 44 px hit wrappers).
- **Suggested command:** `/audit`

#### [P1-5] JS-driven motion ignores `prefers-reduced-motion`
- **Location:** `BrilliantApp.tsx:657-681` (review playthrough timers), `LocalPlayWorkspace.tsx:124, 1422` (`RESULT_CARD_DELAY_MS = 1600`), `GameOverOverlay.tsx:161-180` (JS count-up)
- **Category:** Accessibility / Motion
- **Evidence:** In a `reducedMotion: 'reduce'` context, CSS transitions collapse to `1e-06s` (good), but during Game Review the board still produced **11 distinct piece states in 4 s** while pieces auto-played through the game. The 1.6 s result-card delay and JS count-up are also unconditional.
- **Impact:** Motion-sensitive users still get a full animated game replay, flashing badges, and forced delays; WCAG 2.3 / best practice not met for JS animation.
- **Recommendation:** Add a `useReducedMotion()` hook. Under reduce: skip `animPly` playthrough (show static board + progress only), set result-card delay to 0–200 ms, make counts instant, disable auto-scroll smooth behavior, keep only ≤120 ms opacity fades. Add tests with `reducedMotion: 'reduce'`.
- **Suggested command:** `/animate`

#### [P1-6] CoachCard parity: desktop has no Listen/AI controls; BYOK only auto-spends; mobile Explain is audio-only
- **Location:** `CoachCard.tsx:45-70, 168-192`; `BrilliantApp.tsx:1134-1141, 1497`; `MobileReviewPlayer.tsx:656-665`; `coach.ts:114-129`
- **Category:** Features / UX
- **Evidence:**
  - Desktop sidebar contains no Explain/speaker button and no AI action (only Import, Flip, Game Review/Next, move list, transport). `handleExplain` is passed only to `MobileReviewPlayer`.
  - Mobile `Explain` calls `speakText` only. If TTS is muted/disabled, has no voices, or the user is deaf/hard-of-hearing, tapping Explain produces **no visible change** (no text expansion, no toast). In headless Chromium, `speechSynthesis.getVoices()` = 0.
  - BYOK AI Coach has no manual "Explain with AI" button and no follow-up question field, even though `buildCoachPrompt(request.question)` supports questions. The only way to trigger it is `aiCoachAutoExplain`, which calls the user's paid API on **every move stepped to**.
- **Impact:** A core differentiator ("Virtual Coach") is inconsistent across platforms, unusable silently on mobile, and financially risky on desktop.
- **Recommendation:** One CoachCard action bar on all breakpoints: **Listen/Stop** (visible speaking state + fallback toast "Voice not available on this device — showing text"), **Ask AI** (opt-in per move, with 2–3 suggested follow-up chips + free-text), **Retry** where relevant. Keep auto-explain off by default and show estimated token/cost hint.
- **Suggested command:** `/delight`

#### [P1-7] Game Review is a ply-stepper, not a guided review; summary omissions and accuracy math
- **Location:** `review.ts:183-198, 449-456, 500-518`; `BrilliantApp.tsx:1081-1100, 1748-1770`; `MobileReviewSummary.tsx:101-155`; `MoveList.tsx:118-121`
- **Category:** Features / UX
- **Evidence:**
  - `keyMomentPlies` and `AnalyzedMove.isKeyMoment` are generated but **never referenced** in `apps/web/src`.
  - At the final ply, desktop primary CTA becomes **"Re-run Game Review"** (destructive recompute) instead of Summary / Retry mistakes / Next.
  - `summaryPills` merges White+Black counts, omits `good` and `book`, then `.slice(0, 5)`. On the sample game, Good (4) and Book (5) vanish; visible pills are Great, Best, Excellent, Inaccuracy, Mistake (with Mistake alone on a second centered row).
  - No opening/middlegame/endgame accuracy split; desktop never shows estimated game rating; mobile hides it behind "Show all 10 classifications".
  - Accuracy formula: `0.65 × mean + 0.35 × harmonicMean` with per-move floor 5. One 0% move in a 20-move game of otherwise 95% moves yields **76.2%**; in an 11-move game, **68.7%**. Chess.com/Lichess-style volatility-windowed means are more forgiving and more familiar.
  - `estimatedGameRating = baseline rating + (accuracy − 72) × 14`, rounded to 25 — it mostly echoes the player's existing rating and is labeled just "White rating / Black rating" with no "estimated" caveat.
- **Impact:** Users migrating from Chess.com expect a curated story ("here are your 4 key moments, retry the blunder, here is your phase breakdown"). PB makes them press Next 44 times, hides two classification counts, and ends with a re-run button. Accuracy numbers may look unfairly low versus Chess.com.
- **Recommendation:**
  1. Add a **Key Moments** mode: jump between `keyMomentPlies`, show "Mistake 3 of 5", offer Retry / Show best / Next key moment; keep full move stepping as an option.
  2. End-of-review **Summary sheet** (desktop + mobile): per-player accuracy, estimated rating labeled "(estimate)", full 10-row classification table with separate White/Black columns, phase accuracy (opening ≤10 moves, middlegame, endgame ≤12 pieces), key-moments list, Retry mistakes queue, Share.
  3. Replace end CTA with "View Summary" + "Retry 3 mistakes"; move "Re-run" into an overflow menu with depth picker.
  4. Show all badges in MoveList (or a filter), include Good/Book in summary.
  5. Recalibrate accuracy toward a volatility-windowed expected-points method, or document the formula in a tooltip and reduce the harmonic weight.
- **Suggested command:** `/onboard` + `/clarify`

#### [P1-8] Local-first data safety, Reset without confirmation, no PWA/offline, external dataset dependency
- **Location:** `SettingsPanel.tsx:220-236, 339`; `storage.ts`; `apps/web/public` (no manifest/service worker); `puzzle-api.ts:39, 449, 532`; `lesson-api.ts:13-17`
- **Category:** Features / Error prevention / Reliability
- **Evidence:**
  - No export/import backup anywhere. All saved reviews, bot stars (150), puzzle progress/rating and lesson progress live only in IndexedDB/localStorage.
  - "Reset to defaults" immediately clears `byokCoach`, `byokTts` and voice settings — **no confirm, no undo**; on mobile it sits at the top-left of Settings as a prominent button.
  - No `manifest.webmanifest` or service worker in `apps/web/public`; README/PRODUCT.md claim web works offline once loaded. Only the Capacitor APK bundles assets.
  - Live Lessons (94 topics) and live puzzles fetch `datasets-server.huggingface.co` directly from the browser; daily puzzles call Lichess and Chess.com APIs directly. Rate limits, CORS changes or offline use silently degrade.
- **Impact:** Users lose their entire training history when browser storage is cleared or they switch devices; accidental taps wipe API keys; the offline promise is false on web; third-party dataset endpoints are an uncontrolled dependency.
- **Recommendation:** Add Settings → **Data & privacy**: Export backup (JSON), Import backup, storage usage, Clear data (danger zone). Confirm Reset and preserve API keys unless explicitly checked. Add `manifest.webmanifest` + service worker precaching the app shell, pieces, badges, sounds and Stockfish WASM; label live-only features with an offline indicator. Proxy HF dataset calls through the deployed API with caching.
- **Suggested command:** `/harden`

#### [P1-9] Mobile back button exits the app; no deep links
- **Location:** `BrilliantApp.tsx:146, 295-303`; no `pushState` / `popstate` / Capacitor `backButton` listener in `apps/web/src`
- **Category:** Responsive / Navigation
- **Evidence:** From More → Settings, `page.goBack()` navigated to `about:blank` (app exited). View switching is React state only; refreshing loses the current view/game; no URL can link to a review, lesson, puzzle or settings page.
- **Impact:** Android hardware Back / browser Back closes the app instead of returning to More, breaking the native-app expectation the Material 3 shell is designed for. Shared links cannot point to content.
- **Recommendation:** Add URL/hash routing for primary views, pushed pages, active game/review and lesson step; push history entries on navigation; handle `popstate`; register Capacitor `App.addListener('backButton')` to pop the in-app stack, then exit only at root. Preserve loaded game via route param or storage.
- **Suggested command:** `/adapt`

#### [P1-10] Mobile Review wastes vertical space; active matches lack clocks and match context
- **Location:** `MobileReviewPlayer.tsx:475-545`; `LocalPlayWorkspace.tsx` mobile active-match branch (non-tabletop); desktop active-match sidebar
- **Category:** UX / Responsive
- **Evidence (390×844):** Header ends at 53; coach bubble starts at 110 (53 px empty); bottom player bar ends at 622; filmstrip starts at 679 (**57 px empty**); board is 376 px. Total ~110 px unused while the coach bubble clamps to 2 lines and the filmstrip shows ~3 moves. At 360×640 the board shrinks to 280 px and the coach title truncates ("Ready to review yo…"). The 12 px mobile EvalBar reads like a scrollbar sliver at the far left edge.
- **Active match:** mobile bot match (`shots/m04b-play-match.png`) shows top bar, coach bubble, board, eval bar, "No moves yet" strip and 4-icon dock — **no clocks** despite a 10-min game, no captured material, no player names beyond "Clara". Desktop active match (`shots/d10b-play-match.png`) has a large empty sidebar with no move list or chat history and a row of tiny 32 px icons (pause, flip, settings, chat) with unclear purpose.
- **Impact:** The phone is likely the primary play surface; missing clocks during a timed game is a functional gap, and the review screen sacrifices move-list/coach space for dead pixels.
- **Recommendation:** Let the board row take remaining height (`justify-start` or flex-grow board), recover the 110 px into a taller coach row and a 2-row/larger filmstrip; give the mobile EvalBar a 2 px inner tick/label or integrate it with the player bars; keep the board at full width down to 360 px by compressing chrome. Add compact clock pills + captured pieces above/below the board in mobile Play. Add a live move list + captured pieces + coach history to the desktop active-match sidebar and label its utility icons.
- **Suggested command:** `/arrange`

### P2 — Minor

#### [P2-1] First-run landing is a dead-end card; no onboarding anywhere
- **Location:** `EmptyReviewState.tsx`; Puzzles / Play / Lessons first entry
- **Evidence:** Desktop landing is a 540 px card ("No game loaded yet") floating in a 1212×900 empty canvas; mobile similar. No statement of what makes PB different (free, unlimited, local/private, offline), no 3-step explanation, no sample board preview. Chess.com opens 3-bullet value sheets on first visit to Analysis, Puzzles, Bots and Lessons.
- **Fix:** Rebuild landing as a value-led workspace: board preview with a real mini review, 3-step strip (Import → Review key moments → Retry & improve), trust chips ("Local Stockfish 19 · No account · Private"), primary Import + secondary Sample; add skippable first-run value sheets for Puzzles, Play, Lessons.
- **Command:** `/onboard`

#### [P2-2] Desktop Puzzles overload, jargon and loading flash
- **Location:** `PuzzleWorkspace.tsx`; `puzzle-api.ts:39, 449, 532`
- **Evidence:** 12+ controls visible at once (5 mode tabs, theme select, 5 level tiles at 9 px text, stats, Hint/Solution/Review, Next Puzzle); labels "DAILY & ARCHIVE APIS", "Live", "Lichess DB", "Auto (1000)" expose implementation; Daily view leaves ~180 px empty in the sidebar with no completion card; mobile loading shows a placeholder starting board of a different position under "Loading puzzle…" plus a second "Fetching fresh puzzle…" card.
- **Fix:** Make "Daily / Rush / Survival / Custom" a single segmented control with Themes inside a filter sheet; move levels to a 44 px-tall level sheet; replace API jargon with "Daily Puzzle", "Random", "Archive"; render a skeleton board instead of a real starting position; add a solve celebration + streak calendar.
- **Command:** `/distill`

#### [P2-3] Design system drift, icons, rail jump and heading structure
- **Location:** `DESIGN.md`, `.impeccable/design.json`, `globals.css:4-29`, `BrilliantApp.tsx:1102-1112, 1281-1347`, `MobileAppHeader.tsx:49`, secondary page headers
- **Evidence:**
  - Three sources disagree: DESIGN.md says Montserrat + 10 themes + default `brilliant-classic` + default `chesscom` sound; README says `brilliant-hd` + `classic`; `.impeccable/design.json` says **Figtree**, default **chessnut**, 6 piece sets, `classic`; CSS uses Montserrat and `brilliant-hd`; `storage.ts` defaults to `classic`; README/DESIGN say 50 puzzles while code has 300; DESIGN describes removed `MobileMoreSheet` while code has `MobileMorePage`.
  - Rail: 78 px icon-only at 1024–1279 → 228 px at ≥1280 (Tailwind `xl`), a 150 px layout jump. Nav icons are soft colorful WebP illustrations while pieces/badges are crisp flat vectors.
  - Duplicate visible `h1`s on mobile secondary pages (header + page); **no `h1` at all** on desktop/tablet Review; Play's `h1` is "Play Bots" even in Pass & Play.
  - Kickers violate own craft floor ("STEP 1 · GAME URL OR USERNAME", "START YOUR JOURNEY", "TACTICAL THEME", "LEVELS · 0/5 MASTERED", "CONCEPT").
- **Fix:** Single generated token source (CSS vars → design.json → docs); update README/DESIGN; replace nav WebP set with a monochrome flat-2D icon family (or restyle to match); collapsible rail persisted in prefs; one `h1` per page (app bar title as `<p>`, board screens get an `sr-only` `h1`); remove kickers; clarify cyan (brand/eval) vs green (primary action) semantics.
- **Command:** `/normalize`

#### [P2-4] MoveList hides badges and obscures meaning
- **Location:** `MoveList.tsx:45-52, 118-129, 196-235`
- **Evidence:** `showBadge` excludes `good` and `excellent` while reserving a 22 px empty slot, so an Excellent move looks identical to an unreviewed move. Time bars show `clockElapsedSec` (think time) while clocks show remaining time; two tiny bars per row have no label/legend. Button `aria-label` overrides the badge label. Figurines use outline ♔ for White and solid ♚ for Black. Move rows are 36 px.
- **Fix:** Show every classification (or a user filter); label time bars ("Move time") or switch to remaining clock; include classification in `aria-label`; use one consistent figurine weight; raise row height to 40–44 px where space allows.
- **Command:** `/clarify`

#### [P2-5] Result modal interval never stops; long reveal; fake share success; overlay scope
- **Location:** `GameOverOverlay.tsx:61-63, 236-276, 316-336`; `LocalPlayWorkspace.tsx:124, 1422`
- **Evidence:** `EVAL_SHUFFLE_MS = 115` (~8.7 changes/s) while DESIGN.md documents 165 ms. The `setInterval` is only cleared on unmount/dependency change, never when lock-in finishes, so the overlay re-renders ~8.7 times/s for as long as it stays open. `handleShare` sets "copied" immediately without checking clipboard success. `RESULT_CARD_DELAY_MS = 1600` plus 560–1120 ms lock-in means up to ~3.4 s before the real result settles. `aria-modal="true"` is applied to an overlay that is `absolute` inside the board column on desktop while the sidebar remains interactive.
- **Fix:** Clear the interval as soon as `lockedCount === pills.length` (or gate on `evaluating`), cap reel cadence at ≤3/s, shorten delay (400–600 ms; 0 under reduced motion), verify clipboard and fall back to selectable PGN, and either make the overlay truly modal or drop `aria-modal` and manage focus within the board region.
- **Command:** `/optimize` + `/animate`

#### [P2-6] Settings UX and labels
- **Location:** `SettingsPanel.tsx` (BYOK inputs, toggles, 1845 px scroll height)
- **Evidence:** TTS/Coach inputs are placeholder-only (no `<label>`/`aria-label`; audit flagged "Paste TTS API key (stored locally)"). No section jump nav in a long page; no "Test connection" for BYOK coach; toggles 40×22 and sliders 22 px high; "Parallel WASM · 4 Workers" is implementation jargon in the header chip.
- **Fix:** Explicit labels (visible or `aria-label`), sticky in-page nav, "Test connection" button, 44 px toggle hit areas, replace worker chip with "Engine ready · 4 threads" or move detail into a tooltip.
- **Command:** `/clarify`

#### [P2-7] Play UX gaps
- **Location:** `LocalPlayWorkspace.tsx`; `BotPickerPanel.tsx`
- **Evidence:** Active desktop match sidebar is mostly empty (no move list / chat log); bottom utility icons (pause, flip, settings, chat) are 32 px with unclear purpose; mobile picker abbreviates tiers ("Beg / Int / Adv / Mst / Eng"); star system explained only by three small stars; picker grid clips a partial second row at the fixed panel edge.
- **Fix:** Active-match sidebar = move list + captured pieces + coach history + tabs (Game / Moves); spell tier names where width allows; add a bottom fade above the sticky picker panel; add a first-win tooltip explaining star assist rules.
- **Command:** `/arrange`

#### [P2-8] Import UX and consistency
- **Location:** `ImportHub.tsx:82-101, 124-163, 262-296`; `api-client.ts:178-198`; `EmptyReviewState` vs `ImportHub.handleLoadSample`
- **Evidence:** Every web import first calls the CORS-blocked Chess.com callback (red console error, wasted round trip) before the proxy. Sample game loads unreviewed from Empty Review but auto-reviews from Import. Picking a game from a username archive immediately runs a full review at the current depth with no warning/choice. `role="tablist"` tabs lack `id`, `aria-controls`, `role="tabpanel"` and arrow-key navigation. Error dismiss button is 24×24 px.
- **Fix:** Proxy-first on web; consistent sample behavior; add "Auto-review after import" toggle (with depth selector) or show depth next to CTA; proper ARIA tabs; 44 px dismiss target.
- **Command:** `/harden`

#### [P2-9] Motion anti-patterns and one-off keyframes
- **Location:** `globals.css:41-46, 270-302, 866-906, 962-995, 1469-1471`; `EvalGraph.tsx:187-194`; `BrilliantApp.tsx:1731-1735`
- **Evidence:** Bounce/spring easing on toggle knobs, badges, stars, chips, theme cards, result tiles; box-shadow glow animations and gradient shimmer contradict flat-2D brief; progress bar uses `transition-all` + inline `width`; toggle active state animates `width`; EvalGraph uses vertical `linearGradient` fills; ~30 bespoke keyframe classes with duplicated fade/slide semantics.
- **Fix:** See Section 6 (Motion system). Replace glow with flat border/tint, progress with `transform: scaleX`, toggle width hack with knob stretch via transform, consolidate to ~8 reusable primitives.
- **Command:** `/animate`

#### [P2-10] Copy and state consistency
- **Location:** `CoachCard.tsx:72-90`; `BrilliantApp.tsx:1154-1175, 1614-1634`; `MobileReviewSummary.tsx:125-144`; `OpeningExplorerWorkspace.tsx`
- **Evidence:** Desktop CoachCard shows "Ready to review your game. Run Game Review or step through moves…" while analysis is running and after it completes at ply 0; mobile shows "Analyzing game…" then "Starting position". Labels drift: "Import" / "Import Game" / "Import & Review"; "Re-run" / "Re-run Game Review"; "Try sample game" vs "Try Sample Game"; "White rating / Black rating" without "estimated". Openings "Open in Game Review" is disabled at the starting position with no explanation/tooltip.
- **Fix:** State-aware coach copy (idle / analyzing / reviewed-at-start / reviewed-move); consistent verbs and title case; label estimated rating as "(estimate)" with methodology tooltip; either allow starting-position analysis or add "Make a move to analyze" helper.
- **Command:** `/clarify`

#### [P2-11] Performance hygiene
- **Location:** `apps/web/src/components/BrilliantApp.tsx` (static imports of all workspaces), `apps/web/out/_next/static/chunks` (1.1 MB main chunk + 225 KB + 185 KB + 110 KB), `next.config.ts` (`images.unoptimized`), `GameOverOverlay.tsx:267`, `api-client.ts`
- **Evidence:** Single client component eagerly imports Play, Puzzles, Lessons, Openings, Themes, Settings, TTS and engine helpers; stale static export total 7.5 MB, largest JS chunk 1.1 MB uncompressed. Avatar grids (50 bots) and 10 theme previews load eagerly; result modal runs an infinite 115 ms interval; every import logs a CORS error.
- **Fix:** Dynamic-import non-Review workspaces and heavy TTS/engine modules; `loading="lazy"` + `decoding="async"` on avatars/theme piece images; clear intervals; proxy-first import; add a bundle budget check.
- **Command:** `/optimize`

### P3 — Polish

- **[P3-1] Theme name truncation & check badge semantics** — "Tournament Wa…" desktop / "Tournament ..." mobile; selected check badge is cyan while Settings uses green. Use shorter labels ("Walnut", "Tournament") or 2-line names; pick one selected-state accent. (`/polish`)
- **[P3-2] EvalGraph lacks context** — "Advantage" only; no axis ticks, phase bands, or legend for colored key-moment dots; add opening/middlegame/endgame bands and a hover tooltip with move + eval. (`/delight`)
- **[P3-3] Coach bubble visual weight** — pure white 76 px bubble dominates the dark sidebar; consider `#f4f1ea`, consistent avatar size, subtle depth matching panels. (`/quieter`)
- **[P3-4] Mobile copy truncation / Daily empty space** — More descriptions cut with ellipsis; Daily puzzle desktop sidebar has large empty area and no completion card. Allow 2-line descriptions; add solved/streak card. (`/clarify`)
- **[P3-5] Micro-type and desktop row density** — 9–10.5 px metadata across Puzzles level tiles, Openings percentages (9 px ×36), tab labels; desktop move rows 36 px. Raise metadata to ≥11–12 px where feasible. (`/typeset`)
- **[P3-6] Affordance nits** — Openings "Games" chip looks clickable; bot picker partial row clipped at panel edge; Import error dismiss 24 px; Puzzles "Auto (1000)" 80×20. (`/polish`)

---

## 5. Feature Gap Matrix vs Chess.com

| Area | Project Brilliant today | Chess.com benchmark | Priority |
|---|---|---|---|
| **Game Review** | Unlimited local SF19, 10 classes, accuracy, coach text, eval graph, what-if, retry (broken), TTS, BYOK auto | Guided key moments, phase accuracy, per-player summary, working retry, share cards, engine lines | **P0/P1** — fix retry, add Key Moments + Summary |
| **Analysis board** | Review + variations + live eval + arrow; mobile Analysis view; no desktop PV panel; variations transient | Set Up Position, New Analysis, Saved Analysis, Game Collections/Search, engine lines, board editor, promote variation | **P1/P2** — Analysis hub + board editor + PV panel + saved analyses |
| **Play** | 50 bots / 5 tiers, stars, Friendly/Challenge, hints/undos, premoves, Pass & Play tabletop, clocks on desktop | Bots + humans, clocks everywhere, move list, chat, takeback/draw offers, custom positions | **P1** — mobile clocks + match move list; online humans later |
| **Puzzles** | 300 offline + live DB, Daily (Lichess/Chess.com), Rush 3/5, Survival, rated Elo, themes/levels, hints/solution/review | 500k+ puzzles, Puzzle Rush/Battle, streaks/leaderboards, custom sets, rating history | **P2** — simplify desktop, add streak calendar & puzzle history |
| **Lessons** | 20 curated interactive + 94 live topics, progress/stars/hints | Structured courses, video + challenges, mastery path, spaced repetition | **P2** — mastery map, clearer catalog, curated expansion |
| **Openings** | Masters/Lichess/ECO, W/D/B bars, top games, live eval, handoff | Explorer + opening trainer/drills, repertoires, player stats | **P2** — opening trainer, repertoire builder later |
| **Accounts / sync** | None (local-first) | Accounts, cloud sync, friends, clubs, leaderboards, news/watch | Roadmap: optional sync/backup, shareable links, PWA install |
| **Platform / a11y** | Responsive shell, keyboard in Review, ARIA labels | Keyboard shortcuts/tooltips; known contrast quirks | **P1** — match/exceed Chess.com accessibility |

---

## 6. Motion Audit & Proposed Motion System

### 6.1 What exists (and is worth keeping)

- Tactile 3D buttons (`translateY(3px)` + shadow shrink, 85 ms) — crisp, Chess.com-familiar.
- Review playback with eval bar fill (`scaleY`/`scaleX`, 380 ms `cubic-bezier(0.22,1,0.36,1)`), score flip, active-ply scale, bubble swap.
- M3 bottom sheets / full pages with decel enter + faster accel exit, drag-to-dismiss.
- Flat-2D confetti (10 pieces, 980–1300 ms) on wins, disabled under reduced motion.
- Sound cues + optional coach voice.

### 6.2 What to remove or change

| Current | Problem | Replace with |
|---|---|---|
| Spring/bounce on toggles, badges, stars, chips, theme cards, eval lock (`0.34,1.56,0.64,1`, `0.22,1.2,0.36,1`) | Feels dated/playful in a focused analysis tool; draws attention to the animation | `cubic-bezier(0.22,1,0.36,1)` (quint-out); keep overshoot only for win/lesson celebrations |
| `pb-eval-card-glow`, `pb-solved-glow` (box-shadow) | Paint-heavy, contradicts "no glows" | Flat border color + 4% tint flash (opacity only) |
| `pb-eval-shimmer` gradient sweep | Decorative, contradicts flat-2D | Remove; use progress bar + status text |
| Progress `transition-all` + inline `width` | Animates layout | `transform: scaleX(p)` with `transform-origin: left` |
| `.pb-toggle:active::after { width: 21px }` | Layout/paint | `transform: translateX(...) scaleX(1.15)` on knob |
| Result modal 1.6 s delay + 115 ms badge reel + infinite interval | Delays reward, flashy, CPU leak | 400–600 ms board pause, 2–3 reel frames max at 180 ms, clear interval at lock-in; 0 ms under reduced motion |
| JS review playthrough ignoring reduced motion | Accessibility failure | Static board + progress bar under reduce |
| EvalGraph vertical gradients | Contradicts flat-2D | Flat fills (`#f0eee9` / `#141311` at 90% opacity) |
| ~30 bespoke keyframes | Maintenance noise | 8–10 primitives (fade, rise, pop, slide-sheet, slide-page, draw-arrow, bar-fill, confetti) |

### 6.3 Proposed tokens

```css
--dur-press: 90ms;      /* button press, icon swap */
--dur-fast: 140ms;      /* hover, toggle, tab, tooltip */
--dur-base: 200ms;      /* state change, bubble, badge */
--dur-slow: 280ms;      /* sheet, dialog, panel */
--dur-enter: 360ms;     /* page / first reveal */
--dur-celebrate: 900ms; /* win confetti, lesson complete */

--ease-out: cubic-bezier(0.22, 1, 0.36, 1);      /* entrances, feedback */
--ease-in: cubic-bezier(0.5, 0, 0.75, 0);        /* exits, ~75% of enter */
--ease-inout: cubic-bezier(0.65, 0, 0.35, 1);    /* toggles, reversible state */
--ease-standard: cubic-bezier(0.2, 0, 0, 1);     /* M3 page/sheet transitions */
```

### 6.4 Signature moments (one per flow, in priority order)

| Flow | Moment | Choreography | Reduced motion |
|---|---|---|---|
| **Game Review** | Guided key-moment hand-off | Board piece glides 180 ms → arrow draws 220 ms → eval bar 220 ms → badge pops (scale 0.85→1, opacity, 180 ms, no bounce) → coach bubble rises 160 ms | Instant state swaps; arrow fades 100 ms; no auto-playthrough |
| **Retry** | Correction payoff | Wrong move: piece snaps back 120 ms + red square tint fades 240 ms. Correct: piece lands on best-move square 180 ms, "?" badge flips to "Best" 200 ms, subtle flat green tint pulse 300 ms | Crossfade only |
| **Result** | Outcome reveal | Keep final position 500 ms → dialog 260 ms → 3 stat cards count up 280 ms staggered 60 ms → one-shot flat confetti 900 ms (wins, once per session) | Dialog immediate, counts instant, no confetti |
| **Review loading** | Perceived speed | Board plays game at 140 ms/ply; progress bar `scaleX` 200 ms; status copy swaps with 120 ms fade; minimum 350 ms per phase so text doesn't strobe | Static board, progress bar only |
| **Navigation** | Continuity | Keep board mounted across Review/Analysis/Play; only chrome crossfades 140 ms; pushed pages slide 24 px + fade 200 ms; tab pill 180 ms | 120 ms opacity |
| **Celebrations** | Daily puzzle / lesson / tier mastery | Streak chip increments 240 ms, flat confetti 800 ms, "Next" button pulse 1.02 once; never loops | Static success card |

### 6.5 Rules

- Animate **transform and opacity** only; color/border changes are fine at ≤150 ms. Never animate `width`, `height`, `top/left`, or `box-shadow`.
- Feedback ≤200 ms; state changes ≤300 ms; entrances ≤360 ms; exits ≈75% of entrance.
- No infinite decorative animations (shimmer, glow, pulsing dots) except functional loading indicators.
- Every JS-driven animation must check `prefers-reduced-motion` — CSS media queries alone are insufficient.
- `will-change` only while an animation is active; clean up timers/intervals when a phase completes.

---

## 7. Accessibility & Responsive Detail

### 7.1 Contrast (measured)

See P1-2 table. Additional passes: `#a19b90` on rail `#22211f` = 5.83:1; inactive tab `#8f8a82` on `#1b1a18` = 5.07:1; error text `#f5b4b2` on `#3a1f1e` = 8.64:1; danger button white on `#ca3431` = 5.19:1. Fixing CTA green, classification chips, placeholder and `#8b8987` clears the AA failures found.

### 7.2 Headings, landmarks and labels

- **No `h1` on desktop/tablet Review**; mobile Review has `h1` "Game Review".
- **Two visible `h1`s** on mobile empty Review ("Game Review" + "No game loaded yet"), Import, History, Themes, Lessons ("Lessons" + "Interactive Lessons").
- Play page `h1` is "Play Bots" even when Pass & Play is selected; Openings page `h1` is the panel title "Opening Explorer".
- `MoveList` `aria-label` masks badge labels; desktop sidebar has no speaker/AI controls; BYOK TTS key input is placeholder-only.
- `role="tablist"` in ImportHub lacks `tabpanel`/`aria-controls`/arrow keys.

### 7.3 Keyboard

- Review: `←/→`, `Home/End`, `Space`, `F`, `Esc` (variation/promotion). Bugs: Space on focused button, Ctrl/Cmd+F, no modifier guard.
- Everywhere else (Puzzles, Lessons, Play, Openings, global navigation): no keyboard shortcuts, no `?` help overlay, no focus-on-mount management when switching views (focus can remain on a hidden rail button).
- EvalGraph and mobile filmstrip have no keyboard equivalents for scrubbing beyond prev/next.

### 7.4 Touch targets

| Surface | Targets <44 px | Worst examples |
|---|---|---|
| Tablet 820×1180 Review | 47 | Filmstrip moves 33×28, Starting 47×28, Prev/Next 40×40 |
| Phone 360×640 Review | 49 | Same filmstrip family |
| Mobile Lesson open | 6 (5 <24) | Step dots 87×8, "All Lessons" 69×18 |
| Mobile Openings | 16 (1 <24) | Mode tabs 125×25, rows 374×36, "Games" 54×20 |
| Mobile Settings | 25 (6 <24) | Toggles 40×22, sliders 22 px high |
| Mobile Themes | 26 (6 <24) | Custom colors 146×22, color inputs 22 px |
| Mobile Puzzles | 1 | Levels 77×32 |
| Desktop Puzzles/Lessons/Openings/Play/Settings | 8 / 8 / 16 / 15 / 24 | Mode tabs 30–32 px, segmented side 26 px, toggles 40×22 |

### 7.5 Layout measurements

- **Mobile 390×844 Review:** 53 px gap header→coach; 57 px gap bottom bar→filmstrip; board 376×376 at x=13; EvalBar 12 px at far left.
- **Mobile 360×640 Review:** board 280×280; coach title truncates.
- **Tablet 820×1180:** no header/tab bar, rail 78 px, mobile player, no Analysis control, 47 targets <44 px.
- **Desktop 1440×900:** rail 228 px, board 674×674 at (298,113), sidebar 444 px; no overflow.
- **Live production:** Chess.com URL import fails; PGN import works; mobile live shell matches HEAD.

---

## 8. Persona Red Flags

**Alex — Impatient Power User (Chess.com migrant, 1600 rapid)**
- `Ctrl+F` flips the board instead of opening find; Space on a focused button starts auto-play.
- No engine PV/MultiPV panel on desktop; variations are transient and can't be promoted or saved.
- Retry rejects an equally good move and breaks after one wrong try.
- AI Coach can only run automatically on every move (token cost) with no "Ask" button or follow-up question.
- End of review CTA is "Re-run Game Review"; no key-moments navigation. ⚠️ High abandonment risk.

**Jordan — Confused First-Timer**
- Lands on a small "No game loaded yet" card with no explanation of the product's value.
- Desktop Puzzles shows "DAILY & ARCHIVE APIS", "Live", "Lichess DB", five level tiles with 9 px text, and 12+ controls.
- Play tiers read "Beg / Int / Adv / Mst / Eng"; Lessons shows "Curated Guide (20) / Live Library (94)" without explaining the difference.
- Taps Explain on mobile: nothing visible happens if TTS is unavailable/muted. ⚠️ Will abandon at Puzzles or Play.

**Sam — Accessibility-Dependent User**
- Primary CTA contrast 2.22–2.41:1; coach chips 1.68–3.13:1; placeholder 4.04:1.
- Focus escapes Resign dialog; GameOver dialog does not take focus; `aria-modal` mismatched with interactive sidebar.
- EvalGraph is a pointer-only `role="img"`; desktop MoveList aria-labels hide "Mistake/Blunder"; Review has no `h1`; duplicate `h1`s elsewhere.
- Reduced-motion users still get the full board playthrough and 1.6 s result delay; 8 px step dots and 28 px filmstrip buttons are hard to hit. ⚠️ Multiple WCAG AA failures.

**Casey — Distracted Mobile User**
- Browser/Android Back from Settings exits to `about:blank`.
- Mobile bot match has no clocks during a timed 10-min game; mobile Review wastes ~110 px while showing 3 moves.
- Reset to defaults sits at top of Settings with no confirm and wipes API keys. ⚠️ Data loss and trust risk.

**Project-specific — "Maya", Returning Club Player (1300–1800)**
- Wants free unlimited review plus serious analysis: needs engine lines, saved analyses, board editor, phase accuracy, opening drills.
- Will compare accuracy % to Chess.com; a single blunder producing 68–76% accuracy looks punitive and undocumented.
- Will stay for the local/private/$0 promise if analysis depth and reliability match the promise.

---

## 9. Recommended Roadmap

### Now — Week 1 (unblock trust)

1. **P0-1** Deploy proxy + `NEXT_PUBLIC_API_URL`; proxy-first web import; CI smoke test.
2. **P0-2** Rewrite Retry state machine (retryFen, wrong keeps side, success shows corrected position, accept alternatives) + Playwright tests.
3. **P1-1** Keyboard guards (interactive targets, modifiers) + test.
4. **P1-2** Contrast token pass (CTA green/dark ink, chip text, placeholder, filmstrip meta).
5. **P2-5** Clear result interval at lock-in, shorten delay, verify clipboard, fix overlay focus/scope.
6. **P1-5** Reduced-motion hook for JS playthrough and result delay.
7. **P1-8 (part)** Confirm Reset; stop wiping API keys silently.

### Next — Weeks 2–3 (parity & accessibility)

1. **P1-3** Unify breakpoints; tablet Review gets Analysis/Flip/Import/Settings + `h1`; collapsible rail.
2. **P1-4** Shared Dialog primitive (focus trap/restore/inert); EvalGraph keyboard slider; move aria-labels; 44 px targets for filmstrip, lesson dots, toggles, tabs.
3. **P1-6** Unified CoachCard action bar: Listen/Stop with visible state + fallback, Ask AI (opt-in per move, follow-up chips + free text), BYOK test.
4. **P1-7** Key Moments guided mode + end-of-review Summary (phase accuracy, full 10 classes split by color, estimated rating caveat, Retry queue, Share); recalibrate accuracy or document it.
5. **P1-10** Mobile Review layout recovery; mobile match clocks/captured pieces; desktop active-match move list + labeled utilities.
6. **P1-9** History/back stack + deep links (web + Capacitor backButton).
7. **P1-8 (rest)** Backup export/import, manifest + service worker, proxy HF datasets, offline badges.
8. **P2-10 / P2-8** Copy consistency + ImportHub proxy-first/tabs/auto-review toggle.

### Then — Weeks 4–6 (experience & moat)

1. **Analysis hub**: Set Up Position / New Board / Saved Analyses / Explore cards; board editor; desktop engine lines (MultiPV); variation promotion & saving.
2. **Puzzles restructure**: simplify desktop sidebar, remove API jargon, skeleton loading, solve celebration + streak calendar, keyboard shortcuts, puzzle history.
3. **Lessons**: single filter row, mastery path, clarify Curated vs Live + offline state, expand curated catalog.
4. **Motion refactor**: tokens + 8 primitives, remove bounce/glow/shimmer/gradient, transform-only progress/toggles, audit every flow under reduced motion.
5. **Design system normalization**: single token source, flat monochrome icon family, doc reconciliation, remove kickers, one `h1` per page.
6. **Onboarding & help**: value-led landing, first-run 3-bullet sheets for Puzzles/Play/Lessons, `?` shortcut overlay, glossary tooltips.

### Later — differentiation

- Optional account + encrypted cloud sync/backup (still local-first), shareable review links/cards.
- Opening trainer + repertoire builder, puzzle Battle/leaderboards, daily habit loop.
- Live human play via `GameSession`/`GameTransport` (per roadmap), clubs/leaderboards only if community demand is proven.
- AI coach follow-up conversations (streaming, cost estimator, local model option).

---

## 10. Recommended Impeccable Command Sequence

1. **`/audit`** — lock in the contrast, focus, ARIA and touch-target fixes; add automated checks.
2. **`/harden`** — P0 import proxy, Retry state machine, keyboard guards, Reset confirmation, clipboard fallback, backup/export.
3. **`/adapt`** — unify breakpoints, tablet shell, mobile Review vertical layout, mobile match clocks/move list, back stack.
4. **`/clarify`** — state-aware coach copy, remove developer jargon ("APIs", "Live Library", "WASM workers"), label estimated rating and move-time bars.
5. **`/onboard`** — value-led landing, first-run value sheets, Key Moments guided review, shortcut overlay.
6. **`/animate`** — motion tokens, remove bounce/glow/shimmer, transform-only progress, reduced-motion JS, one signature moment per flow.
7. **`/extract`** or **`/normalize`** — single token source, icon family, heading/landmark cleanup, doc reconciliation.
8. **`/optimize`** — clear intervals, dynamic-import non-Review workspaces, lazy images, bundle budget.
9. **`/polish`** — final pass on truncation, micro-type, theme names, EvalGraph context, focus states.

> You can ask me to run these one at a time, all at once, or in any order you prefer. Re-run `/audit` after fixes to see the score improve.

---

## 11. Evidence Index

| Evidence | File |
|---|---|
| Desktop results & timings | `.workbuddy-ai/audit-2026-12-24/desktop-results.json` |
| Keyboard / Retry / dialog verification | `.workbuddy-ai/audit-2026-12-24/verify-results.json` |
| Mobile / tablet / small-phone audits | `.workbuddy-ai/audit-2026-12-24/responsive-results.json`, `mobile-results.json`, `mobile2-results.json`, `mobile3-results.json` |
| Live site + reduced motion | `.workbuddy-ai/audit-2026-12-24/live-reduced-results.json` |
| Chess.com reference | `.workbuddy-ai/audit-2026-12-24/chesscom-results.json` |
| Screenshots | `.workbuddy-ai/audit-2026-12-24/shots/` (key: `d05-review-mistake.png`, `v04-direct-retry-after-best.png`, `m02e-mobile-reviewed.png`, `m04b-play-match.png`, `m08-lesson-open.png`, `t02-review-sample.png`, `d07b-puzzles-daily.png`, `d10b-play-match.png`, `live03-import-result.png`, `chess-home.png`, `chess-analysis.png`) |
| Source references | `BrilliantApp.tsx`, `MobileReviewPlayer.tsx`, `CoachCard.tsx`, `MoveList.tsx`, `EvalGraph.tsx`, `GameOverOverlay.tsx`, `LocalPlayWorkspace.tsx`, `SettingsPanel.tsx`, `ImportHub.tsx`, `puzzle-api.ts`, `lesson-api.ts`, `review.ts`, `globals.css` |
