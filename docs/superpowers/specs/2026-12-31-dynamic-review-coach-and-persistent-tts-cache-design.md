# Dynamic Game Review Coach & Persistent TTS Audio Cache — Design

- **Date:** 2026-12-31
- **Status:** Draft (pending user approval)
- **Scope:** `packages/chess-core` (dynamic motif detection, written template engine, predetermined spoken coach catalog) and `apps/web` (persistent IndexedDB TTS audio cache, cache-first playback without cold model boot, Listen/Explain alignment, Settings Voice cache management).

---

## 1. Intent & Why

Game Review currently relies on a small set of deterministic motif checks and prints fairly rigid explanations that embed unique SAN moves, squares, and evaluation scores into both the written card and `spokenText`. As a result:

1. Common real-game mistakes — such as **hanging a pawn**, making a **bad trade**, **missing a free capture**, **trapping a piece**, **overloading a defender**, **neglecting king safety**, or **attacking f2/f7** — are either skipped entirely (e.g. `detectHangingPieces` explicitly excludes pawns) or fall back to generic lines like *"Gives up a small slice of your advantage."*
2. Local neural TTS models (**Kokoro-82M** ~80 MB, **Piper** ~63–121 MB) and **BYOK Cloud TTS** only cache audio in volatile RAM (`Map`) and receive unique per-position strings every move. Every page reload or new game forces slow WASM re-synthesis (or repeat cloud API charges), even when the user repeatedly encounters the exact same tactical lesson.

**Goal:** Give Game Review rich **dynamic tactical/positional detection + template filling** for the written Coach card while pairing it with a finite catalog of **detailed, predetermined spoken lines** whose synthesized audio is **automatically persisted on device** per `(tier, voiceId)` so that after the first play of a line, every future occurrence across games and sessions replays instantly — even before the neural model finishes cold-starting.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Richer dynamic detection (`packages/chess-core`):** Detect hanging pawns (with false-positive filtering), hanging minor/major pieces, bad trades / losing exchanges, missed free captures, forks, absolute/relative pins, skewers, discovered attacks/checks, double checks, back-rank mates & threats, trapped pieces, overloaded defenders, deflection, f2/f7 attacks, exposed king / king safety slips, promotions, passed pawns, simplification, open files, development, castling, center control, and mate transitions.
- **Dynamic written template filling:** Fill detailed, human-sounding Coach card `headline` and `explanation` templates with exact detected slots (piece names, squares, target piece, refutation preview, stronger move, opening name, clock note, evaluation).
- **Predetermined detailed spoken lines (Option A):** Populate `CoachFeedback.spokenText` from a reusable, detailed voice catalog keyed by `spokenKey` (e.g. `blunder:hanging_pawn`, `blunder:hanging_piece:knight`, `miss:missed_mate`), containing natural coaching guidance with **no unique square coordinates, raw SAN tokens, or eval numbers**.
- **Automatic persistent audio cache (`apps/web`):** Automatically save synthesized audio clips to IndexedDB on first play for Kokoro, Piper, and BYOK Cloud TTS, keyed by `(tier, voiceId, normalizedChunkText)` with LRU eviction.
- **Instant cache-first replay:** On a persistent cache hit, play directly from IndexedDB via Web Audio without waiting for Kokoro/Piper WASM model initialization.
- **Unified playback path:** Align the **Listen / Explain** button with **Auto-Read** and **Background Prefetch** so all three speak `coach.spokenText` and hit the same cache.
- **Clean storage lifecycle:** Show cached clip count/size and a "Clear voice cache" control in Settings → Voice; clean up tier clips when removing Kokoro/Piper models and wipe all clips on `clearAllLocalData()`.

### Non-Goals
- Eagerly pre-generating the entire voice catalog in the background right after model download.
- Bundling pre-recorded static MP3/Opus files into the web/APK bundle.
- Modifying Stockfish evaluation depth, MultiPV behavior, or move classification thresholds (`review.ts` classification math stays unchanged).
- Changing how BYOK LLM follow-up replies or move-announcement `sanToSpokenText` work (existing exports remain intact).
- Exporting cached TTS audio clips inside JSON backups (`buildBackup()` excludes binary audio cache).

### Anti-Goals
- **False-positive "You hung a pawn" callouts** on theoretical gambits, safe trades, or poison pawns that Stockfish does not punish.
- **Unbounded storage growth** on mobile/Android WebView.
- **Breaking playback** in private/incognito browsers where IndexedDB may throw or reject writes (must fall back gracefully to in-memory cache).
- **Breaking legacy saved games** stored in IndexedDB whose `AnalyzedMove.coach` predates `spokenKey`.

