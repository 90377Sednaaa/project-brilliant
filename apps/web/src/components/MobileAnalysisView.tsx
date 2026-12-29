'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  type AnalyzedMove,
  type Color,
  type EngineLine,
  type EngineScore,
  type GameReviewSummary,
  type ImportedGame,
  type MoveClassification,
  type ParsedMove,
} from '@project-brilliant/chess-core';
import { Check, Compass, Copy, GitBranch, List, Loader2, RotateCcw } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { renderFigurineSan } from './ChessFigurine';
import { ClassificationBadge } from './ClassificationBadge';
import { HorizontalEvalBar } from './EvalBar';
import { MobileBottomSheet } from './MobileBottomSheet';
import { MobileFullPage } from './MobileFullPage';
import {
  FirstIcon,
  FlipBoardIcon,
  GameReviewCtaIcon,
  HistoryIcon,
  ImportIcon,
  LastIcon,
  NextIcon,
  PlayIcon,
  PrevIcon,
  SettingsIcon,
  ThemesIcon,
} from './NavIcons';

export interface MobileAnalysisViewProps {
  game: ImportedGame;
  review: GameReviewSummary | null;
  reviewing: boolean;
  currentPly: number;
  currentAnalyzed?: AnalyzedMove;
  analyzedByPly: Map<number, AnalyzedMove>;
  currentScore: EngineScore;
  currentScoreLabel: string;
  hasEval: boolean;
  orientation?: Color;
  currentFen?: string;
  pgnText?: string;
  isLiveEvalLoading?: boolean;
  liveLine?: EngineLine;
  inVariation?: boolean;
  variationClassification?: MoveClassification;
  variationMovesSan?: string[];
  onExitVariation?: () => void;
  board: React.ReactNode;
  summary: React.ReactNode;
  /** Optional render prop so the summary can dismiss the full-screen overlay after jumping to a move or retrying. */
  renderSummary?: (close: () => void) => React.ReactNode;
  canGoPrev: boolean;
  canGoNext: boolean;
  onSelectPly: (ply: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onPrimaryCta: () => void;
  onFlipBoard: () => void;
  onOpenImport: () => void;
  onOpenHistory: () => void;
  onOpenThemes: () => void;
  onOpenPlay: () => void;
  onOpenSettings: () => void;
}

const DOCK_BTN_BASE =
  'pb-press flex h-12 min-w-0 flex-col items-center justify-center gap-[3px] rounded-[10px] px-1 text-[11px] font-semibold leading-none tracking-[0.01em] text-[#989795] transition-colors hover:bg-white/5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35';

/**
 * Chess.com-authentic Mobile Analysis View (zero page scroll inside 100dvh):
 * match title row, full-width embedded zero-cyan horizontal Stockfish eval bar,
 * optional best-line preview, full-width square chessboard, centered opening bar,
 * independently scrollable 2-column Move List, and 5-slot Analysis bottom dock.
 */
export function MobileAnalysisView({
  game,
  review,
  reviewing,
  currentPly,
  currentAnalyzed,
  analyzedByPly,
  currentScore,
  currentScoreLabel,
  hasEval,
  orientation = 'white',
  currentFen,
  pgnText,
  isLiveEvalLoading = false,
  liveLine,
  inVariation = false,
  variationClassification,
  variationMovesSan,
  onExitVariation,
  board,
  summary,
  renderSummary,
  canGoPrev,
  canGoNext,
  onSelectPly,
  onPrev,
  onNext,
  onPrimaryCta,
  onFlipBoard,
  onOpenImport,
  onOpenHistory,
  onOpenThemes,
  onOpenPlay,
  onOpenSettings,
}: MobileAnalysisViewProps) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [copiedKind, setCopiedKind] = useState<'fen' | 'pgn' | null>(null);
  const [boardPx, setBoardPx] = useState<number | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const boardSlotRef = useRef<HTMLDivElement | null>(null);

