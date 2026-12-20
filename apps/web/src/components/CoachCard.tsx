'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CLASSIFICATION_META,
  createByokCoachProvider,
  type AnalyzedMove,
  type ImportedGame,
  type ParsedMove,
} from '@project-brilliant/chess-core';
import { Repeat, Sparkles, Volume2 } from 'lucide-react';
import { ClassificationBadge } from './ClassificationBadge';
import { CoachAvatar, type CoachGender } from './CoachAvatar';
import { RedoIcon } from './NavIcons';
import type { ByokCoachConfig } from '@/lib/storage';

interface CoachCardProps {
  game: ImportedGame;
  move?: ParsedMove;
  analyzed?: AnalyzedMove;
  coachGender: CoachGender;
  isSpeaking: boolean;
  ttsAutoRead: boolean;
  byokCoach?: ByokCoachConfig;
  retryState: 'idle' | 'active' | 'success' | 'wrong';
  onSpeak: (text: string) => void;
  onStopSpeak: () => void;
  onToggleAutoRead: () => void;
  onStartRetry: () => void;
  onCancelRetry: () => void;
  onOpenSettings: () => void;
}

export function CoachCard({
  game,
  move,
  analyzed,
  coachGender,
  isSpeaking,
  ttsAutoRead,
  byokCoach,
  retryState,
  onSpeak,
  onStopSpeak,
  onToggleAutoRead,
  onStartRetry,
  onCancelRetry,
  onOpenSettings,
}: CoachCardProps) {
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiSeqRef = useRef(0);

  useEffect(() => {
    aiSeqRef.current += 1;
    setAiReply(null);
    setAiError(null);
    setAiLoading(false);
  }, [move?.ply]);

  if (!move || !analyzed) {
    return (
      <div className="flex items-center gap-3">
        <CoachAvatar gender={coachGender} size={76} className="shrink-0" />
        <div className="relative min-w-0 flex-1 rounded-[12px] bg-white px-3.5 py-3 text-[#1f1e1c] shadow-sm">
          <span
            aria-hidden="true"
            className="absolute -left-[6px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 rotate-45 rounded-[2px] bg-white"
          />
          <p className="relative text-[14.5px] font-extrabold leading-snug tracking-[-0.015em] text-[#1f1e1c]">
            Ready to review your game.
          </p>
          <p className="relative mt-1 text-[13px] leading-[1.42] text-[#3a3833]">
            Run Game Review or step through moves to inspect engine evaluations and coaching notes.
          </p>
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

  const handleAskAi = async () => {
    if (!byokCoach?.apiKey?.trim()) {
      onOpenSettings();
      return;
    }
    const seq = ++aiSeqRef.current;
    setAiLoading(true);
    setAiError(null);
    try {
      const provider = createByokCoachProvider(byokCoach);
      const reply = await provider.explain({ game, move, analyzed });
      if (aiSeqRef.current === seq) setAiReply(reply);
    } catch (err) {
      if (aiSeqRef.current === seq) {
        setAiError(err instanceof Error ? err.message : 'AI explanation failed.');
      }
    } finally {
      if (aiSeqRef.current === seq) setAiLoading(false);
    }
  };

  return (
    <div key={move.ply} className="pb-fade-slide-in flex items-start gap-3">
      <CoachAvatar gender={coachGender} size={76} className="shrink-0 pt-0.5" />

      <div className="relative min-w-0 flex-1 rounded-[12px] bg-white px-3.5 py-3 text-[#1f1e1c] shadow-sm">
        <span
          aria-hidden="true"
          className="absolute -left-[6px] top-7 h-3.5 w-3.5 rotate-45 rounded-[2px] bg-white"
        />
        {/* Header row: badge + classification + move + tactical tag */}
        <div className="relative mb-1 flex min-w-0 flex-wrap items-center gap-1.5">
          <ClassificationBadge classification={analyzed.classification} size="sm" animate />
          <span
            className="shrink-0 rounded-[4px] px-1.5 py-[1px] font-mono text-[10px] font-extrabold uppercase tracking-[0.06em] text-white"
            style={{ backgroundColor: meta.color }}
          >
            {meta.label}
          </span>
          <span className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-[#262421]">
            {move.moveNumber}.{move.color === 'black' ? '..' : ''} {move.san}
          </span>
          {analyzed.coach.tacticalTag && (
            <span className="pb-chip-pop truncate rounded-[4px] bg-[#efede8] px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-[0.05em] text-[#3a3833]">
              {analyzed.coach.tacticalTag}
            </span>
          )}
        </div>

        <h3 className="relative text-[14.5px] font-extrabold leading-snug tracking-[-0.015em] text-[#1f1e1c]">
          {analyzed.coach.headline}
        </h3>
        <p className="relative mt-0.5 text-[13px] leading-[1.45] text-[#3a3833]">
          {analyzed.coach.explanation}
        </p>

        {analyzed.bestLineSan.length > 0 && (
          <div className="relative mt-2 flex items-center gap-2 overflow-x-auto rounded-[7px] bg-[#f1efe9] px-2.5 py-1.5 text-[11.5px] text-[#4c4842]">
            <span className="shrink-0 font-bold text-[#1f1e1c]">Best line</span>
            <span className="h-3 w-px shrink-0 bg-black/15" />
            <span className="whitespace-nowrap font-mono tabular-nums text-[#2f2d2a]">
              {analyzed.bestLineSan.join(' ')}
            </span>
          </div>
        )}

        {retryState === 'active' && (
          <div className="relative mt-2 flex items-center justify-between gap-2 rounded-[7px] bg-[#e6f3d8] px-2.5 py-1.5 text-[12px] font-semibold text-[#365314]">
            <span>Play a stronger move for {move.color} on the board.</span>
            <button
              type="button"
              onClick={onCancelRetry}
              className="shrink-0 text-[11.5px] font-extrabold text-[#2f4b10] hover:underline"
            >
              Cancel
            </button>
          </div>
        )}
        {retryState === 'wrong' && (
          <div className="pb-shake-x relative mt-2 rounded-[7px] bg-[#fae3e2] px-2.5 py-1.5 text-[12px] font-semibold text-[#991b1b]">
            Not the engine&apos;s top move — try another candidate
            {analyzed.bestMoveSan ? ` (hint: look for ${analyzed.bestMoveSan[0]}…)` : ''}.
          </div>
        )}
        {retryState === 'success' && (
          <div className="pb-chip-pop relative mt-2 rounded-[7px] bg-[#e6f3d8] px-2.5 py-1.5 text-[12px] font-semibold text-[#365314]">
            Nice find! {analyzed.bestMoveSan} keeps you right on track.
          </div>
        )}

        {/* Action row: Retry / AI Coach on left, Speak + Auto on right */}
        <div className="relative mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {canRetry && retryState !== 'active' && (
              <button
                type="button"
                onClick={onStartRetry}
                className="pb-press inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-[#e6f3d8] px-3 text-[12px] font-extrabold text-[#365314] transition-colors hover:bg-[#d7eac2]"
              >
                <RedoIcon size={14} />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleAskAi}
              disabled={aiLoading}
              className="pb-press inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-[#f1efe9] px-3 text-[12px] font-bold text-[#262421] transition-colors hover:bg-[#e5e2da] disabled:opacity-50"
            >
              <Sparkles size={13} className="text-[#168580]" />
              <span>{aiLoading ? 'Thinking...' : byokCoach?.apiKey ? 'AI Explain' : 'Ask AI'}</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => (isSpeaking ? onStopSpeak() : onSpeak(analyzed.coach.spokenText))}
              title={isSpeaking ? 'Stop voiceover' : 'Read explanation aloud'}
              aria-label={isSpeaking ? 'Stop voiceover' : 'Read explanation aloud'}
              className={`pb-press flex h-8 w-8 items-center justify-center rounded-[7px] border transition-colors ${
                isSpeaking
                  ? 'border-[#168580] bg-[#1baca6] text-white'
                  : 'border-black/10 bg-[#f1efe9] text-[#262421] hover:bg-[#e5e2da]'
              }`}
            >
              {isSpeaking ? (
                <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden="true">
                  <span className="pb-eq-bar h-full w-[2.5px] rounded-full bg-white" />
                  <span className="pb-eq-bar h-full w-[2.5px] rounded-full bg-white [animation-delay:160ms]" />
                  <span className="pb-eq-bar h-full w-[2.5px] rounded-full bg-white [animation-delay:320ms]" />
                </span>
              ) : (
                <Volume2 size={15} />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleAutoRead}
              title={ttsAutoRead ? 'Auto-read is on' : 'Auto-read is off'}
              aria-label={ttsAutoRead ? 'Disable auto-read voiceover' : 'Enable auto-read voiceover'}
              aria-pressed={ttsAutoRead}
              className={`pb-press inline-flex h-8 items-center gap-1 rounded-[7px] border px-2.5 text-[11.5px] font-bold transition-colors ${
                ttsAutoRead
                  ? 'border-[#168580] bg-[#1baca6] text-white'
                  : 'border-black/10 bg-[#f1efe9] text-[#3a3833] hover:bg-[#e5e2da]'
              }`}
            >
              <Repeat size={12} />
              <span>Auto</span>
            </button>
          </div>
        </div>

        {aiError && <p className="relative mt-2 text-[12px] font-semibold text-[#b91c1c]">{aiError}</p>}
        {aiReply && (
          <p className="relative mt-2 rounded-[7px] bg-[#f1efe9] p-2.5 text-[12px] leading-relaxed text-[#262421]">
            {aiReply}
          </p>
        )}
      </div>
    </div>
  );
}