---

## 3. Constraints

- **OS / Browser SpeechSynthesis (`tier: 'os'`):** Plays instantaneously with 0 MB download and does not expose raw audio bytes to save. It speaks the exact same improved predetermined `spokenText`. Whenever the user later downloads Kokoro/Piper or enables BYOK Cloud TTS, the persistent cache automatically begins storing clips on first synthesis.
- **Monorepo boundaries:** `packages/chess-core` must remain pure TypeScript with zero DOM/browser APIs; IndexedDB and Web Audio stay strictly inside `apps/web`.
- **Backward compatibility:** Preserve existing exported functions (`detectMoveMotifs`, `buildCoachFeedback`, `sanToSpokenText`, `formatSpokenCoachMessage`) and keep all existing `packages/chess-core` Vitest tests passing.
- **Android Capacitor WebView & Service Worker:** IndexedDB lives outside the service worker shell cache (`pb-shell-*`) and persists across app updates.

---

## 4. Approaches Considered

1. **Approach 1 (Selected): On-Demand Persistent Audio Cache + Motif-First Template Engine**
   - Expand deterministic motif detection in `chess-core`, separate dynamic written template filling from a finite predetermined spoken catalog, and persist generated TTS audio chunks automatically in IndexedDB on first play with LRU eviction and cache-first playback.
   - *Why chosen:* Matches the exact user goal ("maybe the first time there is a delay, then cached automatically"), works across Kokoro, Piper, and BYOK, keeps APK/bundle size at 0 extra MB, and avoids burning mobile battery/CPU pre-generating unused clips.
2. **Approach 2: Eager Background Pre-Generation After Model Download**
   - Immediately synthesize all ~150 spoken lines after downloading Kokoro/Piper.
   - *Rejected because:* Spikes CPU/battery for 2–5 minutes on phones right after download and stores clips for motifs the user may never encounter.
3. **Approach 3: Bundled Pre-Recorded Audio Files**
   - Ship static MP3/Opus files in `public/`.
   - *Rejected because:* Bloats the web/APK download by tens of MB and ignores the user's chosen Kokoro/Piper/BYOK voice.

---

## 5. Architecture & Detailed Design

### 5.1 Dynamic Motif Detection (`packages/chess-core/src/motifs.ts` & `types.ts`)

Extend `TacticalMotifKind` in `packages/chess-core/src/types.ts` with:
- `'hanging_pawn'`
- `'bad_trade'`
- `'missed_capture'`
- `'promotion'`
- `'king_safety'`
- `'sacrifice'`

Extend `DetectMotifsInput` (all new fields optional for backward compatibility):
- `classification?: MoveClassification`

Update `detectMoveMotifs()` in `packages/chess-core/src/motifs.ts` to add / refine detectors across the 4 states (`posBefore`, `posAfterPlayed`, `posAfterRefutation`, `posAfterBest`):

1. **Hanging Pawn (`hanging_pawn`, `source: 'refutation'`, priority ~64):**
   - Inspect mover's pawns in `posAfterPlayed` using pin-aware SEE (`seeLossForOwner` or attacker/defender check) to find undefended or net-losing attacked pawns.
   - **False-positive guard:** Only emit when:
     - The pawn was NOT already hanging/losing in `posBefore` (or it is the pawn that just moved to `move.to`), AND
     - Either `refutationPvUci[0]` directly captures on that pawn's square, OR the move caused an objective drop for the mover (`evalBefore` vs `evalAfter` drops ≥ 70 cp, or `classification` is `inaccuracy`/`mistake`/`blunder`).
   - Records `piece: 'pawn'`, `targetSqs: [pawnSq]`, `attackerSq`, threat arrow.

2. **Hanging Piece (`hanging_piece`, `source: 'refutation'`, priority `68 + roleValue * 2`):**
   - Keep separate from pawns (`role !== 'king' && role !== 'pawn'`).
   - Add before/after + refutation verification so already-doomed pieces in a forced recapture aren't mislabeled when a better explanation (like `bad_trade`) applies.

