'use client';

import React from 'react';
import {
  CLASSIFICATION_META,
  type GameReviewSummary,
  type ImportedGame,
  type MoveClassification,
} from '@project-brilliant/chess-core';
import { Check, ChevronDown, ChevronUp, Plus, Share2 } from 'lucide-react';
import { ClassificationBadge } from './ClassificationBadge';
import { EvalGraph } from './EvalGraph';
import {
  computePhaseAccuracy,
  getKeyMoments,
  isRetryableClassification,
  type PhaseKey,
} from '@/lib/review-insights';

interface MobileReviewSummaryProps {
  review: GameReviewSummary;
  game: ImportedGame;
  currentPly: number;
  onSelectPly: (ply: number) => void;
  onShare: () => void;
  shareCopied: boolean;
  onNewGame: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  onStartRetryAtPly?: (ply: number) => void;
  hideTitle?: boolean;
  innerRef?: React.Ref<HTMLDivElement>;
}

const ROWS: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

const PHASES: Array<{ key: PhaseKey; label: string }> = [
  { key: 'opening', label: 'Opening' },
  { key: 'middlegame', label: 'Middlegame' },
  { key: 'endgame', label: 'Endgame' },
];

/**
 * Game Review summary: advantage graph, per-player accuracy, phase split,
 * key moments with one-tap retry, full classification table and estimated ratings.
 */
