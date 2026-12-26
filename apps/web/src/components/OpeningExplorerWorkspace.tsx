'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyMoveToFen,
  formatScore,
  getLegalDests,
  getStartingFen,
  matchOpening,
  parsePgnGame,
  type Color,
  type EngineScore,
  type ExplorerDatabase,
  type ImportedGame,
  type PromotionPiece,
} from '@project-brilliant/chess-core';
import { ExternalLink, Loader2, RotateCcw, WifiOff } from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import { fetchOpeningExplorer, type OpeningExplorerResult } from '@/lib/opening-explorer';
import {
  StockfishWasmEngine,
  acquireStockfishWorker,
  releaseStockfishWorker,
} from '@/lib/stockfish-engine';
import type { UserPreferences } from '@/lib/storage';
import { ChessBoardStage, moveSpeedToDurationMs } from './ChessBoardStage';
import { DesktopBoardShell } from './DesktopBoardShell';
import { EvalBar, HorizontalEvalBar } from './EvalBar';
import { MobileFullPage } from './MobileFullPage';
import { FlipBoardIcon, GameReviewIcon, NextIcon, OpeningsIcon, PrevIcon, SettingsIcon } from './NavIcons';
import { PromotionPicker } from './PromotionPicker';

interface OpeningExplorerWorkspaceProps {
  prefs: UserPreferences;
  onAnalyzeGame: (game: ImportedGame) => void;
  onOpenSettings: () => void;
}

interface ExploredPly {
  san: string;
  uci: string;
  from: string;
  to: string;
  fenAfter: string;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: boolean;
  isPromotion: boolean;
}

const NEUTRAL_SCORE: EngineScore = { type: 'cp', value: 20 };

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

const DB_OPTIONS: Array<{ id: ExplorerDatabase; label: string }> = [
  { id: 'masters', label: 'Masters' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'eco', label: 'Offline ECO' },
];