  // Match Chessground's whole-device-pixel 8-step snapping so the board fills its
  // slot edge-to-edge and stays centered instead of leaving a sliver on the right.
  useEffect(() => {
    const el = boardSlotRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const compute = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      const snapped = (Math.floor((w * dpr) / 8) * 8) / dpr;
      setBoardPx(Math.round((snapped + 0.01) * 1000) / 1000);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if ((!review || reviewing) && summaryOpen) setSummaryOpen(false);
  }, [review, reviewing, summaryOpen]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (currentPly === 0) {
      scroller.scrollTop = 0;
      return;
    }
    const active = activeRef.current;
    if (!active) return;
    const raf = requestAnimationFrame(() => {
      const scrollerRect = scroller.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      if (activeRect.top < scrollerRect.top + 4) {
        scroller.scrollTop -= scrollerRect.top + 4 - activeRect.top;
      } else if (activeRect.bottom > scrollerRect.bottom - 4) {
        scroller.scrollTop += activeRect.bottom - scrollerRect.bottom + 4;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [currentPly]);

  const rows: Array<{ moveNumber: number; white?: ParsedMove; black?: ParsedMove }> = [];
  for (let i = 0; i < game.moves.length; i++) {
    const m = game.moves[i];
    if (!m) continue;
    if (m.color === 'white') {
      rows.push({ moveNumber: m.moveNumber, white: m });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.moveNumber === m.moveNumber && !last.black) {
        last.black = m;
      } else {
        rows.push({ moveNumber: m.moveNumber, black: m });
      }
    }
  }

  const pvMoves = inVariation
    ? (liveLine?.pvSan && liveLine.pvSan.length > 0 ? liveLine.pvSan.slice(0, 6) : [])
    : currentAnalyzed?.bestLineSan && currentAnalyzed.bestLineSan.length > 0
      ? currentAnalyzed.bestLineSan.slice(0, 6)
      : currentAnalyzed?.bestMoveSan
        ? [currentAnalyzed.bestMoveSan]
        : liveLine?.pvSan && liveLine.pvSan.length > 0
          ? liveLine.pvSan.slice(0, 6)
          : [];

  const whiteAhead = hasEval
    ? currentScore.type === 'mate'
      ? currentScore.value > 0
      : currentScore.value >= 0
    : true;

  const openingTitle =
    review?.opening?.name ?? game.opening?.name ?? 'Starting Position';
  const matchTitle = `${game.white.name} – ${game.black.name}${
    game.result !== '*' ? ` ${game.result}` : ''
  }`;
  const showResult = Boolean(game.result && game.result !== '*' && rows.length > 0);
  const resolvedFen =
    currentFen ??
    (currentPly > 0 ? game.moves[currentPly - 1]?.fenAfter : undefined) ??
    game.initialFen;
  const resolvedPgn = pgnText ?? game.pgn;

  const copiedTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    },
    []
  );

