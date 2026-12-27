'use client';

import React, { useState } from 'react';
import { getPieceAssetUrl, type Color, type PieceSetId } from '@project-brilliant/chess-core';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart2,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  Flame,
  GraduationCap,
  Play,
  RotateCcw,
  Search,
  Star,
  Target,
  X,
} from 'lucide-react';
import {
  CHALLENGES_PER_OPENING,
  OPENING_LESSONS,
  TOTAL_OPENING_CHALLENGES,
  type OpeningCategory,
  type OpeningChallengeProgress,
  type OpeningDifficulty,
  type OpeningLesson,
  type ResolvedOpeningChallenge,
  type ResolvedOpeningStep,
} from '@/lib/opening-lessons';
import { CoachAvatar } from './CoachAvatar';
import { CoachSpeechBubble } from './CoachSpeechBubble';
import { GameReviewIcon, HintIcon } from './NavIcons';

export type OpeningLessonMode = 'learn' | 'practice' | 'challenge';
export type PracticeStatus = 'setup' | 'prompt' | 'correct' | 'wrong' | 'mastered';
export type ChallengeStatus = 'prompt' | 'wrong' | 'solved' | 'revealed' | 'all-done';

const DIFFICULTY_STYLES: Record<OpeningDifficulty, { label: string; className: string }> = {
  beginner: { label: 'Beginner', className: 'bg-[#2a3323] text-[#a9d874]' },
  intermediate: { label: 'Intermediate', className: 'bg-[#24323a] text-[#7ed6e8]' },
  advanced: { label: 'Advanced', className: 'bg-[#362c22] text-[#f2c272]' },
};

interface OpeningGuideCatalogProps {
  sideFilter: 'all' | Color;
  onChangeSideFilter: (filter: 'all' | Color) => void;
  categoryFilter: 'all' | OpeningCategory;
  onChangeCategoryFilter: (filter: 'all' | OpeningCategory) => void;
  completedIds: Set<string>;
  challengeProgress: OpeningChallengeProgress;
  pieceSetId: PieceSetId;
  onSelectOpening: (lesson: OpeningLesson) => void;
}

