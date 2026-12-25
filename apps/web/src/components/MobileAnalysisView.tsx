'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  type AnalyzedMove,
  type EngineLine,
  type EngineScore,
  type GameReviewSummary,
  type ImportedGame,
  type ParsedMove,
} from '@project-brilliant/chess-core';
import { Compass, GitBranch, List, Loader2, Pencil, RotateCcw } from 'lucide-react';
import { renderFigurineSan } from './ChessFigurine';
import { ClassificationBadge } from './ClassificationBadge';
import { HorizontalEvalBar } from './EvalBar';
import { MobileBottomSheet } from './MobileBottomSheet';
import { MobileFullPage } from './MobileFullPage';
import {
  FlipBoardIcon,
  GameReviewCtaIcon,
  HistoryIcon,
  ImportIcon,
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
  isLiveEvalLoading?: boolean;
  liveLine?: EngineLine;
  inVariation?: boolean;
  variationMovesSan?: string[];
  onExitVariation?: () => void;
  board: React.ReactNode;
  summary: React.ReactNode;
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
  'pb-press flex h-12 min-w-0 flex-col items-center justify-center gap-[3px] rounded-[10px] px-1 text-[10.5px] font-semibold leading-none tracking-[0.01em] text-[#989795] transition-colors hover:bg-white/5 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35';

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
  isLiveEvalLoading = false,
  liveLine,
  inVariation = false,
  variationMovesSan,
  onExitVariation,
  board,
  summary,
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
  const chromeOffset = pvMoves.length > 0 ? 318 : 292;

  const renderMoveCell = (move?: ParsedMove) => {
    if (!move) return <div className="flex-1" />;
    const active = move.ply === currentPly;
    const analyzed = analyzedByPly.get(move.ply);
    const showBadge =
      analyzed &&
      analyzed.classification !== 'good' &&
      analyzed.classification !== 'excellent';

    return (
      <button
        ref={active ? activeRef : undefined}
        type="button"
        onClick={() => onSelectPly(move.ply)}
        aria-current={active ? 'true' : undefined}
        aria-label={`Move ${move.moveNumber} ${move.color}: ${move.san}`}
        className={`flex flex-1 items-center gap-1.5 rounded-[5px] px-2 py-[4px] text-left transition-colors ${
          active
            ? 'bg-[#4a4742] text-white ring-1 ring-white/25'
            : 'text-[#dedad1] hover:bg-white/[0.05]'
        }`}
      >
        {showBadge && analyzed ? (
          <ClassificationBadge classification={analyzed.classification} size="sm" />
        ) : (
          <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0" />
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
          onClick={onOpenImport}
          aria-label="Import or edit game"
          title="Import game"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink"
        >
          <Pencil size={14} />
        </button>
      </div>

      {/* 2. Embedded Full-Width Horizontal Stockfish Eval Bar (26px incl. padding, ZERO cyan) */}
      <div className="shrink-0 px-2 pb-1">
        <HorizontalEvalBar
          score={currentScore}
          isAnalyzing={reviewing || isLiveEvalLoading}
          hasEval={hasEval}
          variant="embedded"
        />
      </div>

      {/* 3. Optional Compact Engine PV Row (26px when available) */}
      {pvMoves.length > 0 && (
        <div className="flex h-[26px] shrink-0 items-center gap-2 overflow-hidden px-2.5 pb-1">
          <span
            className={`shrink-0 rounded-[4px] px-1.5 py-[2px] font-mono text-[10.5px] font-extrabold leading-none tabular-nums ${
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
      <div className="flex h-7 shrink-0 items-center justify-center border-y border-white/[0.06] bg-[#262421] px-3">
        {inVariation ? (
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <GitBranch size={12} className="shrink-0 text-[#27c6bb]" />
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
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#364429] px-2 py-0.5 text-[10.5px] font-extrabold text-[#d9f0ba] hover:bg-[#445634]"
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
        className="pb-move-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1"
      >
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-ink-muted">
            No moves loaded yet. Tap the pencil icon to import a game.
          </div>
        ) : (
          <div className="space-y-[1px]">
            {rows.map((row, idx) => (
              <div
                key={row.moveNumber}
                className={`grid grid-cols-[28px_1fr_1fr] items-center gap-1 rounded-[4px] px-1.5 py-[2px] ${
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
      <div className="grid h-[calc(62px+env(safe-area-inset-bottom))] shrink-0 grid-cols-5 items-end gap-0.5 border-t border-white/10 bg-[#1f1e1c] px-1.5 pb-[calc(4px+env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setOptionsOpen(true)}
          aria-label="Open analysis options"
          className={DOCK_BTN_BASE}
        >
          <List size={20} strokeWidth={2.2} />
          <span>Options</span>
        </button>

        <button
          type="button"
          onClick={() => setSummaryOpen(true)}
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
            onClick={onPrimaryCta}
            disabled={game.moves.length === 0}
            aria-label={review ? 'Open Game Review' : 'Start Game Review'}
            title={review ? 'Open Game Review' : 'Start Game Review'}
            className="pb-press -mt-2.5 flex h-[50px] w-full max-w-[66px] items-center justify-center rounded-[12px] border-0 bg-[#81b64c] text-white shadow-[0_4px_0_#537133] transition-[transform,background-color] hover:bg-[#90c45c] active:translate-y-[2px] disabled:opacity-40"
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
          onClick={onPrev}
          disabled={!canGoPrev}
          aria-label="Previous move"
          className={DOCK_BTN_BASE}
        >
          <PrevIcon size={20} />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={!canGoNext}
          aria-label="Next move"
          className={DOCK_BTN_BASE}
        >
          <NextIcon size={20} />
          <span>Forward</span>
        </button>
      </div>

      {/* Options Bottom Sheet */}
      <MobileBottomSheet
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        title="Analysis Options"
        maxHeightClass="max-h-[68dvh]"
      >
        <div className="space-y-1.5 p-3">
          {[
            { label: 'Flip Board', icon: <FlipBoardIcon size={19} />, action: onFlipBoard },
            { label: 'Import Game', icon: <ImportIcon size={19} />, action: onOpenImport },
            { label: 'Game History', icon: <HistoryIcon size={20} />, action: onOpenHistory },
            { label: 'Play Bots', icon: <PlayIcon size={22} />, action: onOpenPlay },
            { label: 'Board Themes', icon: <ThemesIcon size={19} />, action: onOpenThemes },
            { label: 'Settings', icon: <SettingsIcon size={19} />, action: onOpenSettings },
          ].map((item, idx) => (
            <button
              key={item.label}
              type="button"
              style={{ animationDelay: `${idx * 25}ms` }}
              onClick={() => {
                setOptionsOpen(false);
                item.action();
              }}
              className="pb-sheet-item pb-m3-state flex w-full items-center gap-3 rounded-[14px] bg-[#302e2b] px-4 py-3 text-left text-[13.5px] font-bold text-ink hover:bg-[#3a3733]"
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
      >
        {summary}
      </MobileFullPage>
    </div>
  );
}
