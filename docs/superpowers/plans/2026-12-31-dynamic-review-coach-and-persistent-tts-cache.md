# Dynamic Game Review Coach & Persistent TTS Audio Cache Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade Game Review's deterministic AI coach with comprehensive dynamic motif detection and slot-filled written explanations, paired with a finite catalog of detailed predetermined spoken lines backed by a persistent IndexedDB cache-first audio layer across Kokoro, Piper, and BYOK TTS.

**Architecture:** `packages/chess-core` gains expanded 4-state deterministic motif detectors (`motifs.ts`) and a new template + spoken-catalog module (`coach-templates.ts`) wired into `buildCoachFeedback()`. `apps/web` adds a dedicated IndexedDB LRU audio cache (`tts-cache.ts`), rewires `ChunkedWorkerTtsAdapter` and `ByokCloudTtsAdapter` for cache-first playback that skips cold WASM model boot on cache hits, aligns Listen/Explain with `spokenText`, updates mobile review headlines, and exposes cache stats/clearing in Settings → Voice.

**Tech Stack:** TypeScript 5.8, `chessops` 0.15, Vitest 5.1, Next.js 16 / React 19, IndexedDB, Web Audio API, Kokoro-82M / Piper WASM workers.

**Spec:** `docs/superpowers/specs/2026-12-31-dynamic-review-coach-and-persistent-tts-cache-design.md`

## Global Constraints

- `packages/chess-core` must remain pure TypeScript with zero DOM/browser APIs (`window`, `indexedDB`, `AudioContext` stay strictly in `apps/web`).
- No circular imports inside `packages/chess-core` (`motifs.ts` must not import from `review.ts` or `coach.ts`).
- Preserve all existing public exports and signatures (`detectMoveMotifs`, `buildCoachFeedback`, `sanToSpokenText`, `formatSpokenCoachMessage`, `validateCoachResponseSan`) and keep all existing `packages/chess-core` tests passing.
- Spoken TTS catalog entries must contain **zero** square coordinates (`a1`–`h8`), **zero** raw SAN tokens (`Nxf3+`, `O-O`), and **zero** numeric eval strings (`+1.50`, `-M2`).
- Written headline templates must stay concise (~22–38 chars) so they fit mobile review bubbles cleanly alongside badges and eval chips.
- Persistent TTS cache uses a dedicated IndexedDB database `project-brilliant-tts-cache` (version 1) capped at **60 MB** and **450 clips** (LRU eviction), excluded from JSON backups, and never throws to callers when IndexedDB is unavailable or over quota.
- Zero new npm dependencies: reuse the workspace's already-installed `vitest` binary for `apps/web` tests, excluding `**/*.test.ts` from `apps/web/tsconfig.json`.

## Review Focus