export function OpeningGuideCatalog({
  sideFilter,
  onChangeSideFilter,
  categoryFilter,
  onChangeCategoryFilter,
  completedIds,
  challengeProgress,
  pieceSetId,
  onSelectOpening,
}: OpeningGuideCatalogProps) {
  const [query, setQuery] = useState('');
  const sideMatched = OPENING_LESSONS.filter(
    (o) => sideFilter === 'all' || o.side === sideFilter
  );
  const openingCount = sideMatched.filter((o) => (o.category ?? 'opening') === 'opening').length;
  const gambitCount = sideMatched.filter((o) => o.category === 'gambit').length;
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = sideMatched.filter((o) => {
    if (categoryFilter !== 'all' && (o.category ?? 'opening') !== categoryFilter) return false;
    if (!normalizedQuery) return true;
    return (
      o.name.toLowerCase().includes(normalizedQuery) ||
      o.eco.toLowerCase().includes(normalizedQuery) ||
      o.tagline.toLowerCase().includes(normalizedQuery)
    );
  });
  const totalChallengesCleared = OPENING_LESSONS.reduce(
    (sum, o) => sum + Math.min(CHALLENGES_PER_OPENING, challengeProgress[o.id] ?? 0),
    0
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Side filter + category pills + learned progress */}
      <div className="shrink-0 space-y-2.5 border-b border-white/8 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div role="tablist" aria-label="Opening side" className="grid flex-1 grid-cols-3 gap-1 rounded-[10px] bg-[#1b1a18] p-1">
            {([
              { id: 'all', label: 'All' },
              { id: 'white', label: 'White' },
              { id: 'black', label: 'Black' },
            ] as const).map((opt) => {
              const active = sideFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeSideFilter(opt.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-[7px] py-1.5 text-[12px] font-extrabold transition-[background-color,color] duration-200 ${
                    active ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {opt.id !== 'all' && (
                    <img
                      src={getPieceAssetUrl(pieceSetId, opt.id === 'white' ? 'wK' : 'bK')}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className={`h-4 w-4 shrink-0 rounded-[4px] object-contain p-[1px] ${
                        opt.id === 'white' ? 'bg-[#f4f1ea]' : 'bg-[#191816] ring-1 ring-white/15'
                      }`}
                    />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          <span
            title={`${completedIds.size} of ${OPENING_LESSONS.length} lessons · ${totalChallengesCleared} of ${TOTAL_OPENING_CHALLENGES} challenges cleared`}
            className="shrink-0 rounded-[7px] bg-[#1f1e1c] px-2.5 py-1.5 font-mono text-[11px] font-bold tabular-nums text-[#a9d874]"
          >
            {completedIds.size}/{OPENING_LESSONS.length}
          </span>
        </div>

        {/* Compact search bar for 50-opening library */}
        <div className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-dim"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${OPENING_LESSONS.length} openings & gambits…`}
            aria-label="Search openings"
            className="h-11 w-full rounded-[8px] border border-white/[0.07] bg-[#1b1a18] pl-8 pr-[78px] text-[16px] font-medium text-ink placeholder:text-ink-dim transition-colors focus:border-white/20 focus:outline-none sm:h-8 sm:text-[12px]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-dim hover:bg-white/[0.08] hover:text-ink sm:right-1.5 sm:h-5 sm:w-5"
            >
              <X size={12} />
            </button>
          ) : (
            <span
              title={`${totalChallengesCleared} of ${TOTAL_OPENING_CHALLENGES} challenges cleared`}
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold tabular-nums text-ink-dim"
            >
              ★ {totalChallengesCleared}/{TOTAL_OPENING_CHALLENGES}
            </span>
          )}
        </div>

        {/* Category pills: All / Openings / Gambits */}
        <div
          role="tablist"
          aria-label="Opening type"
          className="relative grid grid-cols-3 gap-1 rounded-[10px] bg-[#1b1a18] p-1"
        >
          {(() => {
            const categories = [
              { id: 'all', label: 'All', count: sideMatched.length },
              { id: 'opening', label: 'Openings', count: openingCount },
              { id: 'gambit', label: 'Gambits', count: gambitCount },
            ] as const;
            const activeIndex = Math.max(
              0,
              categories.findIndex((c) => c.id === categoryFilter)
            );
            const activeIsGambit = categoryFilter === 'gambit';
            return (
              <>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-y-1 left-1 rounded-[7px] transition-[transform,background-color,box-shadow] duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                    activeIsGambit
                      ? 'bg-[#3d2d18] shadow-[0_1px_2px_rgba(0,0,0,0.35),inset_0_0_0_1px_rgba(229,163,73,0.30)]'
                      : 'bg-[#3b3833] shadow-[0_1px_2px_rgba(0,0,0,0.30)]'
                  }`}
                  style={{
                    width: 'calc((100% - 16px) / 3)',
                    transform: `translateX(calc(${activeIndex * 100}% + ${activeIndex * 4}px))`,
                  }}
                />
                {categories.map((cat) => {
                  const active = categoryFilter === cat.id;
                  const isGambit = cat.id === 'gambit';
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onChangeCategoryFilter(cat.id)}
                      className={`group relative z-10 inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] px-1.5 text-[11.5px] font-bold leading-none transition-[color,scale] duration-200 active:scale-[0.97] motion-reduce:transition-none sm:h-8 sm:min-h-0 ${
                        active
                          ? isGambit
                            ? 'text-[#f8d08d]'
                            : 'text-ink'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {isGambit && (
                        <Flame
                          size={12}
                          strokeWidth={2.2}
                          className={`shrink-0 transition-colors duration-200 ${
                            active
                              ? 'text-[#f2ab49]'
                              : 'text-ink-dim group-hover:text-[#e5a349]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{cat.label}</span>
                      <span
                        className={`inline-flex h-[17px] min-w-[20px] shrink-0 items-center justify-center rounded-[5px] px-1 text-[11px] font-bold leading-none tabular-nums transition-[background-color,color] duration-200 ${
                          active
                            ? isGambit
                              ? 'bg-[#e5a349]/20 text-[#f5c879]'
                              : 'bg-white/[0.11] text-[#e6e1d6]'
                            : 'bg-white/[0.06] text-ink-dim group-hover:bg-white/[0.09] group-hover:text-ink-muted'
                        }`}
                      >
                        {cat.count}
                      </span>
                    </button>
                  );
                })}
              </>
            );
          })()}
        </div>
      </div>

      {/* Scrollable opening cards */}
      <div className="pb-scroll min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {filtered.length === 0 && (
          <div className="rounded-[11px] border border-white/[0.07] bg-[#1f1e1c] px-4 py-6 text-center">
            <p className="text-[12.5px] font-bold text-ink-muted">No openings match “{query.trim()}”</p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-2 text-[11.5px] font-bold text-[#a9d874] hover:underline"
            >
              Clear search
            </button>
          </div>
        )}
        {filtered.map((opening, idx) => {
          const learned = completedIds.has(opening.id);
          const chScore = challengeProgress[opening.id] ?? 0;
          const isGambit = opening.category === 'gambit';
          const diff = DIFFICULTY_STYLES[opening.difficulty];
          const preview = opening.steps
            .slice(0, 6)
            .map((s, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}.${s.san}` : s.san))
            .join(' ');
          return (
            <button
              key={`${sideFilter}-${categoryFilter}-${opening.id}`}
              type="button"
              onClick={() => onSelectOpening(opening)}
              style={{ animationDelay: `${Math.min(idx, 8) * 20}ms` }}
              className={`pb-fade-slide-in group flex w-full flex-col gap-2 rounded-[11px] border p-3 text-left transition-[background-color,border-color,transform] duration-200 active:scale-[0.99] ${
                isGambit
                  ? 'border-[#e5a349]/15 bg-[#211d18] hover:border-[#e5a349]/35 hover:bg-[#2c251c]'
                  : 'border-white/[0.07] bg-[#1f1e1c] hover:border-white/20 hover:bg-[#2b2926]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] shadow-sm ${
                      opening.side === 'white'
                        ? 'bg-[#f4f1ea]'
                        : 'bg-[#171614] ring-1 ring-white/15'
                    }`}
                  >
                    <img
                      src={getPieceAssetUrl(pieceSetId, opening.side === 'white' ? 'wK' : 'bK')}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="h-5 w-5 object-contain"
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-extrabold text-ink transition-colors group-hover:text-white">
                        {opening.name}
                      </span>
                      {learned && (
                        <CheckCircle2 size={14} className="shrink-0 text-[#a9d874]" aria-label="Learned" />
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-ink-dim">
                        {opening.eco}
                      </span>
                      <span className={`rounded-[4px] px-1.5 py-[1px] text-[11px] font-extrabold ${diff.className}`}>
                        {diff.label}
                      </span>
                      {isGambit && (
                        <span className="inline-flex items-center gap-0.5 rounded-[4px] bg-[#3b2a16] px-1.5 py-[1px] text-[11px] font-extrabold text-[#f6cb85]">
                          <Flame size={9} aria-hidden="true" />
                          Gambit
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <ArrowRight
                  size={15}
                  className="mt-2 shrink-0 text-ink-dim transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ink"
                />
              </div>

              <p className="text-[12px] leading-snug text-ink-muted">{opening.tagline}</p>
              <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5">
                <span className="truncate font-mono text-[11px] font-semibold text-ink-dim">
                  {preview}
                </span>
                <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] font-semibold text-ink-dim">
                  {chScore > 0 && (
                    <span
                      title={`${chScore}/${CHALLENGES_PER_OPENING} challenges cleared`}
                      className="inline-flex items-center gap-0.5 font-bold text-[#f2c230]"
                    >
                      <Star size={10} fill="currentColor" />
                      {chScore}/{CHALLENGES_PER_OPENING}
                    </span>
                  )}
                  <span>{opening.steps.length} plies</span>
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface OpeningLessonPlayerPanelProps {
  lesson: OpeningLesson;
  steps: ResolvedOpeningStep[];
  challenges: ResolvedOpeningChallenge[];
  mode: OpeningLessonMode;
  onChangeMode: (mode: OpeningLessonMode) => void;
  learnIndex: number;
  onJumpLearnIndex: (idx: number) => void;
  practiceStatus: PracticeStatus;
  practiceIndex: number;
  practiceFeedback: string;
  challengeIndex: number;
  challengeStatus: ChallengeStatus;
  challengeFeedback: string;
  challengeCleanCount: number;
  challengeResults: Array<'clean' | 'assisted' | 'revealed'>;
  coachGender: 'male' | 'female';
  pieceSetId: PieceSetId;
  hasNextOpening: boolean;
  onBack: () => void;
  onNextStep: () => void;
  onPrevStep: () => void;
  onHint: () => void;
  onRevealChallenge: () => void;
  onNextChallenge: () => void;
  onRetryPractice: () => void;
  onRetryChallenges: () => void;
  onOpenExplorerHere: () => void;
  onOpenReview: () => void;
  onNextOpening: () => void;
}

export function OpeningLessonPlayerPanel({
  lesson,
  steps,
  challenges,
  mode,
  onChangeMode,
  learnIndex,
  onJumpLearnIndex,
  practiceStatus,
  practiceIndex,
  practiceFeedback,
  challengeIndex,
  challengeStatus,
  challengeFeedback,
  challengeCleanCount,
  challengeResults,
  coachGender,
  pieceSetId,
  hasNextOpening,
  onBack,
  onNextStep,
  onPrevStep,
  onHint,
  onRevealChallenge,
  onNextChallenge,
  onRetryPractice,
  onRetryChallenges,
  onOpenExplorerHere,
  onOpenReview,
  onNextOpening,
}: OpeningLessonPlayerPanelProps) {
  const activeStep =
    mode === 'learn'
      ? steps[Math.min(Math.max(0, learnIndex), steps.length - 1)]
      : steps[Math.min(Math.max(0, practiceIndex), steps.length - 1)];
  const activeChallenge = challenges[Math.min(Math.max(0, challengeIndex), challenges.length - 1)];
  const totalCount = mode === 'challenge' ? Math.max(1, challenges.length) : Math.max(1, steps.length);
  const currentProgressIdx =
    mode === 'learn'
      ? learnIndex + 1
      : mode === 'practice'
        ? practiceIndex + (practiceStatus === 'mastered' ? 0 : 1)
        : challengeStatus === 'all-done'
          ? challenges.length
          : challengeIndex + 1;
  const pct = Math.min(100, Math.round((Math.min(currentProgressIdx, totalCount) / totalCount) * 100));
  const atLastLearnStep = mode === 'learn' && learnIndex >= steps.length - 1;
  const isChallengeDone = mode === 'challenge' && challengeStatus === 'all-done';
  const isChallengeSolvedOrRevealed =
    mode === 'challenge' && (challengeStatus === 'solved' || challengeStatus === 'revealed');
  const isLastChallenge = challengeIndex >= challenges.length - 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Lesson header + Back */}
      <div className="shrink-0 space-y-1.5 border-b border-white/8 px-3 py-2 md:space-y-2 md:px-4 md:py-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="hidden items-center gap-1 rounded-[7px] px-1.5 py-1 text-[12px] font-bold text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink md:inline-flex"
          >
            <ArrowLeft size={14} />
            <span>Openings</span>
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-ink-muted">
            <img
              src={getPieceAssetUrl(pieceSetId, lesson.side === 'white' ? 'wK' : 'bK')}
              alt=""
              aria-hidden="true"
              className={`h-3.5 w-3.5 rounded-[3px] object-contain ${
                lesson.side === 'white' ? 'bg-[#f4f1ea]' : 'bg-[#171614]'
              }`}
            />
            <span className="capitalize">For {lesson.side}</span>
            <span className="font-mono text-ink-dim">· {lesson.eco}</span>
          </span>
          <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-ink-dim md:hidden">
            {Math.min(currentProgressIdx, totalCount)}/{totalCount}
          </span>
        </div>

        <div className="hidden items-center justify-between gap-2 md:flex">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[15.5px] font-extrabold tracking-[-0.015em] text-ink">
              {lesson.name}
            </h2>
            {lesson.category === 'gambit' && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-[5px] bg-[#3b2a16] px-1.5 py-0.5 text-[11px] font-extrabold text-[#f6cb85]">
                <Flame size={10} aria-hidden="true" />
                Gambit
              </span>
            )}
          </div>
          <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-ink-dim">
            {Math.min(currentProgressIdx, totalCount)}/{totalCount}
          </span>
        </div>

        {/* Thin progress bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-[#81b64c] transition-[width] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              width: `${
                (practiceStatus === 'mastered' && mode === 'practice') || isChallengeDone ? 100 : pct
              }%`,
            }}
          />
        </div>

        {/* Learn / Practice / Challenges switch */}
        <div role="tablist" aria-label="Opening lesson mode" className="grid grid-cols-3 gap-1 rounded-[9px] bg-[#1b1a18] p-1">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'learn'}
            onClick={() => onChangeMode('learn')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[6px] py-1.5 text-[11.5px] font-extrabold transition-[background-color,color] duration-200 md:min-h-0 ${
              mode === 'learn' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <BookOpen size={12} />
            <span>Learn</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'practice'}
            onClick={() => onChangeMode('practice')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[6px] py-1.5 text-[11.5px] font-extrabold transition-[background-color,color] duration-200 md:min-h-0 ${
              mode === 'practice' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <GraduationCap size={13} />
            <span>Practice</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'challenge'}
            onClick={() => onChangeMode('challenge')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[6px] py-1.5 text-[11.5px] font-extrabold transition-[background-color,color] duration-200 md:min-h-0 ${
              mode === 'challenge' ? 'bg-[#3b3833] text-[#f6cb85]' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Target size={12} />
            <span>Challenge</span>
          </button>
        </div>
      </div>

      {/* Scrollable coaching content */}
      <div className="pb-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {/* Coach avatar + speech bubble */}
        {mode === 'challenge' && challengeStatus === 'all-done' ? (
          <div className="space-y-3 rounded-[12px] border border-[#f2c230]/35 bg-[#2d2719] p-4 text-center">
            <div className="flex items-center justify-center gap-1.5">
              {Array.from({ length: 5 }).map((_, i) => {
                const earnedStars = Math.round((challengeCleanCount / Math.max(1, challenges.length)) * 5);
                return (
                  <Star
                    key={i}
                    size={26}
                    className={i < earnedStars ? 'text-[#f2c230]' : 'text-white/20'}
                    fill={i < earnedStars ? 'currentColor' : 'none'}
                  />
                );
              })}
            </div>
            <div>
              <h3 className="text-[16px] font-black text-white">Challenges Complete!</h3>
              <p className="mt-1 text-[12px] leading-snug text-[#f2dfb0]">
                {challengeCleanCount}/{challenges.length} solved cleanly on the first try in the {lesson.name}.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={onRetryChallenges}
                className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
              >
                <RotateCcw size={14} />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={onOpenExplorerHere}
                className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
              >
                <BarChart2 size={14} />
                <span>Stats</span>
              </button>
              <button
                type="button"
                onClick={onOpenReview}
                className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
              >
                <GameReviewIcon size={14} />
                <span>Review</span>
              </button>
            </div>
            {hasNextOpening && (
              <button
                type="button"
                onClick={onNextOpening}
                className="pb-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] text-[14px] font-black"
              >
                <span>Next Opening</span>
                <ArrowRight size={16} />
              </button>
            )}
          </div>
        ) : mode === 'practice' && practiceStatus === 'mastered' ? (
          <div className="space-y-3 rounded-[12px] border border-[#81b64c]/35 bg-[#283321] p-4 text-center">
            <CheckCircle2 size={32} className="mx-auto text-[#a9d874]" />
            <div>
              <h3 className="text-[16px] font-black text-white">Opening Mastered!</h3>
              <p className="mt-1 text-[12px] leading-snug text-[#d4e8bf]">
                You played the full {lesson.name} main line as {lesson.side}. Ready for the challenges?
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeMode('challenge')}
              className="pb-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] text-[14px] font-black"
            >
              <Target size={16} />
              <span>Take Challenges</span>
            </button>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onRetryPractice}
                className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
              >
                <RotateCcw size={14} />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={onOpenExplorerHere}
                className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
              >
                <BarChart2 size={14} />
                <span>Stats</span>
              </button>
              <button
                type="button"
                onClick={onOpenReview}
                className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
              >
                <GameReviewIcon size={14} />
                <span>Review</span>
              </button>
            </div>
          </div>
        ) : mode === 'challenge' && activeChallenge ? (
          <>
            <div className="space-y-2 rounded-[9px] border border-white/[0.06] bg-[#1b1a18] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold text-[#f6cb85]">
                  <Target size={13} />
                  <span>Challenge {challengeIndex + 1} of {challenges.length}</span>
                </span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-ink-dim">
                  {challengeCleanCount}/{challenges.length} ★
                </span>
              </div>
              <div className="flex items-center gap-1" aria-label="Challenge progress">
                {challenges.map((ch, idx) => {
                  const res = challengeResults[idx];
                  return (
                    <span
                      key={ch.id}
                      title={`Challenge ${idx + 1}: ${ch.tag}`}
                      className={`h-2 flex-1 rounded-full transition-[background-color,transform] duration-200 ${
                        res === 'clean'
                          ? 'bg-[#f2c230]'
                          : res === 'assisted'
                            ? 'bg-[#81b64c]'
                            : res === 'revealed'
                              ? 'bg-white/25'
                              : idx === challengeIndex
                                ? 'bg-[#f6cb85] ring-2 ring-[#f6cb85]/35'
                                : 'bg-white/[0.09]'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <CoachAvatar gender={coachGender} size={46} />
              <CoachSpeechBubble className="min-w-0 flex-1">
                <div
                  key={`${activeChallenge.id}-${challengeStatus}`}
                  className={challengeStatus === 'wrong' ? 'pb-shake-x' : 'pb-bubble-swap'}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(challengeStatus === 'solved' || challengeStatus === 'revealed') && (
                      <span className="inline-flex shrink-0 items-center rounded-[4px] bg-[#e7f2dc] px-1.5 py-[2px] font-mono text-[11px] font-extrabold leading-none text-[#2c5611] ring-1 ring-[#6c9c43]/25">
                        {activeChallenge.moveNumber}
                        {activeChallenge.color === 'white' ? '.' : '...'} {activeChallenge.san}
                      </span>
                    )}
                    <p className="text-[12.5px] font-extrabold text-[#1f1e1c]">
                      {challengeStatus === 'wrong'
                        ? 'Not quite — try again!'
                        : challengeStatus === 'solved'
                          ? `Well played! ${activeChallenge.title}`
                          : challengeStatus === 'revealed'
                            ? activeChallenge.title
                            : activeChallenge.title}
                    </p>
                  </div>
                  <p className="mt-1 text-[12px] font-semibold leading-snug text-[#2d2b28]">
                    {challengeFeedback}
                  </p>
                </div>
              </CoachSpeechBubble>
            </div>

            {isChallengeSolvedOrRevealed ? (
              <div className="space-y-2.5 rounded-[11px] border border-white/[0.08] bg-[#1f1e1c] p-3">
                {activeChallenge.followUp && (
                  <div>
                    <h3 className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#a9d874]">
                      Typical Continuation
                    </h3>
                    <p className="mt-1 rounded-[7px] bg-[#151412] px-2.5 py-1.5 font-mono text-[11.5px] font-semibold leading-snug text-[#ece8df]">
                      {activeChallenge.followUp}
                    </p>
                  </div>
                )}
                {activeChallenge.avoid && (
                  <div className="flex items-start gap-2 rounded-[8px] border border-[#e5a349]/25 bg-[#2c2215] px-2.5 py-2 text-[11.5px] leading-snug text-[#f2cf94]">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[#f2ab49]" aria-hidden="true" />
                    <span>
                      <strong className="font-extrabold">Avoid:</strong> {activeChallenge.avoid}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 rounded-[11px] border border-white/[0.08] bg-[#1f1e1c] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-[5px] bg-[#3b2a16] px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.04em] text-[#f8d08d]">
                      {activeChallenge.tag}
                    </span>
                    {activeChallenge.rating && (
                      <span className="inline-flex items-center rounded-[5px] bg-[#232b32] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#8bc5e0]">
                        ~{activeChallenge.rating}
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-[5px] bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#d8d3c8]">
                    Move {activeChallenge.moveNumber}
                    {activeChallenge.lastOppSan
                      ? ` · after ${activeChallenge.color === 'white' ? '...' : ''}${activeChallenge.lastOppSan}`
                      : ''}
                  </span>
                </div>
                <div>
                  <h3 className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim">
                    Game Scenario
                  </h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-[#e3dfd7]">
                    {activeChallenge.situation}
                  </p>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-start gap-2.5">
              <CoachAvatar gender={coachGender} size={46} />
              <CoachSpeechBubble className="min-w-0 flex-1">
                {mode === 'learn' && activeStep ? (
                  <div key={`${lesson.id}-l-${learnIndex}`} className="pb-bubble-swap">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex shrink-0 items-center rounded-[4px] bg-[#e7f2dc] px-1.5 py-[2px] font-mono text-[11px] font-extrabold leading-none text-[#2c5611] ring-1 ring-[#6c9c43]/25">
                        {Math.ceil(activeStep.ply / 2)}
                        {activeStep.color === 'white' ? '.' : '...'} {activeStep.san}
                      </span>
                      <span className="truncate text-[12.5px] font-extrabold text-[#1f1e1c]">
                        {activeStep.title}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] font-semibold leading-snug text-[#2d2b28]">
                      {activeStep.explanation}
                    </p>
                  </div>
                ) : (
                  <div
                    key={`${lesson.id}-p-${practiceIndex}-${practiceStatus}`}
                    className={practiceStatus === 'wrong' ? 'pb-shake-x' : 'pb-bubble-swap'}
                  >
                    <p className="text-[12.5px] font-extrabold text-[#1f1e1c]">
                      {practiceStatus === 'wrong'
                        ? 'Not quite — try again'
                        : practiceStatus === 'correct'
                          ? 'Nice move!'
                          : practiceStatus === 'setup'
                            ? 'Opponent replies…'
                            : `Your turn (${lesson.side})`}
                    </p>
                    <p className="mt-0.5 text-[12px] font-semibold leading-snug text-[#2d2b28]">
                      {practiceFeedback}
                    </p>
                  </div>
                )}
              </CoachSpeechBubble>
            </div>

            {/* Interactive move line strip */}
            {mode === 'learn' && (
              <div className="flex flex-wrap gap-1 rounded-[9px] bg-[#1b1a18] p-2">
                {steps.map((s, idx) => {
                  const active = idx === learnIndex;
                  const passed = idx < learnIndex;
                  return (
                    <button
                      key={`${s.san}-${idx}`}
                      type="button"
                      onClick={() => onJumpLearnIndex(idx)}
                      className={`inline-flex items-center gap-0.5 rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                        active
                          ? 'bg-[#81b64c] text-[#142009]'
                          : passed
                            ? 'bg-white/[0.08] text-ink hover:bg-white/[0.14]'
                            : 'text-ink-dim hover:bg-white/[0.06] hover:text-ink-muted'
                      }`}
                    >
                      {s.color === 'white' && (
                        <span className="opacity-70">{Math.ceil(s.ply / 2)}.</span>
                      )}
                      <span>{s.san}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* How to use this opening */}
            <div className="space-y-2.5 rounded-[11px] border border-white/[0.07] bg-[#1f1e1c] p-3">
              <div>
                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#a9d874]">
                  Key Idea
                </h3>
                <p className="mt-1 text-[12px] leading-snug text-[#e2dfd8]">{lesson.keyIdea}</p>
              </div>

              <div className="border-t border-white/[0.07] pt-2.5">
                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim">
                  How to Play It
                </h3>
                <ul className="mt-1.5 space-y-1.5">
                  {lesson.plans.map((plan, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-[11.5px] leading-snug text-ink-muted">
                      <Check size={13} className="mt-0.5 shrink-0 text-[#81b64c]" />
                      <span>{plan}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-start gap-2 rounded-[8px] border border-[#e58f2a]/25 bg-[#2e2619] px-2.5 py-2 text-[11.5px] leading-snug text-[#f2ce96]">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[#e5a349]" />
                <span>
                  <strong className="font-extrabold">Watch out:</strong> {lesson.watchOutFor}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Footer actions */}
      {!(mode === 'practice' && practiceStatus === 'mastered') && !isChallengeDone && (
        <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] px-4 pt-3 pb-[max(1.25rem,var(--pb-safe-bottom,env(safe-area-inset-bottom)))] md:pb-5">
          {mode === 'challenge' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onRetryChallenges}
                  className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-bold"
                >
                  <RotateCcw size={14} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenReview}
                  className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-bold"
                >
                  <GameReviewIcon size={15} />
                  <span>Review</span>
                </button>
              </div>
              {isChallengeSolvedOrRevealed ? (
                <button
                  type="button"
                  onClick={onNextChallenge}
                  className="pb-btn-primary inline-flex h-[48px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[15px] font-black"
                >
                  <span>{isLastChallenge ? 'Finish Challenges' : 'Next Challenge'}</span>
                  <ArrowRight size={17} />
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onHint}
                    className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold"
                  >
                    <HintIcon size={17} />
                    <span>Hint</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRevealChallenge}
                    className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-bold"
                  >
                    <Eye size={16} />
                    <span>Show Answer</span>
                  </button>
                </div>
              )}
            </>
          ) : mode === 'learn' ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={learnIndex <= 0}
                  onClick={() => onJumpLearnIndex(0)}
                  className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold disabled:opacity-35"
                >
                  <RotateCcw size={14} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenExplorerHere}
                  className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
                >
                  <BarChart2 size={14} />
                  <span>Stats</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenReview}
                  className="pb-btn-secondary inline-flex h-10 items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold"
                >
                  <GameReviewIcon size={15} />
                  <span>Review</span>
                </button>
              </div>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                <button
                  type="button"
                  disabled={learnIndex <= 0}
                  onClick={onPrevStep}
                  aria-label="Previous step"
                  className="pb-btn-secondary inline-flex h-[46px] w-[52px] items-center justify-center rounded-[10px] disabled:opacity-35"
                >
                  <ArrowLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={atLastLearnStep ? () => onChangeMode('practice') : onNextStep}
                  className="pb-btn-primary inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[14.5px] font-black"
                >
                  {atLastLearnStep ? (
                    <>
                      <Play size={16} fill="currentColor" />
                      <span>Practice Line</span>
                    </>
                  ) : (
                    <>
                      <span>Next Move</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={onHint}
                disabled={practiceStatus === 'setup' || practiceStatus === 'correct'}
                className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1 rounded-[9px] text-[11.5px] font-bold disabled:opacity-40"
              >
                <HintIcon size={15} />
                <span>Hint</span>
              </button>
              <button
                type="button"
                onClick={onRetryPractice}
                className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1 rounded-[9px] text-[11.5px] font-bold"
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={onOpenExplorerHere}
                className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1 rounded-[9px] text-[11.5px] font-bold"
              >
                <BarChart2 size={14} />
                <span>Stats</span>
              </button>
              <button
                type="button"
                onClick={onOpenReview}
                className="pb-btn-secondary inline-flex h-11 items-center justify-center gap-1 rounded-[9px] text-[11.5px] font-bold"
              >
                <GameReviewIcon size={14} />
                <span>Review</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
