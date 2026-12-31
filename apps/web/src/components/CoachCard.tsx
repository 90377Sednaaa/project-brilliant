'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  createByokCoachProvider,
  formatRetryPieceHint,
  formatSanReadable,
  resolveByokCoachModel,
  validateCoachResponseSan,
  type AnalyzedMove,
  type Color,
  type EngineLine,
  type ImportedGame,
  type MoveClassification,
  type ParsedMove,
} from '@project-brilliant/chess-core';
import { GitBranch, Loader2, RotateCcw, Send, Sparkles, Square, Volume2 } from 'lucide-react';
import { formatClassificationHeadline, isRetryableClassification } from '@/lib/review-insights';
import { ClassificationBadge } from './ClassificationBadge';
import { CoachAvatar, type CoachGender } from './CoachAvatar';
import { RedoIcon } from './NavIcons';
import type { ByokCoachConfig } from '@/lib/storage';

interface CoachCardProps {
  game: ImportedGame;
  move?: ParsedMove;
  analyzed?: AnalyzedMove;
  coachGender: CoachGender;
  byokCoach?: ByokCoachConfig;
  aiCoachAutoExplain?: boolean;
  retryState: 'idle' | 'active' | 'success' | 'wrong';
  reviewing?: boolean;
  hasReview?: boolean;
  isSpeaking?: boolean;
  ttsNotice?: string | null;
  retryChecking?: boolean;
  retrySolvedSan?: string;
  retrySolvedIsBest?: boolean;
  inVariation?: boolean;
  variationMove?: {
    san: string;
    color: Color;
    moveNumber: number;
    classification?: MoveClassification;
    isDubiousBook?: boolean;
    bestMoveSan?: string;
    bestLineSan?: string[];
  };
  variationEvaluating?: boolean;
  variationMovesSan?: string[];
  variationLine?: EngineLine;
  variationScoreLabel?: string;
  onExitVariation?: () => void;
  onExplain?: () => void;
  onStartRetry: () => void;
  onCancelRetry: () => void;
}

const COACH_CACHE_MAX = 64;
const COACH_MAX_QUESTION_CHARS = 300;
const coachReplyCache = new Map<string, string>();

function coachCacheKey(
  config: ByokCoachConfig,
  gameId: string,
  move: Pick<ParsedMove, 'ply' | 'fenBefore'>,
  question: string
): string {
  const model = resolveByokCoachModel(
    config.provider,
    config.model,
    config.endpointUrl,
    config.presetId
  );
  const endpoint = config.provider === 'gemini' ? '' : config.endpointUrl?.trim() || '';
  const thinking = config.thinkingLevel ?? 'default';
  return [config.provider, model, endpoint, thinking, gameId, move.ply, move.fenBefore, question.trim()].join('|');
}

function getCachedCoachReply(key: string): string | undefined {
  const hit = coachReplyCache.get(key);
  if (hit === undefined) return undefined;
  // Refresh recency for LRU eviction.
  coachReplyCache.delete(key);
  coachReplyCache.set(key, hit);
  return hit;
}

function setCachedCoachReply(key: string, reply: string): void {
  if (coachReplyCache.has(key)) coachReplyCache.delete(key);
  coachReplyCache.set(key, reply);
  while (coachReplyCache.size > COACH_CACHE_MAX) {
    const oldest = coachReplyCache.keys().next().value;
    if (oldest === undefined) break;
    coachReplyCache.delete(oldest);
  }
}

interface CoachInFlight {
  promise: Promise<string>;
  controller: AbortController;
  waiters: number;
}

interface CoachRequestHandle {
  promise: Promise<string>;
  cancel: () => void;
}

const coachInFlight = new Map<string, CoachInFlight>();

/**
 * Deduplicates identical in-flight AI Coach requests and wires cancellation:
 * cancelling a handle aborts the shared network call only once no waiters remain.
 */