export function OpeningExplorerWorkspace({
  prefs,
  onAnalyzeGame,
  onOpenSettings,
}: OpeningExplorerWorkspaceProps) {
  const startFen = useMemo(() => getStartingFen(), []);
  const [plies, setPlies] = useState<ExploredPly[]>([]);
  const [currentPly, setCurrentPly] = useState(0);
  const [orientation, setOrientation] = useState<Color>('white');
  const [database, setDatabase] = useState<ExplorerDatabase>('masters');
  const [data, setData] = useState<OpeningExplorerResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [evalScore, setEvalScore] = useState<EngineScore | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const [pendingPromo, setPendingPromo] = useState<{ orig: string; dest: string; color: Color } | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);
  const [gamesSheetOpen, setGamesSheetOpen] = useState(false);

  const engineRef = useRef<StockfishWasmEngine | null>(null);
  const evalAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      evalAbortRef.current?.abort();
      releaseStockfishWorker(engineRef.current);
      engineRef.current = null;
    };
  }, []);

  const currentFen = currentPly === 0 ? startFen : plies[currentPly - 1]!.fenAfter;
  const activeTurn: Color = currentFen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
  const sanMoves = useMemo(() => plies.slice(0, currentPly).map((p) => p.san), [plies, currentPly]);
  const dests = useMemo(() => getLegalDests(currentFen), [currentFen]);
  const lastMove = useMemo<[string, string] | undefined>(() => {
    if (currentPly === 0) return undefined;
    const m = plies[currentPly - 1]!;
    return [m.from, m.to];
  }, [plies, currentPly]);

  const offlineOpening = useMemo(() => matchOpening(sanMoves), [sanMoves]);
  const openingLabel = data?.opening
    ? `${data.opening.eco} · ${data.opening.name}`
    : offlineOpening
      ? `${offlineOpening.eco} · ${offlineOpening.name}`
      : 'Starting Position';

  // Fetch opening explorer statistics whenever position or DB changes
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    void fetchOpeningExplorer(currentFen, sanMoves, database, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [currentFen, sanMoves, database]);

  // Debounced live Stockfish depth-14 eval
  useEffect(() => {
    const ctrl = new AbortController();
    evalAbortRef.current?.abort();
    evalAbortRef.current = ctrl;
    setEvalLoading(true);
    let lastEvalProgressAt = 0;

    const timer = window.setTimeout(() => {
      if (ctrl.signal.aborted) return;
      void (async () => {
        try {
          if (!engineRef.current) engineRef.current = acquireStockfishWorker();
          const res = await engineRef.current.analyze({
            fen: currentFen,
            depth: 14,
            multiPv: 1,
            signal: ctrl.signal,
            onProgress: (line) => {
              if (ctrl.signal.aborted || line.multipv !== 1) return;
              if (line.depth < 3 && line.score.type !== 'mate') return;
              const now = performance.now();
              if (now - lastEvalProgressAt < 120 && line.score.type !== 'mate') return;
              lastEvalProgressAt = now;
              setEvalScore(line.score);
            },
          });
          if (!ctrl.signal.aborted && res.lines[0]) {
            setEvalScore(res.lines[0].score);
          }
          if (!ctrl.signal.aborted) setEvalLoading(false);
        } catch {
          if (!ctrl.signal.aborted) setEvalLoading(false);
        }
      })();
    }, 140);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [currentFen]);

  const playMove = useCallback(
    (orig: string, dest: string, promotion?: PromotionPiece) => {
      if (!promotion) {
        const promoProbe = applyMoveToFen(currentFen, orig, dest, 'q');
        if (promoProbe && !applyMoveToFen(currentFen, orig, dest)) {
          setPendingPromo({ orig, dest, color: activeTurn });
          return;
        }
      }
      const res = applyMoveToFen(currentFen, orig, dest, promotion);
      if (!res) {
        setBoardSyncNonce((n) => n + 1);
        return;
      }
      const nextPly: ExploredPly = {
        san: res.san,
        uci: res.uci,
        from: orig,
        to: dest,
        fenAfter: res.fen,
        isCapture: res.isCapture,
        isCheck: res.isCheck,
        isCheckmate: res.isCheckmate,
        isCastle: res.san.startsWith('O-O'),
        isPromotion: Boolean(promotion) || res.san.includes('='),
      };
      setPlies((prev) => [...prev.slice(0, currentPly), nextPly]);
      setCurrentPly((c) => c + 1);
      audioEngine.playMove({
        isCapture: nextPly.isCapture,
        isCheck: nextPly.isCheck,
        isCheckmate: nextPly.isCheckmate,
        isCastle: nextPly.isCastle,
        isPromotion: nextPly.isPromotion,
      });
    },
    [currentFen, activeTurn, currentPly]
  );

  const handleReset = () => {
    setPlies([]);
    setCurrentPly(0);
  };

  const handleOpenInReview = () => {
    if (sanMoves.length === 0) return;
    const parts: string[] = [];
    sanMoves.forEach((san, i) => {
      if (i % 2 === 0) parts.push(`${Math.floor(i / 2) + 1}. ${san}`);
      else parts.push(san);
    });
    const pgn = `[Event "Opening Explorer"]\n[White "White"]\n[Black "Black"]\n[Result "*"]\n\n${parts.join(' ')} *`;
    onAnalyzeGame(parsePgnGame(pgn, { source: 'pgn' }));
  };

  const boardNode = (
    <div className="relative aspect-square w-full">
      <ChessBoardStage
        fen={currentFen}
        orientation={orientation}
        boardThemeId={prefs.boardThemeId}
        useCustomBoardColors={prefs.useCustomBoardColors}
        customLightHex={prefs.customLightHex}
        customDarkHex={prefs.customDarkHex}
        pieceSetId={prefs.pieceSetId}
        lastMove={lastMove}
        arrowHue={prefs.arrowHue}
        arrowOpacity={prefs.arrowOpacity}
        highlightOpacity={prefs.highlightOpacity}
        interactive
        movableColor={activeTurn}
        dests={dests}
        onMove={(orig, dest) => playMove(orig, dest)}
        animationDurationMs={moveSpeedToDurationMs(prefs.moveAnimationSpeed)}
        syncKey={boardSyncNonce}
      />
      {pendingPromo && (
        <PromotionPicker
          color={pendingPromo.color}
          pieceSetId={prefs.pieceSetId}
          square={pendingPromo.dest}
          orientation={orientation}
          onPick={(piece) => {
            const p = pendingPromo;
            setPendingPromo(null);
            playMove(p.orig, p.dest, piece);
          }}
          onCancel={() => {
            setPendingPromo(null);
            setBoardSyncNonce((n) => n + 1);
          }}
        />
      )}
    </div>
  );

  const movesTable = (
    <div className="space-y-1">
      {loading && (!data || data.moves.length === 0) ? (
        <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-ink-muted">
          <Loader2 size={15} className="animate-spin" />
          <span>Loading opening theory…</span>
        </div>
      ) : !data || data.moves.length === 0 ? (
        <p className="px-3 py-6 text-center text-[12.5px] text-ink-muted">
          No further book moves found for this position.
        </p>
      ) : (
        data.moves.map((m) => {
          const isEco = data.source === 'eco';
          const total = Math.max(1, m.total);
          const wPct = isEco ? 0 : Math.round((m.white / total) * 100);
          const dPct = isEco ? 0 : Math.round((m.draws / total) * 100);
          const bPct = isEco ? 0 : Math.max(0, 100 - wPct - dPct);

          return (
            <button
              key={m.uci || m.san}
              type="button"
              onClick={() => {
                if (m.uci.length >= 4) {
                  playMove(m.uci.slice(0, 2), m.uci.slice(2, 4), m.uci[4] as PromotionPiece | undefined);
                }
              }}
              className="pb-m3-state flex w-full items-center gap-2.5 rounded-[9px] bg-[#2f2d29] px-3 py-2 text-left hover:bg-[#3a3732]"
            >
              <span className="w-12 shrink-0 font-mono text-[13.5px] font-extrabold text-ink">
                {m.san}
              </span>
              {isEco ? (
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-semibold text-ink-muted">
                    {m.opening ? `${m.opening.eco} · ${m.opening.name}` : 'Book line'}
                  </div>
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="flex h-3.5 w-full overflow-hidden rounded-[4px] border border-white/10 bg-[#1a1917] text-[9px] font-extrabold leading-none">
                    {wPct > 0 && (
                      <div
                        className="flex items-center justify-center bg-[#f0eee9] text-[#1f1e1c]"
                        style={{ width: `${wPct}%` }}
                      >
                        {wPct >= 22 ? `${wPct}%` : ''}
                      </div>
                    )}
                    {dPct > 0 && (
                      <div
                        className="flex items-center justify-center bg-[#6f6a62] text-white"
                        style={{ width: `${dPct}%` }}
                      >
                        {dPct >= 22 ? `${dPct}%` : ''}
                      </div>
                    )}
                    {bPct > 0 && (
                      <div
                        className="flex items-center justify-center bg-[#282623] text-[#f0eee9]"
                        style={{ width: `${bPct}%` }}
                      >
                        {bPct >= 22 ? `${bPct}%` : ''}
                      </div>
                    )}
                  </div>
                </div>
              )}
              <span className="w-12 shrink-0 text-right font-mono text-[11px] font-bold tabular-nums text-ink-dim">
                {isEco ? `${m.variationsCount ?? m.total}` : formatCount(m.total)}
              </span>
            </button>
          );
        })
      )}
    </div>
  );

  const topGamesList =
    data && data.topGames.length > 0 ? (
      <div className="space-y-1.5">
        {data.topGames.map((g) => (
          <a
            key={g.id}
            href={`https://lichess.org/${g.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-2 rounded-[9px] border border-white/8 bg-[#1f1e1c] px-3 py-2 text-[12px] transition-colors hover:bg-[#2f2d29]"
          >
            <div className="min-w-0">
              <div className="truncate font-bold text-ink">
                {g.white.name} vs {g.black.name}
              </div>
              <div className="font-mono text-[10.5px] text-ink-dim tabular-nums">
                {g.year ?? ''} ·{' '}
                {g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'}
              </div>
            </div>
            <ExternalLink size={14} className="shrink-0 text-ink-dim" />
          </a>
        ))}
      </div>
    ) : (
      <p className="py-4 text-center text-[12px] text-ink-muted">
        No reference games available for this view.
      </p>
    );

  return (
    <>
      {/* ── Desktop / Tablet (≥768px) ── */}
      <DesktopBoardShell
        className="hidden md:flex"
        topBar={
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[13.5px] font-bold text-ink-muted">{openingLabel}</span>
            <span className="shrink-0 font-mono text-[12px] font-bold tabular-nums text-ink-dim">
              {evalScore ? formatScore(evalScore) : '—'}
            </span>
          </div>
        }
        evalBar={
          <EvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            orientation={orientation}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
          />
        }
        mobileTabletEvalBar={
          <HorizontalEvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
          />
        }
        board={boardNode}
        bottomBar={
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[13px] font-semibold text-ink-muted">
              {activeTurn === 'white' ? 'White' : 'Black'} to move
              {currentPly > 0 ? ` · Move ${Math.ceil(currentPly / 2)}` : ' · Starting position'}
            </span>
            <span className="shrink-0 rounded-[5px] bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-ink-dim">
              {DB_OPTIONS.find((d) => d.id === database)?.label ?? 'Explorer'}
            </span>
          </div>
        }
        sidebar={
          <>
        <header className="flex h-[56px] shrink-0 items-center justify-between border-b border-white/8 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <OpeningsIcon size={29} />
            <h1 className="truncate text-[16px] font-extrabold tracking-[-0.015em] text-ink">
              Opening Explorer
            </h1>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="flex h-8 w-8 items-center justify-center rounded-[7px] text-ink-muted hover:bg-white/[0.07] hover:text-ink"
          >
            <SettingsIcon size={18} />
          </button>
        </header>

        <div className="shrink-0 space-y-2.5 border-b border-white/8 px-4 py-3">
          <div className="grid grid-cols-3 gap-1 rounded-[10px] bg-[#1b1a18] p-1">
            {DB_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDatabase(opt.id)}
                aria-pressed={database === opt.id}
                className={`pb-m3-state rounded-[7px] py-1.5 text-[12px] font-extrabold ${
                  database === opt.id ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="truncate rounded-[8px] bg-[#1f1e1c] px-3 py-2 text-[12.5px] font-bold text-ink">
            {openingLabel}
          </div>

          {data?.fallbackNotice && (
            <div className="flex items-center gap-1.5 rounded-[7px] border border-[#e58f2a]/35 bg-[#382b18] px-2.5 py-1.5 text-[11px] font-semibold text-[#f3ca8c]">
              <WifiOff size={13} className="shrink-0" />
              <span className="truncate">{data.fallbackNotice}</span>
            </div>
          )}

          {sanMoves.length > 0 && (
            <div className="max-h-[48px] overflow-y-auto font-mono text-[11.5px] text-ink-muted">
              {sanMoves.map((san, idx) => (
                <button
                  key={`${san}-${idx}`}
                  type="button"
                  onClick={() => setCurrentPly(idx + 1)}
                  className={`mr-1 rounded px-1 py-0.5 hover:bg-white/[0.08] ${
                    idx + 1 === currentPly ? 'bg-[#3f4d33] font-bold text-white' : ''
                  }`}
                >
                  {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                  {san}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pb-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          <section>
            <div className="mb-2 flex items-center justify-between text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-dim">
              <span>Candidate Moves</span>
              <span>{data?.source === 'eco' ? 'Lines' : 'Games'}</span>
            </div>
            {movesTable}
          </section>

          {data?.source !== 'eco' && (
            <section>
              <div className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-dim">
                Top Reference Games
              </div>
              {topGamesList}
            </section>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] p-3.5">
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset line"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <RotateCcw size={18} />
            </button>
            <button
              type="button"
              disabled={currentPly <= 0}
              onClick={() => setCurrentPly((c) => Math.max(0, c - 1))}
              aria-label="Previous move"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <PrevIcon size={20} />
            </button>
            <button
              type="button"
              disabled={currentPly >= plies.length}
              onClick={() => setCurrentPly((c) => Math.min(plies.length, c + 1))}
              aria-label="Next move"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <NextIcon size={20} />
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              aria-label="Flip board"
              className="pb-btn-secondary flex h-11 items-center justify-center rounded-[9px]"
            >
              <FlipBoardIcon size={18} />
            </button>
          </div>
          <button
            type="button"
            disabled={sanMoves.length === 0}
            onClick={handleOpenInReview}
            className="pb-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] text-[15px] font-extrabold disabled:opacity-45"
          >
            <GameReviewIcon size={18} />
            <span>Open in Game Review</span>
          </button>
        </div>
          </>
        }
      />

      {/* ── Mobile (<768px) Zero-Scroll Native Layout ── */}
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#262421] md:hidden">
        <div className="shrink-0 px-2 pt-1.5 pb-1">
          <HorizontalEvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
            variant="embedded"
          />
        </div>

        <div className="mx-auto w-full shrink-0" style={{ maxWidth: 'min(100vw, 44dvh)' }}>
          <div className="pb-play-stage aspect-square w-full">{boardNode}</div>
        </div>

        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-y border-white/8 bg-[#22211f] px-3">
          <span className="truncate text-[11.5px] font-bold text-ink">{openingLabel}</span>
          {data && data.topGames.length > 0 && (
            <button
              type="button"
              onClick={() => setGamesSheetOpen(true)}
              className="shrink-0 rounded-full bg-white/[0.08] px-2 py-0.5 text-[10.5px] font-bold text-ink"
            >
              Games
            </button>
          )}
        </div>

        <div className="shrink-0 grid grid-cols-3 gap-1 border-b border-white/8 bg-[#1f1e1c] p-1">
          {DB_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDatabase(opt.id)}
              className={`rounded-[7px] py-1 text-[11px] font-extrabold ${
                database === opt.id ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="pb-move-scroll min-h-0 flex-1 overflow-y-auto px-2 py-1.5">
          {data?.fallbackNotice && (
            <div className="mb-1.5 flex items-center gap-1.5 rounded-[7px] bg-[#382b18] px-2.5 py-1 text-[10.5px] font-semibold text-[#f3ca8c]">
              <WifiOff size={12} className="shrink-0" />
              <span className="truncate">{data.fallbackNotice}</span>
            </div>
          )}
          {movesTable}
        </div>

        <div className="grid h-[calc(58px+env(safe-area-inset-bottom))] shrink-0 grid-cols-5 items-center gap-1 border-t border-white/8 bg-[#1f1e1c] px-1.5 pb-[calc(4px+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset"
            className="pb-m3-state flex h-11 flex-col items-center justify-center rounded-[9px] text-ink-muted"
          >
            <RotateCcw size={17} />
          </button>
          <button
            type="button"
            disabled={currentPly <= 0}
            onClick={() => setCurrentPly((c) => Math.max(0, c - 1))}
            aria-label="Back"
            className="pb-m3-state flex h-11 flex-col items-center justify-center rounded-[9px] text-ink-muted disabled:opacity-30"
          >
            <PrevIcon size={19} />
          </button>
          <button
            type="button"
            disabled={sanMoves.length === 0}
            onClick={handleOpenInReview}
            aria-label="Open in Game Review"
            className="pb-btn-primary pb-cta-green flex h-11 items-center justify-center rounded-[10px] disabled:opacity-40"
          >
            <GameReviewIcon size={20} />
          </button>
          <button
            type="button"
            disabled={currentPly >= plies.length}
            onClick={() => setCurrentPly((c) => Math.min(plies.length, c + 1))}
            aria-label="Forward"
            className="pb-m3-state flex h-11 flex-col items-center justify-center rounded-[9px] text-ink-muted disabled:opacity-30"
          >
            <NextIcon size={19} />
          </button>
          <button
            type="button"
            onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            aria-label="Flip board"
            className="pb-m3-state flex h-11 flex-col items-center justify-center rounded-[9px] text-ink-muted"
          >
            <FlipBoardIcon size={17} />
          </button>
        </div>

        <MobileFullPage
          open={gamesSheetOpen}
          onClose={() => setGamesSheetOpen(false)}
          title="Top Reference Games"
          backLabel="Back to openings"
          bodyClassName="p-4"
        >
          {topGamesList}
        </MobileFullPage>
      </div>
    </>
  );
}
