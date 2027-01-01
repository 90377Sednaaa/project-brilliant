'use client';

import React from 'react';
import {
  CLASSIFICATION_META,
  type GameReviewSummary,
  type ImportedGame,
  type MoveClassification,
} from '@project-brilliant/chess-core';
import { Check, ChevronDown, ChevronUp, CircleHelp, Plus, Share2 } from 'lucide-react';
import { ClassificationBadge } from './ClassificationBadge';
import { EvalGraph } from './EvalGraph';
import {
  classifyPhaseGrade,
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
  /** Optional callback fired after a navigation action (key moment jump, retry, new game) to close a full-screen overlay. */
  onAfterNavigate?: () => void;
  hideTitle?: boolean;
  innerRef?: React.Ref<HTMLDivElement>;
}

const ROWS: MoveClassification[] = [
  'brilliant',
  'great',
  'tricky',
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
  { key: 'opening', label: 'Open' },
  { key: 'middlegame', label: 'Mid' },
  { key: 'endgame', label: 'End' },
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
  onAfterNavigate,
  hideTitle = false,
  innerRef,
}: MobileReviewSummaryProps) {
  const [showAccuracyInfo, setShowAccuracyInfo] = React.useState(false);
  const [showAllKeyMoments, setShowAllKeyMoments] = React.useState(false);
  React.useEffect(() => {
    setShowAllKeyMoments(false);
  }, [game, review]);
  const accuracyInfoId = React.useId();
  const rows = expanded ? ROWS : ROWS.slice(0, 5);
  const phases = computePhaseAccuracy(game, review);
  const keyMoments = getKeyMoments(review);
  const KEY_MOMENTS_INITIAL_LIMIT = 6;
  const visibleKeyMoments = showAllKeyMoments
    ? keyMoments
    : keyMoments.slice(0, KEY_MOMENTS_INITIAL_LIMIT);
  const hasPhaseData =
    PHASES.some((p) => phases.white[p.key] !== null || phases.black[p.key] !== null);

  return (
    <div ref={innerRef} className="space-y-2.5 overflow-x-hidden border-b border-white/8 bg-[#262421] px-3 pt-2.5 pb-0">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {!hideTitle && (
            <h2 className="text-[15px] font-extrabold tracking-[-0.015em] text-ink">Game Review</h2>
          )}
          <p className={`truncate text-ink-dim ${hideTitle ? 'text-[11px] leading-tight' : 'text-[11px]'}`}>
            {hideTitle
              ? `${review.engineLabel || 'Stockfish 19'} · D${review.targetDepth} · ${game.moves.length}m`
              : `${review.engineLabel || 'Stockfish 19'} · Depth ${review.targetDepth} · ${game.moves.length} moves`}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-[5px] bg-[#1c3533] font-mono text-[11px] font-bold text-[#7ee7df] ${
            hideTitle ? 'px-1.5 py-0.5 leading-tight' : 'px-2 py-1'
          }`}
        >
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
        <div className="pb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-dim">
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
      <div>
        <div className="flex items-center justify-center gap-1">
          <p className="text-center text-[11px] leading-snug text-ink-dim">
            Measures how closely your moves matched Stockfish&apos;s best.
          </p>
          <button
            type="button"
            onClick={() => setShowAccuracyInfo((open) => !open)}
            aria-expanded={showAccuracyInfo}
            aria-controls={accuracyInfoId}
            aria-label="How accuracy is calculated"
            className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-ink-dim transition-colors before:absolute before:-inset-3 before:content-[''] hover:text-ink active:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7fbf45]"
          >
            <CircleHelp size={13} aria-hidden="true" />
          </button>
        </div>
        {showAccuracyInfo && (
          <p
            id={accuracyInfoId}
            role="note"
            className="mt-1.5 rounded-[8px] border border-white/8 bg-[#201f1c] px-3 py-2 text-[11px] leading-relaxed text-ink-muted"
          >
            Accuracy is scored from expected points (0–100%). Moves in sharper,
            higher-volatility positions carry more weight, while standard opening
            book moves are dampened so memorizing theory does not skew your score.
          </p>
        )}
      </div>

      {review.gameNarrative && (
        <div className="rounded-[9px] border border-white/6 bg-[#201f1c] px-3 py-2 text-[11.5px] leading-relaxed text-ink-muted">
          {review.gameNarrative}
        </div>
      )}

      {/* Opening / Middlegame / Endgame split */}
      {hasPhaseData && (
        <div className="overflow-hidden rounded-[9px] bg-[#201f1c]">
          <div className="grid grid-cols-[minmax(60px,1.25fr)_repeat(3,minmax(0,1fr))] items-center gap-x-1 border-b border-white/6 px-2.5 py-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">Phase</span>
            {PHASES.map((p) => (
              <span
                key={p.key}
                className="text-center text-[11px] font-bold uppercase tracking-[0.05em] text-ink-dim"
              >
                {p.label}
              </span>
            ))}
          </div>
          {(['white', 'black'] as const).map((color, colorIdx) => (
            <div
              key={color}
              className={`grid grid-cols-[minmax(60px,1.25fr)_repeat(3,minmax(0,1fr))] items-center gap-x-1 px-2.5 py-1.5 ${
                colorIdx > 0 ? 'border-t border-white/6' : ''
              }`}
            >
              <span className="min-w-0 truncate text-[11px] font-bold text-ink">
                {color === 'white' ? game.white.name : game.black.name}
              </span>
              {PHASES.map((p) => {
                const detail = phases.details[color][p.key];
                const val = detail.accuracy;
                const grade = detail.grade ?? classifyPhaseGrade(val, detail);
                const gradeLabel = grade ? CLASSIFICATION_META[grade].label : 'Not reached';
                const tooltip =
                  val === null
                    ? `${p.label}: not reached`
                    : `${p.label}: ${val.toFixed(1)}% · ${gradeLabel} (${detail.moveCount} ${detail.bookOnly ? 'book ' : ''}${detail.moveCount === 1 ? 'move' : 'moves'})`;
                return (
                  <span
                    key={p.key}
                    title={tooltip}
                    aria-label={tooltip}
                    className="flex min-w-0 items-center justify-center gap-1 whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-ink"
                  >
                    {grade ? (
                      <ClassificationBadge classification={grade} sizePx={14} />
                    ) : (
                      <span aria-hidden="true" className="h-[14px] w-[14px] shrink-0" />
                    )}
                    <span>{val === null ? '—' : `${val.toFixed(1)}%`}</span>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Key moments with one-tap retry */}
      {keyMoments.length > 0 && (
        <div className="overflow-hidden rounded-[9px] bg-[#201f1c]">
          <div className="flex items-center justify-between border-b border-white/6 px-3 py-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-dim">
              Key moments
            </span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-ink-dim">
              {keyMoments.length}
            </span>
          </div>
          <div className="divide-y divide-white/6">
            {visibleKeyMoments.map((m) => {
              const meta = CLASSIFICATION_META[m.classification];
              const active = m.ply === currentPly;
              const retryable = isRetryableClassification(m.classification) && Boolean(onStartRetryAtPly);
              return (
                <div
                  key={m.ply}
                  className={`flex items-center gap-2 px-3 py-1 ${active ? 'bg-white/[0.05]' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPly(m.ply);
                      onAfterNavigate?.();
                    }}
                    className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 py-2 text-left"
                    aria-label={`Jump to move ${m.moveNumber}${m.color === 'black' ? '...' : '.'} ${m.san}, ${meta.label}`}
                  >
                    <ClassificationBadge classification={m.classification} size="xs" />
                    <span className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-ink">
                      {m.moveNumber}
                      {m.color === 'black' ? '…' : '.'} {m.san}
                    </span>
                    <span className="min-w-0 truncate text-[11.5px] font-semibold text-ink-muted">
                      {m.coach.headline}
                    </span>
                  </button>
                  {retryable && (
                    <button
                      type="button"
                      onClick={() => {
                        onStartRetryAtPly?.(m.ply);
                        onAfterNavigate?.();
                      }}
                      className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-[7px] bg-[#e6f3d8] px-3 text-[11.5px] font-extrabold leading-none text-[#365314] hover:bg-[#d7eac2] active:bg-[#d7eac2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7fbf45]"
                    >
                      Retry
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {keyMoments.length > KEY_MOMENTS_INITIAL_LIMIT && (
            <button
              type="button"
              onClick={() => setShowAllKeyMoments((v) => !v)}
              aria-expanded={showAllKeyMoments}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 border-t border-white/8 py-2.5 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-[#2c2a27] hover:text-ink active:bg-[#2c2a27] active:text-ink"
            >
              {showAllKeyMoments ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>
                {showAllKeyMoments
                  ? 'Show fewer key moments'
                  : `Show all ${keyMoments.length} key moments`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Classification table */}
      <div className="overflow-hidden rounded-[9px] bg-[#201f1c]">
        {rows.map((key, idx) => (
          <div
            key={key}
            className={`grid grid-cols-[1fr_42px_34px_42px] items-center px-3 py-[4px] ${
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
              <ClassificationBadge classification={key} size="xs" />
            </span>
            <span className="text-center font-mono text-[13px] font-bold text-ink tabular-nums">
              {review.blackCounts[key]}
            </span>
          </div>
        ))}

        {expanded && (review.whiteEstimatedRating || review.blackEstimatedRating) && (
          <div className="border-t border-white/8 px-3 py-3">
            <div className="mb-2 text-center text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
              Estimated game rating
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <div className="mb-1 truncate text-center text-[11px] font-bold text-ink-muted">
                  {game.white.name} (est.)
                </div>
                <div className="flex h-9 items-center justify-center rounded-[7px] bg-[#f0eee9] font-mono text-[14px] font-extrabold text-[#1f1e1c] tabular-nums">
                  {review.whiteEstimatedRating ?? '—'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="mb-1 truncate text-center text-[11px] font-bold text-ink-muted">
                  {game.black.name} (est.)
                </div>
                <div className="flex h-9 items-center justify-center rounded-[7px] bg-[#34312d] font-mono text-[14px] font-extrabold text-ink tabular-nums">
                  {review.blackEstimatedRating ?? '—'}
                </div>
              </div>
            </div>
            <p className="mt-2 text-center text-[11px] leading-snug text-ink-dim">
              Rough estimate from accuracy and the players&apos; known ratings — not an official rating.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 border-t border-white/8 py-3 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-[#2c2a27] hover:text-ink active:bg-[#2c2a27] active:text-ink"
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          <span>{expanded ? 'Show less' : `Show all ${ROWS.length} classifications & ratings`}</span>
        </button>
      </div>

      <div className="sticky bottom-0 z-10 -mx-3 grid grid-cols-2 gap-2 border-t border-white/8 bg-[#262421] px-3 pb-[max(0.875rem,calc(env(safe-area-inset-bottom)+0.375rem))] pt-2.5">
        <button
          type="button"
          onClick={onShare}
          className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-2 rounded-[9px] text-[12.5px] font-bold"
        >
          {shareCopied ? <Check size={15} className="text-[#a3dd63]" /> : <Share2 size={15} />}
          <span>{shareCopied ? 'PGN Copied' : 'Share PGN'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onNewGame();
            onAfterNavigate?.();
          }}
          className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-2 rounded-[9px] text-[12.5px] font-bold"
        >
          <Plus size={15} />
          <span>New Game</span>
        </button>
      </div>
    </div>
  );
}