function acquireCoachRequest(key: string, start: (signal: AbortSignal) => Promise<string>): CoachRequestHandle {
  let entry = coachInFlight.get(key);
  if (!entry) {
    const controller = new AbortController();
    const created: CoachInFlight = {
      controller,
      waiters: 0,
      promise: Promise.resolve(''),
    };
    created.promise = start(controller.signal)
      .then((reply) => {
        setCachedCoachReply(key, reply);
        return reply;
      })
      .finally(() => {
        if (coachInFlight.get(key) === created) coachInFlight.delete(key);
      });
    entry = created;
    coachInFlight.set(key, created);
  }
  const active = entry;
  active.waiters += 1;
  let released = false;
  const release = (abort: boolean) => {
    if (released) return;
    released = true;
    active.waiters -= 1;
    if (active.waiters <= 0) {
      if (coachInFlight.get(key) === active) coachInFlight.delete(key);
      if (abort) active.controller.abort();
    }
  };
  const promise = active.promise.finally(() => release(false));
  return { promise, cancel: () => release(true) };
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * Grounding guard: flag AI replies that mention SAN/UCI moves not legal in the
 * position before/after the move or present in the verified engine PV.
 */
function groundCoachReply(reply: string, move: ParsedMove, analyzed: AnalyzedMove): string {
  try {
    const check = validateCoachResponseSan(
      reply,
      move.fenBefore,
      move.fenAfter,
      analyzed.bestLineSan ?? []
    );
    if (check.isClean) return reply;
    return `${reply}\n\nNote: some moves in this AI note could not be verified against the position — trust the engine lines above.`;
  } catch {
    return reply;
  }
}

/** Pick dark or white text for a classification chip so the label keeps AA contrast. */
function chipInk(hex: string): string {
  const m = hex.replace('#', '');
  if (m.length !== 6) return '#ffffff';
  const r = parseInt(m.slice(0, 2), 16) / 255;
  const g = parseInt(m.slice(2, 4), 16) / 255;
  const b = parseInt(m.slice(4, 6), 16) / 255;
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastDark = (lum + 0.05) / (0.011 + 0.05);
  return contrastDark >= contrastWhite ? '#141311' : '#ffffff';
}

export const CoachCard = React.memo(function CoachCard({
  game,
  move,
  analyzed,
  coachGender,
  byokCoach,
  aiCoachAutoExplain = false,
  retryState,
  reviewing = false,
  hasReview = false,
  isSpeaking = false,
  ttsNotice = null,
  retryChecking = false,
  retrySolvedSan,
  retrySolvedIsBest = true,
  inVariation = false,
  variationMove,
  variationEvaluating = false,
  variationMovesSan,
  variationLine,
  variationScoreLabel,
  onExitVariation,
  onExplain,
  onStartRetry,
  onCancelRetry,
}: CoachCardProps) {
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [manualReply, setManualReply] = useState<string | null>(null);
  const [manualLoading, setManualLoading] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const aiSeqRef = useRef(0);
  const autoHandleRef = useRef<CoachRequestHandle | null>(null);
  const manualHandleRef = useRef<CoachRequestHandle | null>(null);

  const gameRef = useRef(game);
  const moveRef = useRef(move);
  const analyzedRef = useRef(analyzed);
  const byokRef = useRef(byokCoach);

  // Keep latest props in refs so the auto-explain effect only depends on primitives.
  useEffect(() => {
    gameRef.current = game;
    moveRef.current = move;
    analyzedRef.current = analyzed;
    byokRef.current = byokCoach;
  });

  const hasByokKey = Boolean(byokCoach?.apiKey?.trim());

  const gameId = game?.id ?? '';
  const movePly = move?.ply ?? 0;
  const moveFenBefore = move?.fenBefore ?? '';
  const analyzedPly = analyzed?.ply ?? 0;
  const analyzedClassification = analyzed?.classification ?? '';
  const analyzedDubious = analyzed?.isDubiousBook ?? false;
  const providerKind = byokCoach?.provider ?? '';
  const apiKey = byokCoach?.apiKey ?? '';
  const model = byokCoach?.model ?? '';
  const endpointUrl = byokCoach?.endpointUrl ?? '';
  const thinkingLevel = byokCoach?.thinkingLevel ?? 'default';

  useEffect(() => {
    const seq = ++aiSeqRef.current;
    autoHandleRef.current?.cancel();
    autoHandleRef.current = null;
    manualHandleRef.current?.cancel();
    manualHandleRef.current = null;

    setAiReply(null);
    setAiError(null);
    setAiLoading(false);
    setAiOpen(false);
    setQuestion('');
    setManualReply(null);
    setManualError(null);
    setManualLoading(false);

    const cleanup = () => {
      aiSeqRef.current += 1;
      autoHandleRef.current?.cancel();
      autoHandleRef.current = null;
      manualHandleRef.current?.cancel();
      manualHandleRef.current = null;
    };

    const curGame = gameRef.current;
    const curMove = moveRef.current;
    const curAnalyzed = analyzedRef.current;
    const curConfig = byokRef.current;

    if (!aiCoachAutoExplain || !curConfig?.apiKey?.trim() || !curMove || !curAnalyzed) {
      return cleanup;
    }

    const key = coachCacheKey(curConfig, curGame.id, curMove, '');
    const cached = getCachedCoachReply(key);
    if (cached !== undefined) {
      setAiReply(cached);
      return cleanup;
    }

    setAiLoading(true);
    const provider = createByokCoachProvider(curConfig);
    const handle = acquireCoachRequest(key, (signal) =>
      provider
        .explain({ game: curGame, move: curMove, analyzed: curAnalyzed, signal })
        .then((reply) => groundCoachReply(reply, curMove, curAnalyzed))
    );
    autoHandleRef.current = handle;
    void handle.promise
      .then((reply) => {
        if (aiSeqRef.current === seq) setAiReply(reply);
      })
      .catch((err) => {
        if (aiSeqRef.current !== seq || isAbortError(err)) return;
        setAiError(err instanceof Error ? err.message : 'AI explanation failed.');
      })
      .finally(() => {
        if (aiSeqRef.current === seq) setAiLoading(false);
      });

    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gameId,
    movePly,
    moveFenBefore,
    analyzedPly,
    analyzedClassification,
    analyzedDubious,
    aiCoachAutoExplain,
    providerKind,
    apiKey,
    model,
    endpointUrl,
    thinkingLevel,
  ]);

  const askAi = (rawQuestion?: string) => {
    const curConfig = byokRef.current;
    const curGame = gameRef.current;
    const curMove = moveRef.current;
    const curAnalyzed = analyzedRef.current;
    if (!curConfig?.apiKey?.trim() || !curMove || !curAnalyzed || manualLoading) return;
    const q = (rawQuestion ?? question).trim().slice(0, COACH_MAX_QUESTION_CHARS);

    // Supersede any in-flight auto explanation so we do not pay for both.
    if (autoHandleRef.current) {
      autoHandleRef.current.cancel();
      autoHandleRef.current = null;
      setAiLoading(false);
    }

    const seq = ++aiSeqRef.current;
    setManualError(null);

    const key = coachCacheKey(curConfig, curGame.id, curMove, q);
    const cached = getCachedCoachReply(key);
    if (cached !== undefined) {
      setManualReply(cached);
      setManualLoading(false);
      return;
    }

    manualHandleRef.current?.cancel();
    setManualLoading(true);
    const provider = createByokCoachProvider(curConfig);
    const handle = acquireCoachRequest(key, (signal) =>
      provider
        .explain({ game: curGame, move: curMove, analyzed: curAnalyzed, ...(q ? { question: q } : {}), signal })
        .then((reply) => groundCoachReply(reply, curMove, curAnalyzed))
    );
    manualHandleRef.current = handle;
    void handle.promise
      .then((reply) => {
        if (aiSeqRef.current === seq) setManualReply(reply);
      })
      .catch((err) => {
        if (aiSeqRef.current !== seq || isAbortError(err)) return;
        setManualError(err instanceof Error ? err.message : 'AI explanation failed.');
      })
      .finally(() => {
        if (aiSeqRef.current === seq) setManualLoading(false);
      });
  };

  if (inVariation) {
    const branchMoves = variationMovesSan ?? [];
    const replyLine = variationLine?.pvSan ?? [];
    const varClass = variationMove?.classification;
    const varMeta = varClass ? CLASSIFICATION_META[varClass] : null;
    const showBetterMove = Boolean(
      varClass &&
        isRetryableClassification(varClass) &&
        variationMove?.bestMoveSan &&
        variationMove.bestMoveSan !== variationMove.san
    );
    const headline =
      variationMove && varClass
        ? formatClassificationHeadline(variationMove.san, varClass)
        : variationMove && variationEvaluating
          ? `Evaluating ${formatSanReadable(variationMove.san) || variationMove.san}…`
          : 'Exploring What-If';

    return (
      <div className="pb-fade-slide-in flex items-start gap-3">
        <CoachAvatar gender={coachGender} size={76} className="shrink-0 pt-0.5" />
        <div className="relative min-w-0 flex-1 rounded-[12px] border border-[#d5cfc4] bg-[#e7e3da] px-3.5 py-3 text-[#1c1b19] shadow-sm">
          <span
            aria-hidden="true"
            className="absolute -left-[6px] top-7 h-3.5 w-3.5 rotate-45 rounded-[2px] border-b border-l border-[#d5cfc4] bg-[#e7e3da]"
          />
          <div className="relative mb-1 flex min-w-0 flex-wrap items-center gap-1.5">
            {varClass && varMeta ? (
              <>
                <ClassificationBadge classification={varClass} size="xs" animate />
                <span
                  className="shrink-0 rounded-[4px] px-1.5 py-[1px] font-mono text-[11px] font-extrabold uppercase tracking-[0.06em]"
                  style={{ backgroundColor: varMeta.color, color: chipInk(varMeta.color) }}
                >
                  {varMeta.label}
                </span>
              </>
            ) : variationEvaluating ? (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#dff3f1] text-[#0f5f5a]">
                <Loader2 size={12} className="animate-spin" />
              </span>
            ) : (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#dff3f1] text-[#0f5f5a]">
                <GitBranch size={12} />
              </span>
            )}
            {variationMove && (
              <span className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-[#262421]">
                {variationMove.moveNumber}.{variationMove.color === 'black' ? '..' : ''} {variationMove.san}
              </span>
            )}
            <span
              className="shrink-0 rounded-[4px] px-1.5 py-[1px] font-mono text-[10.5px] font-extrabold uppercase tracking-[0.06em]"
              style={{ backgroundColor: '#1baca6', color: chipInk('#1baca6') }}
            >
              What-If
            </span>
            {variationMove?.isDubiousBook && (
              <span className="pb-chip-pop shrink-0 rounded-[4px] bg-[#fef3c7] px-1.5 py-[1px] text-[10.5px] font-bold uppercase tracking-[0.05em] text-[#92400e]">
                Dubious
              </span>
            )}
            {variationScoreLabel && (
              <span className="shrink-0 rounded-[4px] bg-[#efede8] px-1.5 py-[1px] font-mono text-[11px] font-extrabold tabular-nums text-[#262421]">
                {variationScoreLabel}
              </span>
            )}
          </div>
          <h3 className="relative text-[14.5px] font-extrabold leading-snug tracking-[-0.015em] text-[#1c1b19]">
            {headline}
          </h3>
          {showBetterMove && variationMove?.bestMoveSan && (
            <p className="relative mt-0.5 text-[12.5px] font-semibold text-[#4a463f]">
              Best was <span className="font-bold text-[#1c1b19]">{formatSanReadable(variationMove.bestMoveSan) || variationMove.bestMoveSan}</span>
            </p>
          )}
          {branchMoves.length > 0 && (
            <p className="relative mt-0.5 truncate font-mono text-[11.5px] font-semibold text-[#5a554c]">
              Line · {branchMoves.join(' ')}
            </p>
          )}
          {replyLine.length > 0 && (
            <div className="relative mt-2 flex items-center gap-2 overflow-x-auto rounded-[7px] border border-[#d5cfc4] bg-[#f1efe9] px-2.5 py-1.5 text-[11.5px] text-[#4a463f]">
              <span className="shrink-0 font-bold text-[#1c1b19]">Engine line</span>
              <span className="h-3 w-px shrink-0 bg-black/15" />
              <span className="whitespace-nowrap font-mono tabular-nums text-[#2f2d2a]">
                {replyLine.join(' ')}
              </span>
            </div>
          )}
          {onExitVariation && (
            <div className="relative mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onExitVariation}
                className="pb-press inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-[#e6f3d8] px-3 text-[12px] font-extrabold text-[#365314] transition-colors hover:bg-[#d7eac2]"
              >
                <RotateCcw size={13} />
                <span>Back to game</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!move || !analyzed) {
    const headline = reviewing
      ? 'Analyzing your game…'
      : hasReview
        ? 'Game reviewed'
        : 'Ready to review your game.';
    const body = reviewing
      ? 'Stockfish is evaluating every position. Progress is shown below — you can cancel at any time.'
      : hasReview
        ? 'Step through the moves, follow the key moments, or retry your mistakes.'
        : 'Run Game Review or step through moves to inspect engine evaluations and coaching notes.';
    return (
      <div className="flex items-center gap-3">
        <CoachAvatar gender={coachGender} size={76} className="shrink-0" />
        <div className="relative min-w-0 flex-1 rounded-[12px] border border-[#d5cfc4] bg-[#e7e3da] px-3.5 py-3 text-[#1c1b19] shadow-sm">
          <span
            aria-hidden="true"
            className="absolute -left-[6px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 rotate-45 rounded-[2px] border-b border-l border-[#d5cfc4] bg-[#e7e3da]"
          />
          <p className="relative text-[14.5px] font-extrabold leading-snug tracking-[-0.015em] text-[#1c1b19]">
            {headline}
          </p>
          <p className="relative mt-1 text-[13px] leading-[1.42] text-[#4a463f]">{body}</p>
        </div>
      </div>
    );
  }

  const meta = CLASSIFICATION_META[analyzed.classification];
  const canRetry =
    analyzed.classification === 'inaccuracy' ||
    analyzed.classification === 'mistake' ||
    analyzed.classification === 'miss' ||
    analyzed.classification === 'blunder';
  const solvedSan = retrySolvedSan ?? analyzed.bestMoveSan ?? '';
  const solvedName = formatSanReadable(solvedSan) || solvedSan;
  const bestName = analyzed.bestMoveSan ? formatSanReadable(analyzed.bestMoveSan) || analyzed.bestMoveSan : 'the top choice';
  const solvedLabel =
    retrySolvedIsBest === false
      ? `Good move! ${solvedName} is just as strong as ${bestName}.`
      : `Nice find! ${solvedName} keeps you right on track.`;

  return (
    <div key={move.ply} className="pb-fade-slide-in flex items-start gap-3">
      <CoachAvatar gender={coachGender} size={76} className="shrink-0 pt-0.5" />

      <div className="relative min-w-0 flex-1 rounded-[12px] border border-[#d5cfc4] bg-[#e7e3da] px-3.5 py-3 text-[#1c1b19] shadow-sm">
        <span
          aria-hidden="true"
          className="absolute -left-[6px] top-7 h-3.5 w-3.5 rotate-45 rounded-[2px] border-b border-l border-[#d5cfc4] bg-[#e7e3da]"
        />
        {/* Header row: badge + classification + move + tactical tag */}
        <div className="relative mb-1 flex min-w-0 flex-wrap items-center gap-1.5">
          <ClassificationBadge classification={analyzed.classification} size="xs" animate />
          <span
            className="shrink-0 rounded-[4px] px-1.5 py-[1px] font-mono text-[11px] font-extrabold uppercase tracking-[0.06em]"
            style={{ backgroundColor: meta.color, color: chipInk(meta.color) }}
          >
            {meta.label}
          </span>
          <span className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-[#262421]">
            {move.moveNumber}.{move.color === 'black' ? '..' : ''} {move.san}
          </span>
          {analyzed.isDubiousBook && (
            <span className="pb-chip-pop shrink-0 rounded-[4px] bg-[#fef3c7] px-1.5 py-[1px] text-[11px] font-bold uppercase tracking-[0.05em] text-[#92400e]">
              Dubious line
            </span>
          )}
          {analyzed.coach.tacticalTag && (
            <span className="pb-chip-pop truncate rounded-[4px] bg-[#efede8] px-1.5 py-[1px] text-[11px] font-bold uppercase tracking-[0.05em] text-[#3a3833]">
              {analyzed.coach.tacticalTag}
            </span>
          )}
        </div>

        <h3 className="relative text-[14.5px] font-extrabold leading-snug tracking-[-0.015em] text-[#1c1b19]">
          {analyzed.coach.headline}
        </h3>
        <p className="relative mt-0.5 text-[13px] leading-[1.45] text-[#4a463f]">
          {analyzed.coach.explanation}
        </p>

        {analyzed.bestLineSan.length > 0 && (
          <div className="relative mt-2 flex items-center gap-2 overflow-x-auto rounded-[7px] border border-[#d5cfc4] bg-[#f1efe9] px-2.5 py-1.5 text-[11.5px] text-[#4a463f]">
            <span className="shrink-0 font-bold text-[#1c1b19]">Best line</span>
            <span className="h-3 w-px shrink-0 bg-black/15" />
            <span className="whitespace-nowrap font-mono tabular-nums text-[#2f2d2a]">
              {analyzed.bestLineSan.join(' ')}
            </span>
          </div>
        )}

        {analyzed.coach.refutationLineSan && analyzed.coach.refutationLineSan.length > 0 && (
          <div className="relative mt-1.5 flex items-center gap-2 overflow-x-auto rounded-[7px] bg-[#fbeceb] px-2.5 py-1.5 text-[11.5px] text-[#7f1d1d]">
            <span className="shrink-0 font-bold text-[#991b1b]">Refutation</span>
            <span className="h-3 w-px shrink-0 bg-[#991b1b]/20" />
            <span className="whitespace-nowrap font-mono tabular-nums text-[#7f1d1d]">
              {analyzed.coach.refutationLineSan.join(' ')}
            </span>
          </div>
        )}

        {(retryState === 'active' || retryState === 'wrong') && (
          <div
            className={`relative mt-2 flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-[12px] font-semibold ${
              retryState === 'wrong'
                ? 'pb-shake-x bg-[#fae3e2] text-[#8f1d1d]'
                : 'bg-[#e6f3d8] text-[#365314]'
            }`}
          >
            <span>
              {retryState === 'wrong'
                ? `Not the engine's top move — try another candidate${
                    analyzed.bestMoveSan ? ` (hint: ${formatRetryPieceHint(analyzed.bestMoveSan)})` : ''
                  }.`
                : `Play a stronger move for ${move.color} on the board.`}
            </span>
            <button
              type="button"
              onClick={onCancelRetry}
              className="shrink-0 text-[11.5px] font-extrabold underline-offset-2 hover:underline"
            >
              Cancel
            </button>
          </div>
        )}
        {retryChecking && (
          <div className="relative mt-2 inline-flex items-center gap-1.5 rounded-[7px] bg-[#efede8] px-2.5 py-1.5 text-[12px] font-semibold text-[#3a3833]">
            <Loader2 size={13} className="animate-spin" />
            <span>Checking your move…</span>
          </div>
        )}
        {retryState === 'success' && (
          <div className="pb-chip-pop relative mt-2 rounded-[7px] bg-[#e6f3d8] px-2.5 py-1.5 text-[12px] font-semibold text-[#365314]">
            {solvedLabel}
          </div>
        )}

        {/* Coach actions: Retry / Listen / Ask AI */}
        <div className="relative mt-2.5 flex flex-wrap items-center gap-1.5">
          {canRetry && retryState === 'idle' && (
            <button
              type="button"
              onClick={onStartRetry}
              className="pb-press inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-[#e6f3d8] px-3 text-[12px] font-extrabold text-[#365314] transition-colors hover:bg-[#d7eac2]"
            >
              <RedoIcon size={14} />
              <span>Retry</span>
            </button>
          )}
          {onExplain && (
            <button
              type="button"
              onClick={onExplain}
              aria-pressed={isSpeaking}
              className={`pb-press inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-extrabold transition-colors ${
                isSpeaking
                  ? 'bg-[#dff3f1] text-[#0f5f5a] hover:bg-[#cdece9]'
                  : 'bg-[#efede8] text-[#3a3833] hover:bg-[#e4e0d7]'
              }`}
            >
              {isSpeaking ? <Square size={12} /> : <Volume2 size={14} />}
              <span>{isSpeaking ? 'Stop' : 'Listen'}</span>
            </button>
          )}
          {hasByokKey && (
            <button
              type="button"
              onClick={() => setAiOpen((v) => !v)}
              aria-expanded={aiOpen}
              className={`pb-press inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-extrabold transition-colors ${
                aiOpen ? 'bg-[#e2effa] text-[#1d4f78]' : 'bg-[#efede8] text-[#3a3833] hover:bg-[#e4e0d7]'
              }`}
            >
              <Sparkles size={13} />
              <span>Ask AI</span>
            </button>
          )}
        </div>

        {ttsNotice && (
          <p role="status" className="relative mt-1.5 text-[11.5px] font-semibold text-[#6b4e16]">
            {ttsNotice}
          </p>
        )}

        {aiLoading && (
          <p className="relative mt-2 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#0f5f5a]">
            <Sparkles size={12} className="animate-pulse" />
            <span>AI Coach is analyzing…</span>
          </p>
        )}
        {aiError && <p className="relative mt-2 text-[12px] font-semibold text-[#b91c1c]">{aiError}</p>}
        {aiReply && (
          <p className="relative mt-2 rounded-[7px] bg-[#f1efe9] p-2.5 text-[12px] leading-relaxed text-[#262421]">
            {aiReply}
          </p>
        )}

        {hasByokKey && aiOpen && (
          <div className="relative mt-2.5 rounded-[9px] border border-black/10 bg-[#f6f4ef] p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {["What's the key idea here?", 'Why was my move worse?'].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuestion(q);
                    askAi(q);
                  }}
                  disabled={manualLoading}
                  className="rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] font-bold text-[#3a3833] hover:bg-[#efede8] disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              className="mt-2 flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                askAi();
              }}
            >
              <label htmlFor="pb-coach-followup" className="sr-only">
                Ask the AI coach a follow-up question
              </label>
              <input
                id="pb-coach-followup"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a follow-up question…"
                className="h-11 min-w-0 flex-1 rounded-[7px] border border-black/10 bg-white px-2.5 text-[16px] text-[#1f1e1c] placeholder:text-[#777167] focus:border-[#4f7f24] focus:outline-none sm:h-8 sm:text-[12px]"
              />
              <button
                type="submit"
                disabled={manualLoading}
                aria-label="Ask AI coach"
                className="inline-flex h-11 shrink-0 items-center gap-1 rounded-[7px] bg-[#4f7f24] px-3 text-[12px] font-extrabold text-white hover:bg-[#588b2a] disabled:opacity-50 sm:h-8 sm:px-2.5 sm:text-[11.5px]"
              >
                {manualLoading ? <Loader2 size={13} className="animate-spin" /> : <Send size={12} />}
                <span>Ask</span>
              </button>
            </form>
            {manualError && (
              <p className="mt-1.5 text-[11.5px] font-semibold text-[#b91c1c]">{manualError}</p>
            )}
            {manualReply && (
              <p className="mt-2 rounded-[7px] bg-white p-2.5 text-[12px] leading-relaxed text-[#262421]">
                {manualReply}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