- **Opening gambit / safe trade false-positive guard:** Moves like `1. e4 d5` or `1. d4 d5 2. c4` (Queen's Gambit) leave a pawn attacked without being a mistake — `hanging_pawn` must NOT fire when eval doesn't drop and the refutation doesn't profitably punish it (pinned in Task 1).
- **ArrayBuffer detachment race:** `AudioContext.decodeAudioData()` detaches its input `ArrayBuffer` in Chromium/Android WebView; `tts-engine.ts` must persist a `.slice(0)` copy to IndexedDB so cached bytes are never empty or corrupted after playback (pinned in Task 4).
- **Private mode / QuotaExceededError resilience:** When `indexedDB` is undefined or throws on `open`/`put`, `tts-cache.ts` and `tts-engine.ts` must degrade silently to RAM-only caching without interrupting speech playback (pinned in Task 3 & Task 4).
- **Cache-busting leaks in spoken text:** Any coordinate, SAN token, or numeric score slipping into `spokenText` would break cross-game TTS cache reuse — every catalog entry and `buildCoachFeedback` output must be programmatically asserted coordinate-free (pinned in Task 2).
- **Legacy saved reviews without `spokenKey` or `spokenText`:** Older `StoredGameRecord` entries in IndexedDB must still play via Listen/Explain and render cleanly in `MobileReviewPlayer` without crashing (pinned in Task 5).

---

### Task 1: Dynamic Motif Detectors & Types (`packages/chess-core`)

**Files:**
- Modify: `packages/chess-core/src/types.ts:138-188`
- Modify: `packages/chess-core/src/motifs.ts`
- Test: `packages/chess-core/src/__tests__/motifs.test.ts`

**Interfaces:**
- Consumes: `chessops` (`Chess`, `attacks`, `between`, `ray`, `parseFen`, `parseSquare`, `parseUci`, `makeSquare`, `SquareSet`).
- Produces:
  - Updated `TacticalMotifKind` union in `packages/chess-core/src/types.ts` adding `'hanging_pawn' | 'bad_trade' | 'missed_capture' | 'promotion' | 'king_safety' | 'sacrifice'`.
  - Updated `CoachFeedback` in `packages/chess-core/src/types.ts` adding `spokenKey?: string`.
  - Updated `DetectMotifsInput` in `packages/chess-core/src/motifs.ts` adding optional `classification?: MoveClassification`.
  - Expanded `detectMoveMotifs(input: DetectMotifsInput): DetectMotifsResult` in `packages/chess-core/src/motifs.ts`.

- [ ] **Step 1: Write the failing unit tests in `packages/chess-core/src/__tests__/motifs.test.ts`**

Create `packages/chess-core/src/__tests__/motifs.test.ts` with targeted FEN + `ParsedMove` + PV fixtures asserting:
1. `hanging_pawn` fires when a move leaves a pawn undefended and `refutationPvUci` captures it (e.g. `1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Nc3` → no, e.g. `1. e4 e5 2. Bc4 Nf6 3. Nc3` vs `1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Nf3` leaving e4 pawn hanging to `Nxe4` with `evalBefore: +20`, `evalAfter: -140`, `refutationPvUci: ['f6e4']`), expecting `motifs.some(m => m.kind === 'hanging_pawn' && m.source === 'refutation' && m.targetSqs?.includes('e4'))`.
2. **False-positive guard (Review Focus #1):** On `1. d4 d5 2. c4` (Queen's Gambit, `evalBefore: +25`, `evalAfter: +20`, `classification: 'book'`, `refutationPvUci: ['e7e6']`), `hanging_pawn` must NOT be emitted.
3. `bad_trade` fires when a queen or rook captures a defended pawn/minor piece losing ≥ 150 cp net material in SEE (e.g. `Qxf7+` defended by king with `refutationPvUci: ['e8f7']`), expecting `motifs.some(m => m.kind === 'bad_trade' && m.source === 'refutation')`.
4. `missed_capture` fires when `bestPvUci[0]` captures an undefended opponent piece (e.g. free rook/knight) and the player plays a quiet move instead, expecting `motifs.some(m => m.kind === 'missed_capture' && m.source === 'best')`.
5. `trapped_piece` fires when a mover's bishop/knight/rook/queen is attacked in `posAfterPlayed` (or after `refutationPvUci[0]`) and has zero safe legal escape squares.
6. `overloaded_defender` fires when a single friendly piece is the sole defender of two separate enemy-attacked pieces.
7. `deflection` fires when a move (or best/refutation move) attacks or captures a square defended by the sole defender of a higher-value piece.
8. `attack_f2_f7` fires when an opening move (`ply <= 30`) directly attacks or captures on `f7` or `f2` against an uncastled/home-rank king.
9. `king_safety` fires when an error move pushes a shield pawn (`f`/`g`/`h`) directly in front of a castled king, opening a line toward the king with an eval drop.
10. `promotion` fires when `move.isPromotion` (`source: 'played'`) or `bestPvUci[0]` promotes (`source: 'best'`).
11. `simplification` fires when a player ahead by ≥ 2 material makes an equal non-pawn piece trade with `classification: 'best'`.
12. `sacrifice` fires when `classification: 'brilliant'`.

- [ ] **Step 2: Run the new test file to verify it fails**

Run: `npx vitest run src/__tests__/motifs.test.ts` (cwd `packages/chess-core`)
Expected: FAIL (missing new motif kinds / detectors).

- [ ] **Step 3: Update `packages/chess-core/src/types.ts`**

Add `'hanging_pawn' | 'bad_trade' | 'missed_capture' | 'promotion' | 'king_safety' | 'sacrifice'` to `TacticalMotifKind`, and add `spokenKey?: string` to `CoachFeedback`.

- [ ] **Step 4: Implement the new motif detectors in `packages/chess-core/src/motifs.ts`**

Keep `motifs.ts` self-contained (zero imports from `review.ts`). Add a compact pin-aware static exchange helper `staticExchangeLossCp(pos: Chess, targetSq: Square): number` using `chessops` `kingAttackers`/`ray`/`SquareSet`, then implement:
- `detectHangingPawns(posBefore, posAfter, move, evalBefore, evalAfter, refutationPvUci, classification)` (priority `64`, with before/after + refutation-or-eval-drop guard).
- Refine `detectHangingPieces` (priority `68 + ROLE_VALUE[role] * 2`, before/after check so freshly exposed or moved pieces take priority over stale pre-existing threats).
- `detectBadTrade(posAfter, move, evalBefore, evalAfter, refutationPvUci)` (priority `76`).
- `detectMissedCapture(posBefore, move, bestPvUci)` (priority `78`).
- `detectTrappedPiece(posAfter, moverColor, refState, source)` (priority `75`).
- `detectOverloadedDefender(pos, defenderColor, source)` (priority `74`).
- `detectDeflection(posBefore, posAfter, moveToSq, moverColor, source)` (priority `77`).
- `detectAttackF2F7(pos, moverColor, moveToSq, ply, source)` (priority `72`).
- `detectKingSafety(posBefore, posAfter, move, evalBefore, evalAfter, refState, classification)` (priority `63`).
- `detectPromotion(move, bestPvUci)` (priority `85`).
- `detectSimplification(posBefore, move, classification)` (priority `44`).
- `sacrifice` emission when `classification === 'brilliant'` (priority `88`).

Deduplicate motifs by `${kind}:${source}:${targetSqs?.join(',') ?? ''}` keeping the highest priority, then sort descending and keep up to 4 unique arrows.

- [ ] **Step 5: Run tests to verify all `chess-core` tests pass**

Run: `npm run test --workspace=@project-brilliant/chess-core`
Expected: PASS (both `motifs.test.ts` and all existing `core.test.ts` / `arrows.test.ts`).

- [ ] **Step 6: Commit Task 1**

```bash
git add packages/chess-core/src/types.ts packages/chess-core/src/motifs.ts packages/chess-core/src/__tests__/motifs.test.ts
git commit -m "feat(chess-core): expand dynamic tactical and positional motif detection"
```

---

### Task 2: Written Template Engine & Predetermined Spoken Catalog (`packages/chess-core`)

**Files:**
- Create: `packages/chess-core/src/coach-templates.ts`
- Modify: `packages/chess-core/src/coach.ts:55-260`
- Modify: `packages/chess-core/src/review.ts:1270-1290`
- Modify: `packages/chess-core/src/index.ts`
- Test: `packages/chess-core/src/__tests__/coach-templates.test.ts`

**Interfaces:**
- Consumes: `TacticalMotif`, `TacticalMotifKind`, `MoveClassification`, `ParsedMove`, `PieceRole`, `CoachFeedback` from `types.ts`; `detectMoveMotifs` from `motifs.ts`.
- Produces:
  - `SPOKEN_COACH_CATALOG: Readonly<Record<string, string>>` in `packages/chess-core/src/coach-templates.ts`.
  - `resolveSpokenCoachLine(input: ResolveSpokenLineInput): { spokenKey: string; spokenText: string }` in `packages/chess-core/src/coach-templates.ts`.
  - `renderWrittenCoachFeedback(input: RenderWrittenCoachInput): { headline: string; explanation: string; tacticalTag?: string }` in `packages/chess-core/src/coach-templates.ts`.
  - Updated `buildCoachFeedback(...)` in `packages/chess-core/src/coach.ts` populating `headline`, `explanation`, `tacticalTag`, `spokenKey`, and `spokenText`.
  - Exported from `packages/chess-core/src/index.ts`.

- [ ] **Step 1: Write the failing unit tests in `packages/chess-core/src/__tests__/coach-templates.test.ts`**

Write tests asserting:
1. **Catalog hygiene (Review Focus #4):** Iterate over every `[key, line]` in `Object.entries(SPOKEN_COACH_CATALOG)` and assert:
   - `line.trim().length >= 35 && line.trim().length <= 210`
   - Does NOT match square coordinates (`/\b[a-h][1-8]\b/`)
   - Does NOT match SAN capture/check/castle tokens (`/\b(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x[a-h][1-8])\b/`)
   - Does NOT match numeric eval strings (`/[+-]\d+\.\d+|\bM\d+\b/`)
2. **Every classification has a fallback:** For all 10 `MoveClassification` values, `resolveSpokenCoachLine({ classification, motifs: [] })` returns a non-empty `spokenKey` and `spokenText` present in `SPOKEN_COACH_CATALOG`.
3. **Waterfall priority:** `blunder` + `hanging_pawn` resolves `spokenKey === 'blunder:hanging_pawn'` with text mentioning pawn; `blunder` + `hanging_piece` (`piece: 'queen'`) resolves `spokenKey === 'blunder:hanging_piece:queen'` with text mentioning queen; `miss` + `missed_mate` resolves `spokenKey === 'miss:missed_mate'`; `brilliant` + `sacrifice` resolves `spokenKey === 'brilliant:sacrifice'`.
4. **Cross-position cache reuse:** Calling `buildCoachFeedback()` on two different games/squares that both blunder a hanging pawn (`e4` vs `d5`) produces **different** move-specific written `headline`/`explanation` (mentioning `e4` vs `d5` and their respective `bestMoveSan`) while returning the **exact same** `spokenKey` and `spokenText`.
5. **Concise written headlines:** Headlines generated across all classifications + motifs are ≤ 46 characters and non-empty.
6. **Written slot filling:** `buildCoachFeedback()` fills `{san}`, `{targetSq}`, `{bestMoveSan}`, `{refPreview}`, `{clockNote}`, and `{evalAfterStr}` accurately with zero leftover `{...}` placeholders.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/coach-templates.test.ts` (cwd `packages/chess-core`)
Expected: FAIL with module `../coach-templates.js` not found.

- [ ] **Step 3: Implement `packages/chess-core/src/coach-templates.ts`**

Implement:
- `fillTemplate(template: string, slots: Record<string, string | undefined>): string` (replaces `{slot}` tokens cleanly and collapses double spaces).
- `pickDeterministicVariant<T>(variants: readonly T[], ply: number, uci: string): T`.
- `renderWrittenCoachFeedback(input)`:
  - Selects `primaryMotif` appropriate to classification (`refutation` first for `blunder`/`mistake`/`inaccuracy`, `best` first for `miss`, `played` first for `brilliant`/`great`/`best`/`excellent`/`good`).
  - Produces crisp, motif-specific `headline` (e.g., `"{san} hangs the {targetSq} pawn"`, `"{san} leaves the {piece} hanging"`, `"{san} loses material in the trade"`, `"{san} misses a winning capture"`, `"{san} walks into a {attackerPiece} fork"`, `"{san} misses mate in {mateIn}"`, `"{san} allows mate in {mateIn}"`, `"{san} is a brilliant sacrifice!"`), falling back cleanly to classification headlines when no motif applies.
  - Produces rich multi-part `explanation` combining the motif's concrete explanation + refutation preview, best-move suggestion (with `primaryBest.summary` when distinct), `clockNote`, and `Evaluation is now {eval}.`.
- `SPOKEN_COACH_CATALOG`: ~120–150 detailed, natural 1–2 sentence coaching lines covering:
  - Piece-specific keys for `hanging_piece` (`knight`, `bishop`, `rook`, `queen`), `bad_trade` (`knight`, `bishop`, `rook`, `queen`, `pawn`), `missed_capture` (`pawn`, `knight`, `bishop`, `rook`, `queen`), `trapped_piece` (`knight`, `bishop`, `rook`, `queen`), `fork` (`knight`, `pawn`, `bishop`, `rook`, `queen`), `pin_absolute`, `pin_relative`, `skewer`, `discovered_attack`.
  - Motif keys across severity buckets (`blunder:*`, `mistake:*`, `inaccuracy:*`, `miss:*`, `brilliant:*`, `great:*`, `best:*`, `excellent:*`, `good:*`, `error:*`, `positive:*`) for `hanging_pawn`, `allows_mate`, `missed_mate`, `checkmate`, `back_rank`, `double_check`, `discovered_check`, `overloaded_defender`, `deflection`, `attack_f2_f7`, `king_safety`, `promotion`, `passed_pawn`, `simplification`, `open_file`, `castling`, `development`, `center_control`, `sacrifice`.
  - Special keys (`book:theory`, `book:dubious`, `best:checkmate`, `best:equal_top`, `miss:punish_blunder`) and `*:generic` fallbacks for all 10 classifications.
- `resolveSpokenCoachLine(input)` implementing the exact 5-step waterfall from Spec §5.2.

- [ ] **Step 4: Wire `packages/chess-core/src/coach.ts`, `review.ts`, and `index.ts`**

- In `coach.ts`: pass `classification` into `detectMoveMotifs(...)`, delegate written rendering + spoken resolution to `renderWrittenCoachFeedback` and `resolveSpokenCoachLine`, and return `spokenKey` and `spokenText` in `CoachFeedback`.
- In `index.ts`: add `export * from './coach-templates.js';`.
- Verify `review.ts` call site (`buildCoachFeedback` signature stays unchanged).

- [ ] **Step 5: Run tests and build `chess-core`**

Run: `npm run build:core; npm run test --workspace=@project-brilliant/chess-core`
Expected: Build exits 0 and all tests in `chess-core` PASS.

- [ ] **Step 6: Commit Task 2**

```bash
git add packages/chess-core/src/coach-templates.ts packages/chess-core/src/coach.ts packages/chess-core/src/index.ts packages/chess-core/src/__tests__/coach-templates.test.ts
git commit -m "feat(chess-core): add dynamic coach templates and predetermined spoken line catalog"
```

---

### Task 3: Persistent IndexedDB TTS Audio Cache & Web Test Harness (`apps/web`)

**Files:**
- Create: `apps/web/vitest.config.ts`
- Modify: `apps/web/package.json`
- Modify: `apps/web/tsconfig.json`
- Modify: `package.json`
- Create: `apps/web/src/lib/tts-cache.ts`
- Test: `apps/web/src/lib/__tests__/tts-cache.test.ts`

**Interfaces:**
- Consumes: `TtsTierId` from `@project-brilliant/chess-core`.
- Produces in `apps/web/src/lib/tts-cache.ts`:
  - `type PersistentTtsTier = 'kokoro' | 'piper' | 'byok'`
  - `interface CachedTtsClip { key: string; tier: PersistentTtsTier; voiceId: string; mimeType: string; data: ArrayBuffer; byteLength: number; createdAt: number; lastUsedAt: number }`
  - `interface TtsCacheStats { clips: number; bytes: number; byTier: Record<PersistentTtsTier, { clips: number; bytes: number }> }`
  - `TTS_CACHE_MAX_BYTES = 60 * 1024 * 1024`, `TTS_CACHE_MAX_CLIPS = 450`
  - `normalizeTtsCacheText(text: string): string`
  - `buildTtsCacheKey(tier: PersistentTtsTier, voiceId: string, text: string): string`
  - `createTtsAudioCache(options?: { backend?: TtsCacheBackend; maxBytes?: number; maxClips?: number })` (factory used by tests and default singleton)
  - Singleton helpers: `getCachedTtsClip`, `putCachedTtsClip`, `getTtsCacheStats`, `clearTtsCacheForTier`, `clearAllTtsCache`.

- [ ] **Step 1: Set up zero-dependency Vitest harness in `apps/web`**

- Create `apps/web/vitest.config.ts` resolving `@` → `./src`.
- Add `"test": "vitest run"` to `apps/web/package.json`.
- Update `apps/web/tsconfig.json` `exclude` to `["node_modules", "out", "**/*.test.ts", "**/*.test.tsx", "vitest.config.ts"]`.
- Update root `package.json` `"test"` script to `"npm run test --workspace=@project-brilliant/chess-core && npm run test --workspace=@project-brilliant/web"`.

- [ ] **Step 2: Write the failing tests in `apps/web/src/lib/__tests__/tts-cache.test.ts`**

Using an in-memory `TtsCacheBackend` (and a throwing backend for resilience), test:
1. `put` + `get` roundtrip returns exact `ArrayBuffer` bytes and `mimeType`, normalizing extra whitespace in `text`.
2. Separate `(tier, voiceId)` keys do not collide for the same text.
3. Accessing a clip via `get` updates its `lastUsedAt` so LRU eviction keeps recently used clips and evicts the oldest unused clip when `maxClips` is exceeded.
4. Byte budget eviction: inserting clips exceeding `maxBytes` evicts oldest entries until total bytes ≤ `maxBytes` (and skips caching a single clip larger than `maxBytes`).
5. `clearTier('kokoro')` removes only Kokoro clips while preserving Piper and BYOK clips; `clearAll()` removes everything.
6. `getStats()` accurately reports total `clips`, `bytes`, and `byTier` breakdown.
7. **Resilience (Review Focus #3):** When backend throws (`QuotaExceededError` or `IndexedDB unavailable`), `get` returns `null`, `put` resolves without throwing, `getStats` returns zeroes, and `clearTier`/`clearAll` resolve without throwing.

- [ ] **Step 3: Run test to verify it fails**

Run: `npm run test --workspace=@project-brilliant/web`
Expected: FAIL with module `../tts-cache` not found.

- [ ] **Step 4: Implement `apps/web/src/lib/tts-cache.ts`**

Implement:
- `TtsCacheBackend` interface (`get`, `put`, `delete`, `getAllMeta`, `clearByTier`, `clearAll`) with a default `IndexedDbTtsCacheBackend` opening `project-brilliant-tts-cache` (v1, store `clips`, `keyPath: 'key'`, index `by_lastUsedAt` on `lastUsedAt`, handling `onversionchange` cleanly).
- `createTtsAudioCache` implementing LRU eviction by `maxBytes` (default 60 MB) and `maxClips` (default 450), fire-and-forget `lastUsedAt` touch on `get` (throttled when touched within last 60s to minimize IDB writes), and full `try/catch` resilience on every public method.
- Export default singleton functions `getCachedTtsClip`, `putCachedTtsClip`, `getTtsCacheStats`, `clearTtsCacheForTier`, `clearAllTtsCache`.

- [ ] **Step 5: Run web tests to verify they pass**

Run: `npm run test --workspace=@project-brilliant/web`
Expected: PASS.

- [ ] **Step 6: Commit Task 3**

```bash
git add package.json apps/web/package.json apps/web/tsconfig.json apps/web/vitest.config.ts apps/web/src/lib/tts-cache.ts apps/web/src/lib/__tests__/tts-cache.test.ts
git commit -m "feat(web): add persistent IndexedDB TTS audio cache and web vitest harness"
```

---

### Task 4: Cache-First TTS Engine Integration (`apps/web`)

**Files:**
- Modify: `apps/web/src/lib/tts-engine.ts`
- Test: `apps/web/src/lib/__tests__/tts-engine.test.ts`

**Interfaces:**
- Consumes: `getCachedTtsClip`, `putCachedTtsClip`, `clearTtsCacheForTier`, `PersistentTtsTier` from `./tts-cache`.
- Produces:
  - Updated `ChunkedWorkerTtsAdapter` (exported for test subclassing or tested via `KokoroLocalTtsAdapter`/`PiperLocalTtsAdapter` with injectable cache/worker hooks) in `apps/web/src/lib/tts-engine.ts`.
  - Updated `ByokCloudTtsAdapter` persisting & reading clips from `tts-cache`.
  - `ChunkedWorkerTtsAdapter` checks RAM → IndexedDB before invoking worker synthesis or `ensureReady()`.

- [ ] **Step 1: Write the failing tests in `apps/web/src/lib/__tests__/tts-engine.test.ts`**

Write tests using a minimal test subclass of `ChunkedWorkerTtsAdapter` (or injected cache + stubbed playback/worker) asserting:
1. **Cache-first bypasses cold WASM boot:** When `tts-cache` already contains the clip for `(tier, voice, chunk)`, `speak()` plays audio and fires `onStart` + `onEnd` while `ensureReady()` and worker synthesis are called **0 times**.
2. **First play synthesizes & persists; second play after RAM clear hits persistent cache:** First `speak()` invokes `ensureReady()` + worker once and persists bytes to cache; after clearing RAM cache (`clearChunkCache()`), second `speak()` plays immediately with **0** additional worker calls.
3. **ArrayBuffer detachment guard (Review Focus #2):** Simulate a Web Audio `decodeAudioData` stub that detaches/transfers its input `ArrayBuffer` (via `structuredClone(..., { transfer: [buf] })`), then assert the buffer persisted in `tts-cache` still has its full `byteLength > 0` and valid bytes.
4. **Prefetch skips already-persisted clips:** When a clip is already in `tts-cache`, calling `prefetch()` promotes it to RAM without enqueuing a worker synthesis job.
5. **Private-mode / failing cache resilience (Review Focus #3):** When the persistent cache throws on `get` and `put`, `speak()` still synthesizes and plays cleanly.
6. **BYOK Cloud TTS persistent cache:** Second `speak()` after creating a fresh `ByokCloudTtsAdapter` instance (empty RAM) serves audio from persistent cache with **0** `fetch` calls.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/tts-engine.test.ts` (cwd `apps/web`)
Expected: FAIL (`ChunkedWorkerTtsAdapter` not exported / still calls `ensureReady()` before cache lookup).

- [ ] **Step 3: Update `apps/web/src/lib/tts-engine.ts`**

- Export `ChunkedWorkerTtsAdapter` and `ByokCloudTtsAdapter` (and allow optional `audioCache` injection defaulting to the singleton from `./tts-cache` so tests remain deterministic with zero global pollution).
- In `ChunkedWorkerTtsAdapter`:
  - Remove the upfront `await this.stopSignal.race(this.ensureReady())` call from `speak()` (keep `await this.ensureReady()` inside `pump()` right before `rawRequest`, so it only executes on a true cache miss).
  - In `getChunk(text, voice, priority)`:
    1. Check RAM `this.cacheGet(cacheKey)` → return immediately.
    2. Check existing in-flight `this.chunkJobs.get(cacheKey)` → bump priority if needed and return.
    3. Create a deduped `SynthJob` / lookup promise that first checks `this.audioCache.get(this.tier, voice, text)`:
       - On persistent hit: promote `{ wav: hit.data }` into RAM LRU, kick off `void this.ensureDecoded(entry)`, and resolve immediately (never pushing onto the worker queue).
       - On persistent miss: enqueue onto `this.queue` and `void this.pump()`.
  - In `pump()` after `rawRequest<ArrayBuffer>`: copy `const persistCopy = buffer.slice(0)` BEFORE calling `ensureDecoded(entry)` and fire-and-forget `void this.audioCache.put(this.tier, job.voice, job.text, persistCopy, 'audio/wav')`.
  - In `prefetch()`: check RAM cache + `chunkJobs`; rely on `getChunk(chunk, voice, 1)` which checks persistent cache before touching the worker queue.
- In `KokoroLocalTtsAdapter.clearCachedModel()` and `PiperLocalTtsAdapter.clearCachedModel()`: call `await clearTtsCacheForTier(this.tier)`.
- In `ByokCloudTtsAdapter`:
  - Scope persistent voice key as `${cfg.endpoint}|${cfg.model}|${cfg.voice}`.
  - In `speak()` and `prefetch()`: check RAM LRU → check `this.audioCache.get('byok', scopeKey, clean)` → convert hit to `new Blob([hit.data], { type: hit.mimeType })`, promote to RAM LRU, and skip `fetch()`.
  - In `startFetch()`: after receiving `blob`, persist `blob.arrayBuffer().then(buf => this.audioCache.put('byok', scopeKey, text, buf, blob.type || 'audio/mpeg'))` asynchronously.

- [ ] **Step 4: Run web tests to verify they pass**

Run: `npm run test --workspace=@project-brilliant/web`
Expected: PASS.

- [ ] **Step 5: Commit Task 4**

```bash
git add apps/web/src/lib/tts-engine.ts apps/web/src/lib/__tests__/tts-engine.test.ts
git commit -m "feat(web): make Kokoro, Piper, and BYOK TTS cache-first with persistent IndexedDB storage"
```

---

### Task 5: App UI, Mobile Headlines, Listen/Explain Alignment & Settings Voice Cache Controls (`apps/web`)

**Files:**
- Modify: `apps/web/src/components/BrilliantApp.tsx:2108-2130`
- Modify: `apps/web/src/components/MobileReviewPlayer.tsx:515-528`
- Modify: `apps/web/src/components/SettingsPanel.tsx`
- Modify: `apps/web/src/lib/storage.ts:760-794`

**Interfaces:**
- Consumes: `getTtsCacheStats`, `clearAllTtsCache` from `@/lib/tts-cache`; `CoachFeedback.spokenText` and `CoachFeedback.headline` from `@project-brilliant/chess-core`.
- Produces:
  - Unified `spokenText` playback across Listen/Explain, Auto-Read, and Prefetch.
  - Dynamic motif-specific headlines in `MobileReviewPlayer`.
  - Voice cache stats + clear button in Settings → Voice.
  - Full cleanup in `clearAllLocalData()`.

- [ ] **Step 1: Update `apps/web/src/components/BrilliantApp.tsx`**

In `handleExplain()` (around line 2127), replace:
`speakText(`${currentAnalyzed.coach.headline}. ${currentAnalyzed.coach.explanation}`);`
with:
```ts
const spoken =
  currentAnalyzed.coach.spokenText?.trim() ||
  `${currentAnalyzed.coach.headline}. ${currentAnalyzed.coach.explanation}`;
speakText(spoken);
```
(Fallback preserves compatibility with any legacy saved review missing `spokenText` — Review Focus #5.)

- [ ] **Step 2: Update `apps/web/src/components/MobileReviewPlayer.tsx`**

At line 521, replace:
`{formatClassificationHeadline(currentMove.san, currentAnalyzed.classification)}`
with:
`{currentAnalyzed.coach.headline || formatClassificationHeadline(currentMove.san, currentAnalyzed.classification)}`

- [ ] **Step 3: Update `apps/web/src/lib/storage.ts`**

Import `clearAllTtsCache` from `./tts-cache` and await `clearAllTtsCache()` inside `clearAllLocalData()`.

- [ ] **Step 4: Add Cached Voice Lines panel to Settings → Voice in `apps/web/src/components/SettingsPanel.tsx`**

- Import `clearAllTtsCache`, `getTtsCacheStats`, `type TtsCacheStats` from `@/lib/tts-cache`.
- Load `ttsCacheStats` when the Settings modal opens / switches to `'voice'` tab, and refresh after `handleRemoveKokoro`, `handleRemovePiper`, or clicking **Clear cache**.
- Render a compact subcard row inside the Voice tab (below the tier cards / move announcements toggle) showing:
  - Label: **"Cached voice lines"**
  - Subtitle: when `clips > 0`, `"{clips} cached {clips === 1 ? 'line' : 'lines'} · {formatBytes(bytes)} — replays instantly offline."`; when `0`, `"Voice lines save automatically after first play for Kokoro, Piper, and Cloud TTS."`
  - Action button (when `clips > 0`): **"Clear cache"** calling `clearAllTtsCache()`, resetting stats, and showing brief feedback.
- Update the **Test voice** sample text in Settings → Voice (line 848) if helpful or keep it cleanly cached as well.

- [ ] **Step 5: Run full workspace build and test suite**

Run: `npm run build; npm test`
Expected:
- `@project-brilliant/chess-core` builds cleanly.
- `@project-brilliant/api` builds cleanly.
- `@project-brilliant/web` (`next build`) builds cleanly with zero TypeScript or Next.js errors.
- All Vitest suites in both `@project-brilliant/chess-core` and `@project-brilliant/web` PASS.

- [ ] **Step 6: Commit Task 5**

```bash
git add apps/web/src/components/BrilliantApp.tsx apps/web/src/components/MobileReviewPlayer.tsx apps/web/src/components/SettingsPanel.tsx apps/web/src/lib/storage.ts
git commit -m "feat(web): align Listen/Explain with cached spoken lines, mobile headlines, and voice cache UI"
```

---

## Self-Review Checklist (Completed)

1. **Spec coverage:** Every requirement in §5.1–§5.5 and §6 maps directly to Tasks 1–5 (12 motif detectors, written template filler, predetermined spoken catalog, IndexedDB cache with 60 MB / 450-clip LRU, cache-first WASM boot bypass, BYOK persistence, Listen/Explain alignment, mobile headlines, Settings Voice cache UI, `clearAllLocalData` cleanup, zero-dep Vitest harness).
2. **Type consistency:** `TacticalMotifKind`, `CoachFeedback.spokenKey`, `PersistentTtsTier`, `getCachedTtsClip`/`putCachedTtsClip`/`getTtsCacheStats`/`clearTtsCacheForTier`/`clearAllTtsCache`, and `resolveSpokenCoachLine`/`renderWrittenCoachFeedback` match across every task's Interfaces block.
3. **Review Focus coverage:** All 5 failure modes are explicitly pinned by tests/guards in Tasks 1–5.
4. **Proportion:** Concise task steps with exact interfaces, file paths, and assertions — no redundant transcripts.
