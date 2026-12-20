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

/**
 * Mobile-first Game Review summary modeled on the Chess.com app:
 * advantage graph, player accuracy tiles, classification table and game ratings.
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
  hideTitle = false,
  innerRef,
}: MobileReviewSummaryProps) {
  const rows = expanded ? ROWS : ROWS.slice(0, 5);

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
          <div className="grid grid-cols-[1fr_1fr] gap-2 border-t border-white/8 px-3 py-3">
            <div>
              <div className="mb-1 text-center text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                White rating
              </div>
              <div className="flex h-9 items-center justify-center rounded-[7px] bg-[#f0eee9] font-mono text-[14px] font-extrabold text-[#1f1e1c] tabular-nums">
                {review.whiteEstimatedRating ?? '—'}
              </div>
            </div>
            <div>
              <div className="mb-1 text-center text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                Black rating
              </div>
              <div className="flex h-9 items-center justify-center rounded-[7px] bg-[#34312d] font-mono text-[14px] font-extrabold text-ink tabular-nums">
                {review.blackEstimatedRating ?? '—'}
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="flex w-full items-center justify-center gap-1.5 border-t border-white/8 py-1.5 text-[11px] font-bold text-ink-muted transition-colors hover:bg-[#2c2a27] hover:text-ink"
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          <span>{expanded ? 'Show less' : `Show all ${ROWS.length} classifications`}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onShare}
          className="pb-btn-secondary inline-flex h-9 items-center justify-center gap-2 rounded-[8px] text-[12.5px] font-bold"
        >
          {shareCopied ? <Check size={15} className="text-[#a3dd63]" /> : <Share2 size={15} />}
          <span>{shareCopied ? 'PGN Copied' : 'Share PGN'}</span>
        </button>
        <button
          type="button"
          onClick={onNewGame}
          className="pb-btn-secondary inline-flex h-9 items-center justify-center gap-2 rounded-[8px] text-[12.5px] font-bold"
        >
          <Plus size={15} />
          <span>New Game</span>
        </button>
      </div>
    </div>
  );
}