  const copyText = (kind: 'fen' | 'pgn', value: string) => {
    if (!value || typeof document === 'undefined') return;
    const markCopied = () => {
      setCopiedKind(kind);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedKind(null), 1800);
    };
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        markCopied();
      } catch {
        // ignore clipboard errors
      }
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(markCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  const chromeOffset = pvMoves.length > 0 ? 300 : 278;

  const renderMoveCell = (move?: ParsedMove) => {
    if (!move) return <div className="flex-1" />;
    const active = move.ply === currentPly;
    const analyzed = analyzedByPly.get(move.ply);
    const classificationLabel = analyzed
      ? `, ${CLASSIFICATION_META[analyzed.classification].label}`
      : '';

    return (
      <button
        ref={active ? activeRef : undefined}
        type="button"
        onClick={() => onSelectPly(move.ply)}
        aria-current={active ? 'step' : undefined}
        aria-label={`Move ${move.moveNumber} ${move.color}: ${move.san}${classificationLabel}`}
        className={`relative flex min-h-[44px] flex-1 items-center gap-1.5 rounded-[5px] px-2 py-2.5 text-left transition-colors ${
          active
            ? 'bg-[#4a4742] text-white ring-1 ring-white/25'
            : 'text-[#dedad1] hover:bg-white/[0.05]'
        }`}
      >
        {active && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-[5px] left-0 w-[2.5px] rounded-r-full bg-[#81b64c]"
          />
        )}
        {analyzed ? (
          <ClassificationBadge classification={analyzed.classification} size="xs" />
        ) : (
          <span aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
        )}
        <span
          className={`truncate text-[13.5px] leading-tight tracking-[-0.01em] tabular-nums ${
            active ? 'font-extrabold' : 'font-semibold'
          }`}
        >
          {renderFigurineSan(move.san, move.color)}
        </span>
      </button>
    );
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#262421]">
      {/* 1. Compact Match Title Row (28px) */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 px-3">
        <span className="truncate text-[12px] font-semibold text-[#c9c4ba]">
          {matchTitle}
        </span>
        <button
          type="button"
          onClick={onFlipBoard}
          aria-label="Flip board"
          aria-pressed={orientation === 'black'}
          title="Flip board"
          className="group relative z-10 -my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:text-ink"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-[6px] transition-colors group-hover:bg-white/[0.06]">
            <FlipBoardIcon size={15} />
          </span>
        </button>
      </div>

      {/* 2. Embedded Full-Width Horizontal Stockfish Eval Bar (24px incl. padding, ZERO cyan) */}
      <div className="shrink-0 px-3 pb-0.5">
        <HorizontalEvalBar
          score={currentScore}
          orientation={orientation}
          isAnalyzing={reviewing || isLiveEvalLoading}
          hasEval={hasEval}
          variant="embedded"
        />
      </div>

      {/* 3. Optional Compact Engine PV Row (22px when available) */}
      {pvMoves.length > 0 && (
        <div className="flex h-[22px] shrink-0 items-center gap-2 overflow-hidden px-3 pb-0.5">
          <span
            className={`shrink-0 rounded-[4px] px-1.5 py-[2px] font-mono text-[11px] font-extrabold leading-none tabular-nums ${
              whiteAhead
                ? 'bg-[#f0eee9] text-[#1f1e1c]'
                : 'bg-[#403d39] text-[#f0eee9]'
            }`}
          >
            {currentScoreLabel}
          </span>
          <p className="min-w-0 flex-1 truncate font-mono text-[11.5px] font-semibold text-[#dedad1]">
            {pvMoves.join(' ')}
          </p>
        </div>
      )}

      {/* 4. Full-Width Square Chessboard */}
      <div
        ref={boardSlotRef}
        className="mx-auto w-full shrink-0"
        style={{
          maxWidth: `min(100vw, calc(100dvh - ${chromeOffset}px - env(safe-area-inset-top) - env(safe-area-inset-bottom)))`,
        }}
      >
        <div
          className="pb-play-stage mx-auto aspect-square"
          style={boardPx ? { width: `${boardPx}px`, height: `${boardPx}px` } : { width: '100%' }}
        >
          {board}
        </div>
      </div>

      {/* 5. Centered Opening Name Strip (or What-If branch bar when exploring) */}
      <div className="flex h-6 shrink-0 items-center justify-center border-y border-white/[0.06] bg-[#262421] px-3">
        {inVariation ? (
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {variationClassification ? (
                <ClassificationBadge classification={variationClassification} sizePx={15} />
              ) : (
                <GitBranch size={12} className="shrink-0 text-[#27c6bb]" />
              )}
              <span className="truncate font-mono text-[11px] font-bold text-[#d9f0ba]">
                {variationMovesSan && variationMovesSan.length > 0
                  ? variationMovesSan.join(' ')
                  : 'What-If variation'}
              </span>
            </div>
            {onExitVariation && (
              <button
                type="button"
                onClick={onExitVariation}
                className="relative inline-flex shrink-0 items-center gap-1 rounded-full bg-[#364429] px-2.5 py-1 text-[11px] font-extrabold text-[#d9f0ba] before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] hover:bg-[#445634]"
              >
                <RotateCcw size={10} />
                <span>Resume</span>
              </button>
            )}
          </div>
        ) : (
          <span className="truncate text-center text-[11.5px] font-semibold text-[#b8b3a8]">
            {openingTitle}
          </span>
        )}
      </div>

      {/* 6. Independently Scrollable 2-Column Move List (fills remaining 100dvh height) */}
      <div
        ref={scrollerRef}
        className="pb-move-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-0.5"
      >
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-ink-muted">
            No moves loaded yet. Open Options to import a game.
          </div>
        ) : (
          <div className="space-y-[1px]">
            {rows.map((row, idx) => (
              <div
                key={row.moveNumber}
                className={`pb-cv-move-row grid grid-cols-[28px_1fr_1fr] items-center gap-1 rounded-[4px] px-1.5 py-[2px] ${
                  idx % 2 === 0 ? 'bg-[#2b2926]' : 'bg-transparent'
                }`}
              >
                <span className="font-mono text-[11px] font-semibold tabular-nums text-ink-dim">
                  {row.moveNumber}.
                </span>
                {renderMoveCell(row.white)}
                {renderMoveCell(row.black)}
              </div>
            ))}
            {showResult && (
              <div className="py-1.5 text-center font-mono text-[11.5px] font-extrabold text-ink-muted">
                {game.result}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 7. Bottom 5-Slot Analysis Dock (62px + safe-area-inset-bottom) */}
      <div className="grid h-[calc(62px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] shrink-0 grid-cols-5 items-end gap-0.5 border-t border-white/10 bg-[#1f1e1c] px-1.5 pb-[calc(4px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] [contain:layout_style_paint]">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setOptionsOpen(true);
          }}
          aria-label="Open analysis options"
          className={DOCK_BTN_BASE}
        >
          <List size={20} strokeWidth={2.2} />
          <span>Options</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setSummaryOpen(true);
          }}
          disabled={!review || reviewing}
          aria-label="Open game summary"
          className={DOCK_BTN_BASE}
        >
          <Compass size={20} strokeWidth={2} />
          <span>Summary</span>
        </button>

        {/* Elevated Chess.com Green Center Star CTA */}
        <div className="flex items-end justify-center pb-0.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onPrimaryCta();
            }}
            disabled={game.moves.length === 0}
            aria-label={review ? 'Open Game Review' : 'Start Game Review'}
            title={review ? 'Open Game Review' : 'Start Game Review'}
            className="pb-press -mt-2.5 flex h-[50px] w-full max-w-[66px] items-center justify-center rounded-[12px] border-0 bg-[#4f7f24] text-white shadow-[0_4px_0_#345516] transition-[transform,background-color] hover:bg-[#5c922c] active:translate-y-[2px] disabled:opacity-40"
          >
            {reviewing ? (
              <Loader2 size={22} className="animate-spin" />
            ) : (
              <GameReviewCtaIcon size={28} />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onPrev();
          }}
          disabled={!canGoPrev}
          aria-label="Previous move"
          className={DOCK_BTN_BASE}
        >
          <PrevIcon size={20} />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onNext();
          }}
          disabled={!canGoNext}
          aria-label="Next move"
          className={DOCK_BTN_BASE}
        >
          <NextIcon size={20} />
          <span>Forward</span>
        </button>
      </div>

      {copiedKind && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-[calc(76px+var(--pb-safe-bottom,env(safe-area-inset-bottom)))] left-1/2 z-40 -translate-x-1/2 rounded-full border border-[#7fbf45]/45 bg-[#242c1d]/95 px-3.5 py-1.5 text-[12px] font-bold text-[#d9f0ba] shadow-lg"
        >
          {copiedKind === 'fen' ? 'FEN copied' : 'PGN copied'}
        </div>
      )}

      {/* Options Bottom Sheet */}
      <MobileBottomSheet
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        title="Analysis Options"
        maxHeightClass="max-h-[68dvh]"
      >
        <div className="space-y-1.5 p-3">
          {[
            {
              label: 'Jump to Start',
              icon: <FirstIcon size={19} />,
              action: () => onSelectPly(0),
              disabled: currentPly === 0 && !inVariation,
            },
            {
              label: 'Jump to End',
              icon: <LastIcon size={19} />,
              action: () => onSelectPly(game.moves.length),
              disabled: currentPly >= game.moves.length && !inVariation,
            },
            {
              label: copiedKind === 'fen' ? 'FEN Copied' : 'Copy FEN',
              icon: copiedKind === 'fen' ? <Check size={18} className="text-[#a3dd63]" /> : <Copy size={18} />,
              action: () => copyText('fen', resolvedFen),
              disabled: !resolvedFen,
            },
            {
              label: copiedKind === 'pgn' ? 'PGN Copied' : 'Copy PGN',
              icon: copiedKind === 'pgn' ? <Check size={18} className="text-[#a3dd63]" /> : <Copy size={18} />,
              action: () => copyText('pgn', resolvedPgn),
              disabled: !resolvedPgn,
            },
            { label: 'Import Game', icon: <ImportIcon size={19} />, action: onOpenImport, disabled: false },
            { label: 'Game History', icon: <HistoryIcon size={20} />, action: onOpenHistory, disabled: false },
            { label: 'Play Bots', icon: <PlayIcon size={22} />, action: onOpenPlay, disabled: false },
            { label: 'Board Themes', icon: <ThemesIcon size={19} />, action: onOpenThemes, disabled: false },
            { label: 'Settings', icon: <SettingsIcon size={19} />, action: onOpenSettings, disabled: false },
          ].map((item, idx) => (
            <button
              key={item.label}
              type="button"
              disabled={item.disabled}
              style={{ animationDelay: `${idx * 25}ms` }}
              onClick={() => {
                setOptionsOpen(false);
                item.action();
              }}
              className="pb-sheet-item pb-m3-state flex w-full items-center gap-3 rounded-[14px] bg-[#302e2b] px-4 py-3 text-left text-[13.5px] font-bold text-ink hover:bg-[#3a3733] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="flex h-6 w-6 items-center justify-center">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </MobileBottomSheet>

      {/* Full-page Game Review Summary */}
      <MobileFullPage
        open={summaryOpen && Boolean(review) && !reviewing}
        onClose={() => setSummaryOpen(false)}
        title="Game Review"
        backLabel="Back to analysis"
        bodyClassName="!pb-0"
      >
        {renderSummary ? renderSummary(() => setSummaryOpen(false)) : summary}
      </MobileFullPage>
    </div>
  );
}