3. **Bad Trade / Losing Exchange (`bad_trade`, `source: 'refutation'`, priority ~76):**
   - Fires when `move.isCapture` (or moving onto a defended square), the mover's piece on `move.to` loses net material in `seeLossForOwner(posAfterPlayed, toSq)` exceeding the captured piece's value (≥ 150 cp net loss), and `refutationPvUci[0]` recaptures on `move.to` (or mover drops ≥ 150 cp).
   - Stores `piece` (the moved piece), `targetPieces: [capturedPiece]` (when applicable), `targetSqs: [move.to]`.

4. **Missed Free Capture / Winning Capture (`missed_capture`, `source: 'best'`, priority ~78):**
   - Inspect `bestPvUci[0]` on `posBefore`: if the engine's best move was a capture on `bestTo` of an undefended or net-profitable target (`capturedValue - seeLossOnBestTo >= 100 cp`) and the player did not play that capture, emit `missed_capture` with `targetPieces: [capturedRole]`, `targetSqs: [bestTo]`, `piece: bestMoverRole`, and a `best` arrow.

5. **Trapped Piece (`trapped_piece`, `source: 'refutation' | 'best'`, priority ~75):**
   - For a mover's non-pawn, non-king piece that is attacked (or targeted by `refutationPvUci[0]`): check all its legal moves in `posAfterPlayed` (or after the refutation attack); if every legal destination leaves it with net SEE loss ≥ its own value (no safe escape square), emit `trapped_piece`.

6. **Overloaded Defender (`overloaded_defender`, `source: 'refutation' | 'best'`, priority ~74):**
   - Detect when a single friendly piece is the sole defender of two separate enemy-attacked targets (or defends a target while being attacked/deflected in the refutation/best PV).

7. **Deflection (`deflection`, `source: 'played' | 'refutation' | 'best'`, priority ~77):**
   - Detect when a move (played, refutation, or best) attacks or captures on a square defended by a piece that is simultaneously the sole defender of a higher-value piece or back-rank mate square.

8. **Attack on f2 / f7 (`attack_f2_f7`, `source: 'played' | 'refutation' | 'best'`, priority ~72):**
   - Detect direct attacks or captures against `f7` (when Black's king is on `e8`/`f8`/`g8`) or `f2` (when White's king is on `e1`/`f1`/`g1`) during the opening/early middlegame (`move.ply <= 30`).

9. **King Safety (`king_safety`, `source: 'refutation'`, priority ~63):**
   - Detect when an error move pushes a pawn directly in front of a castled king (`f/g/h` for kingside, `a/b/c` for queenside) opening a file/diagonal toward the king, OR leaves an uncastled king exposed in the center while the refutation delivers check or opens the e-file.

10. **Promotion (`promotion`, `source: 'played' | 'best'`, priority ~85):**
    - Emitted when `move.isPromotion` (`source: 'played'`) or `bestPvUci[0]` promotes (`source: 'best'`).