export function MobileReviewSummary({
  review,
  game,
  currentPly,
  onSelectPly,
  onShare,
  shareCopied,
  onNewGame,
  expanded,
  onToggleExpanded,
  onStartRetryAtPly,
  hideTitle = false,
  innerRef,
}: MobileReviewSummaryProps) {
  const rows = expanded ? ROWS : ROWS.slice(0, 5);
  const phases = computePhaseAccuracy(game, review);
  const keyMoments = getKeyMoments(review);
  const hasPhaseData =
    PHASES.some((p) => phases.white[p.key] !== null || phases.black[p.key] !== null);

  return (
    <div ref={innerRef} className="space-y-2 border-b border-white/8 bg-[#262421] px-3 py-2">
      <div className="flex items-center justify-between">
        <div>
          {!hideTitle && (
            <h2 className="text-[15px] font-extrabold tracking-[-0.015em] text-ink">Game Review</h2>
          )}
          <p className="text-[11px] text-ink-dim">
            Stockfish 19 · Depth {review.targetDepth} · {game.moves.length} moves
          </p>
        </div>
        <span className="rounded-[5px] bg-[#1c3533] px-2 py-1 font-mono text-[10.5px] font-bold text-[#7ee7df]">
          {game.result !== '*' ? game.result : 'Reviewed'}
        </span>
      </div>

      <EvalGraph review={review} currentPly={currentPly} onSelectPly={onSelectPly} />

      {/* Accuracy tiles */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <div className="min-w-0">
          <div className="truncate text-center text-[11.5px] font-bold text-ink-muted">
            {game.white.name}
          </div>
          <div className="mt-1 flex h-[40px] items-center justify-center rounded-[8px] bg-[#f0eee9] text-[20px] font-extrabold tracking-[-0.03em] text-[#1f1e1c] tabular-nums">
            {review.whiteAccuracy.toFixed(1)}
          </div>
        </div>
        <div className="pb-3 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-dim">
          Accuracy
        </div>
        <div className="min-w-0">
          <div className="truncate text-center text-[11.5px] font-bold text-ink-muted">
            {game.black.name}
          </div>
          <div className="mt-1 flex h-[40px] items-center justify-center rounded-[8px] bg-[#34312d] text-[20px] font-extrabold tracking-[-0.03em] text-ink tabular-nums">
            {review.blackAccuracy.toFixed(1)}
          </div>
        </div>
      </div>
      <p className="text-center text-[10px] leading-snug text-ink-dim">
        Expected-points accuracy (book moves excluded, consistency-weighted).
      </p>

      {/* Opening / Middlegame / Endgame split */}
      {hasPhaseData && (
        <div className="overflow-hidden rounded-[9px] bg-[#201f1c]">
          <div className="grid grid-cols-[54px_repeat(3,1fr)] items-center border-b border-white/6 px-2.5 py-1.5">
            <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-ink-dim">Phase</span>
            {PHASES.map((p) => (
              <span
                key={p.key}
                className="text-center text-[10px] font-bold uppercase tracking-[0.05em] text-ink-dim"
              >
                {p.label}
              </span>
            ))}
          </div>
          {(['white', 'black'] as const).map((color) => (
            <div
              key={color}
              className="grid grid-cols-[54px_repeat(3,1fr)] items-center border-t border-white/6 px-2.5 py-1.5 first:border-t-0"
            >
              <span className="truncate text-[11px] font-bold text-ink">
                {color === 'white' ? game.white.name : game.black.name}
              </span>
              {PHASES.map((p) => (
                <span
                  key={p.key}
                  className="text-center font-mono text-[12px] font-bold tabular-nums text-ink"
                >
                  {phases[color][p.key] === null ? '—' : `${phases[color][p.key]!.toFixed(1)}%`}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Key moments with one-tap retry */}
      {keyMoments.length > 0 && (
        <div className="overflow-hidden rounded-[9px] bg-[#201f1c]">
          <div className="flex items-center justify-between border-b border-white/6 px-2.5 py-1.5">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-ink-dim">
              Key moments
            </span>
            <span className="font-mono text-[10.5px] font-semibold tabular-nums text-ink-dim">
              {keyMoments.length}
            </span>
          </div>
          <div className="divide-y divide-white/6">
            {keyMoments.map((m) => {
              const meta = CLASSIFICATION_META[m.classification];
              const active = m.ply === currentPly;
              const retryable = isRetryableClassification(m.classification) && Boolean(onStartRetryAtPly);
              return (
                <div
                  key={m.ply}
                  className={`flex items-center gap-2 px-2.5 py-1.5 ${active ? 'bg-white/[0.05]' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPly(m.ply)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    aria-label={`Jump to move ${m.moveNumber}${m.color === 'black' ? '...' : '.'} ${m.san}, ${meta.label}`}
                  >
                    <ClassificationBadge classification={m.classification} size="sm" />
                    <span className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-ink">
                      {m.moveNumber}
                      {m.color === 'black' ? '…' : '.'} {m.san}
                    </span>
                    <span className="truncate text-[11.5px] font-semibold text-ink-muted">
                      {m.coach.headline}
                    </span>
                  </button>
                  {retryable && (
                    <button
                      type="button"
                      onClick={() => onStartRetryAtPly?.(m.ply)}
                      className="shrink-0 rounded-[6px] bg-[#e6f3d8] px-2 py-1 text-[10.5px] font-extrabold leading-none text-[#365314] hover:bg-[#d7eac2]"
                    >
                      Retry
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Classification table */}
      <div className="overflow-hidden rounded-[9px] bg-[#201f1c]">
        {rows.map((key, idx) => (
          <div
            key={key}
            className={`grid grid-cols-[1fr_42px_34px_42px] items-center px-2.5 py-[4px] ${
              idx > 0 ? 'border-t border-white/6' : ''
            }`}
          >
            <span className="text-[12.5px] font-bold text-ink">
              {CLASSIFICATION_META[key].label}
            </span>
            <span className="text-center font-mono text-[13px] font-bold text-ink tabular-nums">
              {review.whiteCounts[key]}
            </span>
            <span className="flex justify-center">
              <ClassificationBadge classification={key} size="sm" />
            </span>
            <span className="text-center font-mono text-[13px] font-bold text-ink tabular-nums">
              {review.blackCounts[key]}
            </span>
          </div>
        ))}

        {expanded && (review.whiteEstimatedRating || review.blackEstimatedRating) && (
          <div className="border-t border-white/8 px-3 py-3">
            <div className="mb-2 text-center text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
              Estimated game rating
            </div>
            <div className="grid grid-cols-[1fr_1fr] gap-2">
              <div>
                <div className="mb-1 text-center text-[10.5px] font-bold text-ink-muted">
                  {game.white.name} (est.)
                </div>
                <div className="flex h-9 items-center justify-center rounded-[7px] bg-[#f0eee9] font-mono text-[14px] font-extrabold text-[#1f1e1c] tabular-nums">
                  {review.whiteEstimatedRating ?? '—'}
                </div>
              </div>
              <div>
                <div className="mb-1 text-center text-[10.5px] font-bold text-ink-muted">
                  {game.black.name} (est.)
                </div>
                <div className="flex h-9 items-center justify-center rounded-[7px] bg-[#34312d] font-mono text-[14px] font-extrabold text-ink tabular-nums">
                  {review.blackEstimatedRating ?? '—'}
                </div>
              </div>
            </div>
            <p className="mt-2 text-center text-[10px] leading-snug text-ink-dim">
              Rough estimate from accuracy and the players&apos; known ratings — not an official rating.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="flex w-full items-center justify-center gap-1.5 border-t border-white/8 py-2 text-[11px] font-bold text-ink-muted transition-colors hover:bg-[#2c2a27] hover:text-ink"
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          <span>{expanded ? 'Show less' : `Show all ${ROWS.length} classifications & ratings`}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onShare}
          className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-2 rounded-[8px] text-[12.5px] font-bold"
        >
          {shareCopied ? <Check size={15} className="text-[#a3dd63]" /> : <Share2 size={15} />}
          <span>{shareCopied ? 'PGN Copied' : 'Share PGN'}</span>
        </button>
        <button
          type="button"
          onClick={onNewGame}
          className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-2 rounded-[8px] text-[12.5px] font-bold"
        >
          <Plus size={15} />
          <span>New Game</span>
        </button>
      </div>
    </div>
  );
}