11. **Simplification (`simplification`, `source: 'played'`, priority ~44):**
    - Emitted when `move.isCapture` trades equal-value non-pawn pieces while the mover is ahead in material (`materialDiff` ≥ +2 in mover's favor) and the move is `best`/`excellent`/`good`.

12. **Sacrifice (`sacrifice`, `source: 'played'`, priority ~88):**
    - Emitted when `classification === 'brilliant'` (or verified SEE material offer on a top move) so Brilliant moves always have a structured motif for both written and spoken templates.

*Existing detectors (`checkmate`, `missed_mate`, `allows_mate`, `double_check`, `discovered_check`, `discovered_attack`, `fork`, `skewer`, `pin_absolute`, `pin_relative`, `back_rank`, `passed_pawn`, `castling`, `development`, `open_file`, `center_control`) are preserved and integrated into the priority ranking.*

---

### 5.2 Written Template Engine & Predetermined Spoken Catalog (`packages/chess-core/src/coach-templates.ts`)

Create `packages/chess-core/src/coach-templates.ts` containing two clean, separate layers:

#### Layer A — Dynamic Written Template Filler (for CoachCard UI)
- Inputs: `move`, `classification`, `motifs`, `bestMoveSan`, `refutationLineSan`, `evalAfterStr`, `prevWasBlunder`, `openingName`, `isDubiousBook`, `clockNote`.
- Selects the highest-priority context-appropriate motif:
  - For `blunder` / `mistake` / `inaccuracy`: prefers `source === 'refutation'`, falls back to `source === 'best'` (e.g. `missed_capture`, `missed_mate`).
  - For `miss`: prefers `source === 'best'`.
  - For `brilliant` / `great` / `best` / `excellent` / `good`: prefers `source === 'played'`.
- Fills named template slots (`{san}`, `{piece}`, `{targetPiece}`, `{targetSq}`, `{attackerPiece}`, `{attackerSq}`, `{bestMove}`, `{refPreview}`, `{eval}`, `{opening}`, `{mateIn}`) to generate:
  - **Specific headline** (e.g., `"Nf3 hangs the e4 pawn"`, `"Qb3 walks into a knight fork"`, `"Qh5 misses mate in 2"`, `"Bxf7+ is a brilliant sacrifice!"`).
  - **Detailed multi-part explanation** combining:
    1. What happened on the board with exact piece/square details and refutation preview (e.g. `"(allows Nxe4)"`).
    2. Stronger alternative (`bestMoveSan`) and why (`primaryBest.summary` when available).
    3. Optional clock callout (`clockNote`) and current evaluation (`evalAfterStr`).
- Deterministic variant picking via `(move.ply + move.uci.charCodeAt(0)) % variants.length` gives natural variety in written text while remaining 100% deterministic.

#### Layer B — Predetermined Detailed Spoken Catalog (for TTS)
- Every spoken line is **predetermined, rich, and coordinate-free** (no `e4`, no `Nxf3`, no `-2.45`), designed specifically for clear neural TTS delivery (1–2 sentences, ~85–175 chars).
- Add `spokenKey?: string` to `CoachFeedback` in `packages/chess-core/src/types.ts`.
- **Fallback lookup hierarchy** (`resolveSpokenLine(classification, primaryMotif, context)`):
  1. `${classification}:${motif.kind}:${relevantPiece}` (for piece-specific motifs such as `hanging_piece`, `bad_trade`, `missed_capture`, `trapped_piece`, `fork`, `pin_absolute`, `pin_relative`, `skewer`, `discovered_attack`).
  2. `${classification}:${motif.kind}` (e.g. `blunder:hanging_pawn`, `mistake:hanging_pawn`, `inaccuracy:hanging_pawn`, `blunder:allows_mate`, `miss:missed_mate`, `blunder:back_rank`, `mistake:king_safety`, `brilliant:sacrifice`, `best:castling`, etc.).
  3. `${bucket}:${motif.kind}:${relevantPiece}` then `${bucket}:${motif.kind}`, where `bucket` maps `inaccuracy|mistake|blunder -> 'error'`, `miss -> 'miss'`, `brilliant|great|best|excellent|good -> 'positive'`.
  4. Special classification keys: `book:dubious`, `book:theory`, `best:checkmate`, `best:equal_top`, `miss:punish_blunder`.
  5. Final fallback: `${classification}:generic` (guaranteed non-empty for all 10 `MoveClassification` values).
- Example entries:
  - `blunder:hanging_pawn`: *"You hung a pawn here, giving your opponent a free target and weakening your structure. Always scan which pawns lose protection after you move."*
  - `mistake:hanging_pawn`: *"That move leaves a pawn undefended for your opponent to capture for free. Supporting it first would have kept your position solid."*
  - `blunder:hanging_piece:knight`: *"You hung your knight on that move, leaving it completely undefended. Check every opponent attack before committing your pieces."*
  - `blunder:hanging_piece:queen`: *"Careful — you just left your queen hanging! Always double-check whether your queen is safe before making a move."*
  - `blunder:bad_trade:queen`: *"That capture loses your queen in an unfavorable exchange. Count attackers and defenders carefully before trading."*
  - `miss:missed_capture:pawn`: *"You missed a chance to win a free pawn right there. Look for undefended targets before playing a quiet move."*
  - `blunder:fork`: *"That blunder walks straight into a fork, letting your opponent attack two of your pieces at once."*
  - `miss:missed_mate`: *"You missed a forced checkmate! When the enemy king is exposed, always check forcing moves first."*
  - `brilliant:sacrifice`: *"What a brilliant sacrifice! Giving up material here opens a decisive tactical attack that keeps the initiative firmly in your hands."*

- `buildCoachFeedback()` in `packages/chess-core/src/coach.ts` delegates written text & spoken line resolution to `coach-templates.ts`, returning `{ headline, explanation, tacticalTag, bestMoveSan, bestLineSan, refutationLineSan, motifs, motifArrows, clockNote, spokenKey, spokenText }`.

---

### 5.3 Persistent TTS Audio Cache (`apps/web/src/lib/tts-cache.ts`)

Create a self-contained IndexedDB audio cache module `apps/web/src/lib/tts-cache.ts`:

- **Database:** `project-brilliant-tts-cache` (version 1), object store `clips` with `keyPath: 'key'` and index `by_lastUsedAt` on `lastUsedAt`.
- **Key format:** `${tier}|${voiceId}|${normalizeCacheText(text)}` where `normalizeCacheText` trims and collapses internal whitespace.
  - For BYOK Cloud TTS, `voiceId` incorporates `endpoint|model|voice` so switching cloud models or endpoints never returns mismatched clips.
  - Keying by `(tier, voiceId, normalizedChunkText)` automatically caches **both** predetermined Game Review lines and Lessons / repeated phrases across sessions.
- **Stored record:**
  ```ts
  export interface CachedTtsClip {
    key: string;
    tier: 'kokoro' | 'piper' | 'byok';
    voiceId: string;
    mimeType: string;
    data: ArrayBuffer;
    byteLength: number;
    createdAt: number;
    lastUsedAt: number;
  }
  ```
- **Limits & LRU eviction:**
  - `MAX_CACHE_BYTES = 60 * 1024 * 1024` (60 MB) and `MAX_CACHE_CLIPS = 450`.
  - On `put()`, if `totalBytes + clip.byteLength > MAX_CACHE_BYTES` or `count >= MAX_CACHE_CLIPS`, delete oldest records by `by_lastUsedAt` cursor until within budget.
  - On `get()`, return the clip immediately and asynchronously touch `lastUsedAt` (throttled/fire-and-forget so reads stay fast).
- **Resilience:** All DB calls catch and swallow errors (e.g. Safari/Firefox private mode, `QuotaExceededError`) so TTS silently falls back to RAM cache without throwing.
- **Public API:**
  - `getCachedTtsClip(tier, voiceId, text): Promise<{ data: ArrayBuffer; mimeType: string } | null>`
  - `putCachedTtsClip(tier, voiceId, text, data: ArrayBuffer, mimeType: string): Promise<void>`
  - `getTtsCacheStats(): Promise<{ clips: number; bytes: number; byTier: Record<string, { clips: number; bytes: number }> }>`
  - `clearTtsCacheForTier(tier: 'kokoro' | 'piper' | 'byok'): Promise<void>`
  - `clearAllTtsCache(): Promise<void>`

---

### 5.4 Cache-First TTS Engine Integration (`apps/web/src/lib/tts-engine.ts`)

Update `ChunkedWorkerTtsAdapter` (shared by `KokoroLocalTtsAdapter` and `PiperLocalTtsAdapter`):

1. **Remove eager `ensureReady()` gate from `speak()`:**
   - Currently `speak()` awaits `this.ensureReady()` before looking up chunks, forcing the WASM neural model to load even if every chunk is already cached!
   - Instead, `speak()` calls `getChunk(chunk, voice, 0)` directly.
   - `getChunk()` resolves in 3 fast tiers:
     1. **RAM LRU (`this.chunkCache`)** — synchronous hit.
     2. **IndexedDB (`getCachedTtsClip(this.tier, voice, text)`)** — async hit (~2–10 ms), promotes to RAM LRU and kicks off `ensureDecoded()`, **bypassing the worker and `ensureReady()` completely**.
     3. **Worker synthesis queue (`pump()`)** — only on a true cache miss does `pump()` call `await this.ensureReady()`, run WASM synthesis, store in RAM LRU, and fire-and-forget `putCachedTtsClip(this.tier, voice, text, wavCopy, 'audio/wav')`.
   - *Note:* Always pass `buffer.slice(0)` when persisting to IndexedDB so `decodeAudioData` (which detaches passed ArrayBuffers in some browsers) never races with IDB writes.
2. **Prefetch skips persisted clips:**
   - `prefetch()` checks RAM LRU first, then checks `hasCachedTtsClip` / `getCachedTtsClip` asynchronously before queueing a worker job — if already on disk, it simply warms RAM + decoded `AudioBuffer` without invoking WASM!
3. **Model deletion cleanup:**
   - `KokoroLocalTtsAdapter.clearCachedModel()` calls `await clearTtsCacheForTier('kokoro')`.
   - `PiperLocalTtsAdapter.clearCachedModel()` calls `await clearTtsCacheForTier('piper')`.

Update `ByokCloudTtsAdapter`:
1. In `speak()` and `prefetch()`: check RAM cache → check `getCachedTtsClip('byok', scopeKey, clean)` → only call `fetch()` on a miss, then persist `await blob.arrayBuffer()` + `blob.type || 'audio/mpeg'` via `putCachedTtsClip(...)`.

---

### 5.5 App & Settings Integration (`apps/web`)

1. **`apps/web/src/components/BrilliantApp.tsx`:**
   - In `handleExplain()`: speak `currentAnalyzed.coach.spokenText || `${currentAnalyzed.coach.headline}. ${currentAnalyzed.coach.explanation}`` so tapping **Listen / Explain** speaks the predetermined cached voice line and shares the exact same cache entries as auto-read and background prefetch.
2. **`apps/web/src/components/MobileReviewPlayer.tsx` (design call):**
   - Update the active move bubble headline (line 521) from hardcoded `formatClassificationHeadline(...)` to `currentAnalyzed.coach.headline || formatClassificationHeadline(currentMove.san, currentAnalyzed.classification)` so mobile users see the new motif-specific headlines consistently across both the active move bubble and `MobileReviewSummary`. Keep written headline templates concise (~22–38 chars) so they fit cleanly with the existing `truncate` + inline Retry + eval chip layout.
3. **`apps/web/src/components/SettingsPanel.tsx`:**
   - In the **Voice** tab, add a compact **"Cached voice lines"** info row displaying cached clip count and formatted size (e.g. `18 lines cached · 2.4 MB`, or `No cached lines yet — lines save automatically as you listen`) plus a **Clear cache** button when `clips > 0`.
   - Refresh stats when opening the Voice tab, after clearing the cache, or after removing Kokoro/Piper models.
4. **`apps/web/src/lib/storage.ts`:**
   - In `clearAllLocalData()`: also invoke `await clearAllTtsCache()` so clearing all local data leaves no orphaned audio clips behind.

---

## 6. Verification Plan (What Must Be Proven Before Done)

- **Test harness setup (design call — zero new dependencies):**
  - Reuse the already-installed workspace `vitest` binary (from `packages/chess-core`) by adding `"test": "vitest run"` to `apps/web/package.json`, adding `apps/web/vitest.config.ts` (with `@/*` path alias), excluding `**/*.test.ts` from `apps/web/tsconfig.json` so `next build` is unaffected, and updating root `package.json` `test` script to run both `@project-brilliant/chess-core` and `@project-brilliant/web`.
  - Keep zero new npm dependencies by testing `tts-cache.ts` via an injectable/mockable IndexedDB layer (or lightweight in-memory fake IDB) and testing `ChunkedWorkerTtsAdapter` with lightweight Worker/AudioContext stubs.
- **Unit tests (`packages/chess-core`):**
  - Dynamic detection tests for hanging pawn (positive case + false-positive guard for safe/gambit pawn), hanging piece, bad trade, missed free capture, trapped piece, overloaded defender, deflection, f2/f7 attack, king safety, promotion, simplification, and sacrifice.
  - Written template tests verifying exact piece/square/bestMove/refutation filling and concise headline lengths.
  - Predetermined spoken catalog tests verifying:
    - Every classification + motif resolves to a non-empty detailed `spokenText` and valid `spokenKey`.
    - Spoken lines contain **no raw SAN tokens, square coordinates (like `f3`, `e4`), or eval numbers (like `-2.10`)** so cache keys stay reusable across games.
    - Two different positions with the same mistake (e.g. hanging a pawn on `e4` vs hanging a pawn on `d5`) produce **different** move-specific written `explanation`s but the **exact same** `spokenKey` and `spokenText`.
- **Web unit tests & build checks (`apps/web`):**
  - Unit tests for `tts-cache.ts` (put/get roundtrip, LRU eviction by clip count and byte cap, tier clearing, graceful degradation when IndexedDB is unavailable) and cache-first playback in `ChunkedWorkerTtsAdapter` (verifying a cached clip plays without invoking worker `init`/`generate`).
  - Full workspace build (`npm run build`) and test suite (`npm test`) passing cleanly with zero TypeScript errors.

---

## 7. Left to the Builder

- Exact prose wording of the ~120–160 predetermined spoken lines and written template variants (following the style guidelines in Section 5.2: natural, encouraging, concrete chess coaching, 1–2 sentences, 85–175 chars).
- Exact helper decomposition inside `motifs.ts` and `coach-templates.ts`.
- Styling details of the compact "Cached voice lines" row in `SettingsPanel.tsx` matching existing Voice tab cards.
