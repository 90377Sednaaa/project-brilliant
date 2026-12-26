'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BOT_ROSTER,
  BOT_TIERS,
  getBotBestStars,
  getBotTierStarSummary,
  getTotalBotStars,
  type BotAssistMode,
  type BotProfile,
  type BotStatsMap,
  type BotTierId,
} from '@project-brilliant/chess-core';
import { ChevronDown, Crown } from 'lucide-react';
import type { PlayMode } from '@/lib/storage';
import { BotAvatar } from './BotAvatar';
import { BotStars } from './BotStars';
import { PlayGlyphIcon, StarGlyphIcon } from './NavIcons';
import { TimeControlIcon, type TimeControlPreset } from './TimeControlIcons';
import { TimeControlTrigger } from './TimeControlPicker';

interface BotPickerPanelProps {
  playMode: PlayMode;
  onChangePlayMode: (mode: PlayMode) => void;
  selectedBot: BotProfile;
  onSelectBot: (botId: string) => void;
  playAs: 'white' | 'random' | 'black';
  onChangePlayAs: (color: 'white' | 'random' | 'black') => void;
  assistMode: BotAssistMode;
  onChangeAssistMode: (mode: BotAssistMode) => void;
  botStats: BotStatsMap;
  timeControl: TimeControlPreset;
  onOpenTimePicker: () => void;
  onStartMatch: () => void;
  /** `mobile` renders a decluttered phone layout inside the app shell that prioritizes the bot grid. */
  variant?: 'default' | 'mobile';
}

const STYLE_LABELS: Record<BotProfile['style'], string> = {
  casual: 'Casual',
  solid: 'Solid',
  aggressive: 'Aggressive',
  positional: 'Positional',
  tactical: 'Tactical',
  unrelenting: 'Maximum',
};

const TIER_SHORT_LABELS: Record<BotTierId, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  master: 'Master',
  engine: 'Engine',
};

// Spelled-out tier names where there is room; compact on narrow phone tab bars.
const TIER_COMPACT_LABELS: Record<BotTierId, string> = {
  beginner: 'Beg.',
  intermediate: 'Inter.',
  advanced: 'Adv.',
  master: 'Master',
  engine: 'Engine',
};

export function BotPickerPanel({
  playMode,
  onChangePlayMode,
  selectedBot,
  onSelectBot,
  playAs,
  onChangePlayAs,
  assistMode,
  onChangeAssistMode,
  botStats,
  timeControl,
  onOpenTimePicker,
  onStartMatch,
  variant = 'default',
}: BotPickerPanelProps) {
  const [activeTier, setActiveTier] = useState<BotTierId>(selectedBot.tier);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveTier(selectedBot.tier);
  }, [selectedBot.tier]);

  useEffect(() => {
    setDetailsOpen(false);
  }, [selectedBot.id]);

  useEffect(() => {
    if (gridScrollRef.current) {
      gridScrollRef.current.scrollTop = 0;
    }
  }, [activeTier]);

  const selectedRecord = botStats[selectedBot.id];
  const selectedStars = getBotBestStars(selectedRecord);
  const selectedTotalGames = selectedRecord
    ? selectedRecord.wins + selectedRecord.losses + selectedRecord.draws
    : 0;
  const totalSummary = getTotalBotStars(botStats);
  const activeTierMeta = BOT_TIERS.find((t) => t.id === activeTier) ?? BOT_TIERS[0]!;
  const tierBots = BOT_ROSTER.filter((b) => b.tier === activeTier);

  if (variant === 'mobile') {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Slim mode switch + star counter on one row */}
        <div className="flex shrink-0 items-center gap-2 px-3 pt-2 pb-1.5">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-[9px] bg-[#1e1d1a] p-0.5">
            <button
              type="button"
              onClick={() => onChangePlayMode('bots')}
              aria-pressed={playMode === 'bots'}
              className={`h-8 rounded-[7px] px-2 text-[12px] font-bold transition-colors ${
                playMode === 'bots' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted active:bg-white/[0.04]'
              }`}
            >
              Play Bots
            </button>
            <button
              type="button"
              onClick={() => onChangePlayMode('local')}
              aria-pressed={playMode === 'local'}
              className={`h-8 rounded-[7px] px-2 text-[12px] font-bold transition-colors ${
                playMode === 'local' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted active:bg-white/[0.04]'
              }`}
            >
              Pass &amp; Play
            </button>
          </div>
          <span
            title={`${totalSummary.beaten}/${totalSummary.total} bots beaten`}
            aria-label={`${totalSummary.earned} of ${totalSummary.max} bot stars earned, ${totalSummary.beaten} of ${totalSummary.total} bots beaten`}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[9px] bg-[#1e1d1a] px-2.5 font-mono text-[11px] font-bold tabular-nums text-[#f2c230]"
          >
            <StarGlyphIcon size={13} />
            <span>
              {totalSummary.earned}/{totalSummary.max}
            </span>
          </span>
        </div>

        {/* Single-line tier tabs */}
        <div className="shrink-0 px-3 py-1">
          <div role="tablist" aria-label="Bot tiers" className="grid grid-cols-5 gap-1">
            {BOT_TIERS.map((tier) => {
              const summary = getBotTierStarSummary(tier.id, botStats);
              const active = activeTier === tier.id;
              return (
                <button
                  key={tier.id}
                  id={`bot-tier-tab-${tier.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`bot-tier-panel-${tier.id}`}
                  aria-label={`${tier.label} (${summary.earned}/${summary.max} stars, ELO ${tier.eloRange})`}
                  onClick={() => setActiveTier(tier.id)}
                  className={`flex h-9 items-center justify-center rounded-[8px] px-1 text-[11px] font-extrabold leading-none transition-colors ${
                    active
                      ? 'bg-[#3b3833] text-ink'
                      : 'text-ink-muted active:bg-white/[0.04] hover:text-ink'
                  }`}
                >
                  {TIER_COMPACT_LABELS[tier.id]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bot avatar grid — takes all freed space */}
        <div
          ref={gridScrollRef}
          id={`bot-tier-panel-${activeTier}`}
          role="tabpanel"
          aria-labelledby={`bot-tier-tab-${activeTier}`}
          className="pb-scroll min-h-0 flex-1 overflow-y-auto px-3 py-1.5"
        >
          <div key={activeTier} className="pb-mobile-bot-grid">
            {tierBots.map((bot) => {
              const selected = bot.id === selectedBot.id;
              const rec = botStats[bot.id];
              const stars = getBotBestStars(rec);
              const beaten = stars > 0;
              return (
                <button
                  key={bot.id}
                  type="button"
                  onClick={() => onSelectBot(bot.id)}
                  aria-pressed={selected}
                  aria-label={`${bot.name}, rating ${bot.rating}${beaten ? `, ${stars} of 3 stars` : ''}`}
                  title={`${bot.name} (${bot.rating}) — ${bot.tagline}`}
                  className="group flex flex-col items-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27c6bb] rounded-[8px]"
                >
                  <div
                    className={`relative aspect-square w-full overflow-visible rounded-[9px] border-2 transition-transform duration-150 active:scale-[0.97] ${
                      selected
                        ? 'border-[#81b64c] bg-[#2a3323]'
                        : 'border-white/[0.08] bg-[#1f1e1b]'
                    }`}
                  >
                    <BotAvatar bot={bot} size={56} className="!h-full !w-full rounded-[7px]" />
                    {beaten && (
                      <span className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-[#1c1b19] px-1 py-[1px] ring-1 ring-white/10">
                        <BotStars
                          stars={stars}
                          size={9}
                          variant={rec?.beatenChallenge ? 'crown' : 'star'}
                        />
                      </span>
                    )}
                  </div>
                  <span
                    className={`mt-1.5 w-full truncate text-[11px] font-bold leading-tight ${
                      selected ? 'text-[#a9d874]' : 'text-ink-muted'
                    }`}
                  >
                    {bot.name}
                  </span>
                  <span className="font-mono text-[9.5px] font-semibold leading-tight tabular-nums text-ink-dim">
                    {bot.rating}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact pinned footer: selected-bot summary (+ expandable bio/banter), options, Play */}
        <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {detailsOpen && (
            <div className="space-y-2 rounded-[10px] border border-white/8 bg-[#282624] p-2.5">
              <p className="text-[12px] leading-snug text-ink-muted">{selectedBot.bio}</p>
              <div className="rounded-[8px] bg-[#f4f2ee] px-2.5 py-1.5 text-[11.5px] font-semibold leading-snug text-[#24221f]">
                {selectedBot.banter.greeting[0]}
              </div>
              {selectedTotalGames > 0 && selectedRecord && (
                <div className="flex items-center justify-between font-mono text-[11px] font-bold tabular-nums text-ink-muted">
                  <span>Your record vs {selectedBot.name}</span>
                  <span>
                    <span className="text-[#a9d874]">{selectedRecord.wins}W</span> · {selectedRecord.draws}D ·{' '}
                    <span className="text-[#e07975]">{selectedRecord.losses}L</span>
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Selected bot compact strip */}
          <div className="flex items-center gap-2.5 rounded-[10px] border border-white/8 bg-[#2b2926] px-2.5 py-1.5">
            <div className="relative shrink-0">
              <BotAvatar
                bot={selectedBot}
                size={40}
                className="rounded-[8px] border-2 border-[#81b64c]"
              />
              {selectedRecord?.beatenChallenge && (
                <span
                  title="Beaten in Challenge mode"
                  className="absolute -right-1.5 -top-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#22211f] bg-[#f2c230] text-[#22211f]"
                >
                  <Crown size={9} strokeWidth={2.5} />
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[14px] font-extrabold leading-tight text-ink">{selectedBot.name}</span>
                <span className="rounded-[4px] bg-white/[0.08] px-1.5 py-[1px] font-mono text-[10px] font-bold tabular-nums text-ink-muted">
                  {selectedBot.rating}
                </span>
                <span className="rounded-[4px] bg-[#2e3528] px-1.5 py-[1px] text-[10px] font-bold text-[#a9d874]">
                  {STYLE_LABELS[selectedBot.style]}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <BotStars
                  stars={selectedStars}
                  size={11}
                  variant={selectedRecord?.beatenChallenge ? 'crown' : 'star'}
                />
                <span className="truncate text-[11px] font-medium text-ink-muted">
                  {selectedBot.tagline}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              aria-expanded={detailsOpen}
              aria-label={detailsOpen ? `Hide ${selectedBot.name} details` : `About ${selectedBot.name}`}
              title={`About ${selectedBot.name}`}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-ink-muted active:bg-white/[0.06]"
            >
              <ChevronDown
                size={18}
                className={`transition-transform duration-200 ${detailsOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Time control + Assist mode on one compact row */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenTimePicker}
              aria-label={`Time control: ${timeControl.label} (${timeControl.category}). Tap to change`}
              className="flex h-9 w-[122px] shrink-0 items-center justify-between gap-1.5 rounded-[9px] border border-white/10 bg-[#2e2c29] px-2.5 text-ink active:bg-[#383531]"
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <TimeControlIcon
                  category={timeControl.category}
                  unlimited={timeControl.unlimited}
                  size={18}
                  className="shrink-0"
                />
                <span className="truncate text-[12px] font-extrabold tracking-[-0.01em]">
                  {timeControl.label}
                </span>
              </span>
              <ChevronDown size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
            </button>

            <div
              role="group"
              aria-label="Assist mode"
              className="grid h-9 flex-1 grid-cols-2 gap-1 rounded-[9px] bg-[#191816] p-0.5"
            >
              <button
                type="button"
                onClick={() => onChangeAssistMode('friendly')}
                aria-pressed={assistMode === 'friendly'}
                title="Friendly mode: eval bar and hints enabled"
                className={`rounded-[7px] px-2 text-[12px] font-bold transition-colors ${
                  assistMode === 'friendly' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
                }`}
              >
                Friendly
              </button>
              <button
                type="button"
                onClick={() => onChangeAssistMode('challenge')}
                aria-pressed={assistMode === 'challenge'}
                title="Challenge mode: no eval or hints"
                className={`rounded-[7px] px-2 text-[12px] font-bold transition-colors ${
                  assistMode === 'challenge' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
                }`}
              >
                Challenge
              </button>
            </div>
          </div>

          {/* Play as color — roomy full-width segmented row */}
          <div
            role="group"
            aria-label="Play as color"
            className="grid h-9 grid-cols-3 gap-1 rounded-[9px] bg-[#191816] p-0.5"
          >
            {(['white', 'random', 'black'] as const).map((choice) => {
              const active = playAs === choice;
              const label = choice === 'white' ? 'White' : choice === 'random' ? 'Random' : 'Black';
              return (
                <button
                  key={choice}
                  type="button"
                  onClick={() => onChangePlayAs(choice)}
                  aria-pressed={active}
                  className={`rounded-[7px] px-2 text-[12px] font-bold transition-colors ${
                    active ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Full-width Play CTA */}
          <button
            type="button"
            onClick={onStartMatch}
            className="pb-btn-primary inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[11px] px-4 text-[15.5px] font-extrabold tracking-[-0.01em]"
          >
            <PlayGlyphIcon size={20} className="shrink-0" />
            <span className="truncate">Play {selectedBot.name}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Mode switch + total stars counter */}
      <div className="shrink-0 space-y-2 border-b border-white/8 px-4 py-2.5">
        <div className="grid grid-cols-2 gap-1 rounded-[9px] bg-[#1e1d1a] p-1">
          <button
            type="button"
            onClick={() => onChangePlayMode('bots')}
            aria-pressed={playMode === 'bots'}
            className={`rounded-[7px] px-2.5 py-1.5 text-[12.5px] font-bold transition-colors ${
              playMode === 'bots'
                ? 'bg-[#3b3833] text-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Play Bots
          </button>
          <button
            type="button"
            onClick={() => onChangePlayMode('local')}
            aria-pressed={playMode === 'local'}
            className={`rounded-[7px] px-2.5 py-1.5 text-[12.5px] font-bold transition-colors ${
              playMode === 'local'
                ? 'bg-[#3b3833] text-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            Pass &amp; Play
          </button>
        </div>
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-bold text-ink-dim">
            {totalSummary.beaten}/{totalSummary.total} bots beaten
          </span>
          <span className="inline-flex items-center gap-1 rounded-[5px] bg-[#1e1d1a] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#f2c230]">
            <StarGlyphIcon size={12} />
            <span>
              {totalSummary.earned}/{totalSummary.max}
            </span>
          </span>
        </div>
      </div>

      {/* Selected Bot hero card (Chess.com-inspired focal portrait + banter) */}
      <div className="shrink-0 border-b border-white/8 px-4 py-3">
        <div key={selectedBot.id} className="pb-hero-swap">
          <div className="flex items-start gap-3">
            <div className="relative shrink-0">
              <BotAvatar
                bot={selectedBot}
                size={72}
                className="rounded-[10px] border-2 border-[#81b64c]"
              />
              {selectedRecord?.beatenChallenge && (
                <span
                  title="Beaten in Challenge mode"
                  className="absolute -right-1.5 -top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#22211f] bg-[#f2c230] text-[#22211f]"
                >
                  <Crown size={11} strokeWidth={2.5} />
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-[16.5px] font-extrabold leading-tight text-ink">
                  {selectedBot.name}
                </h2>
                <span className="rounded-[5px] bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-ink-muted">
                  {selectedBot.rating}
                </span>
                <span className="rounded-[5px] bg-[#2e3528] px-1.5 py-0.5 text-[10.5px] font-bold text-[#a9d874]">
                  {STYLE_LABELS[selectedBot.style]}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-ink-muted">
                {selectedBot.bio}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <BotStars
                  stars={selectedStars}
                  size={14}
                  variant={selectedRecord?.beatenChallenge ? 'crown' : 'star'}
                />
                {selectedTotalGames > 0 && selectedRecord && (
                  <div className="inline-flex items-center gap-1.5 rounded-[5px] bg-[#1e1d1a] px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-ink-muted">
                    <span className="text-[#a9d874]">{selectedRecord.wins}W</span>
                    <span>{selectedRecord.draws}D</span>
                    <span className="text-[#e07975]">{selectedRecord.losses}L</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="mt-2.5 rounded-[10px] border border-white/10 bg-[#f4f2ee] px-3 py-2 text-[#24221f]">
            <p className="line-clamp-2 text-[12px] font-semibold leading-snug">
              {selectedBot.banter.greeting[0]}
            </p>
          </div>
        </div>
      </div>

      {/* 5-tier tab bar */}
      <div className="shrink-0 border-b border-white/8 bg-[#22211f] px-4 py-2">
        <div role="tablist" aria-label="Bot tiers" className="grid grid-cols-5 gap-1">
          {BOT_TIERS.map((tier) => {
            const summary = getBotTierStarSummary(tier.id, botStats);
            const active = activeTier === tier.id;
            return (
              <button
                key={tier.id}
                id={`bot-tier-tab-${tier.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`bot-tier-panel-${tier.id}`}
                aria-label={`${tier.label} (${summary.earned}/${summary.max} stars)`}
                onClick={() => setActiveTier(tier.id)}
                className={`flex flex-col items-center rounded-[7px] px-1 py-1.5 transition-colors ${
                  active
                    ? 'bg-[#3b3833] text-ink'
                    : 'text-ink-muted hover:bg-white/[0.04] hover:text-ink'
                }`}
              >
                <span className="w-full truncate text-center text-[10.5px] font-extrabold leading-tight sm:text-[11px]">
                  <span className="sm:hidden">{TIER_COMPACT_LABELS[tier.id]}</span>
                  <span className="hidden sm:inline">{TIER_SHORT_LABELS[tier.id]}</span>
                </span>
                <span className="mt-0.5 font-mono text-[9.5px] font-bold tabular-nums text-[#f2c230]">
                  {summary.earned}/{summary.max}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active tier 5-column visual avatar grid (10 bots) */}
      <div
        ref={gridScrollRef}
        id={`bot-tier-panel-${activeTier}`}
        role="tabpanel"
        aria-labelledby={`bot-tier-tab-${activeTier}`}
        className="pb-scroll min-h-0 flex-1 overflow-y-auto px-4 py-2.5"
      >
        <div className="mb-2 flex items-center justify-between px-0.5">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim">
            {activeTierMeta.label}
          </span>
          <span className="font-mono text-[10.5px] font-semibold tabular-nums text-ink-dim">
            {activeTierMeta.eloRange} · {tierBots.length} bots
          </span>
        </div>

        <div key={activeTier} className="grid grid-cols-4 gap-2 sm:grid-cols-5">
          {tierBots.map((bot, idx) => {
            const selected = bot.id === selectedBot.id;
            const rec = botStats[bot.id];
            const stars = getBotBestStars(rec);
            const beaten = stars > 0;
            return (
              <button
                key={bot.id}
                type="button"
                onClick={() => onSelectBot(bot.id)}
                aria-pressed={selected}
                aria-label={`${bot.name}, rating ${bot.rating}${beaten ? `, ${stars} of 3 stars` : ''}`}
                title={`${bot.name} (${bot.rating}) — ${bot.tagline}`}
                style={{ animationDelay: `${idx * 24}ms` }}
                className="pb-bot-tile pb-press group flex flex-col items-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27c6bb]"
              >
                <div
                  className={`relative aspect-square w-full overflow-visible rounded-[8px] border-2 transition-transform duration-150 group-hover:-translate-y-0.5 ${
                    selected
                      ? 'border-[#81b64c] bg-[#2a3323]'
                      : 'border-white/[0.08] bg-[#1f1e1b] group-hover:border-white/25'
                  }`}
                >
                  <BotAvatar
                    bot={bot}
                    size={56}
                    className="!h-full !w-full rounded-[6px]"
                  />
                  {beaten && (
                    <span className="pointer-events-none absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-[#1c1b19] px-1 py-[1px] ring-1 ring-white/10">
                      <BotStars
                        stars={stars}
                        size={9}
                        variant={rec?.beatenChallenge ? 'crown' : 'star'}
                      />
                    </span>
                  )}
                </div>
                <span
                  className={`mt-2.5 w-full truncate text-[11px] font-bold leading-tight ${
                    selected ? 'text-[#a9d874]' : 'text-ink-muted group-hover:text-ink'
                  }`}
                >
                  {bot.name}
                </span>
                <span className="font-mono text-[9.5px] font-semibold tabular-nums text-ink-dim">
                  {bot.rating}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pinned setup footer: Play as + Mode + Play CTA */}
      <div className="shrink-0 space-y-2.5 border-t border-white/8 bg-[#22211f] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-[62px_minmax(0,1fr)] items-center gap-2">
          <span className="text-[11.5px] font-bold text-ink-muted">Play as</span>
          <div className="grid grid-cols-3 gap-1 rounded-[8px] bg-[#191816] p-0.5">
            {(['white', 'random', 'black'] as const).map((choice) => {
              const active = playAs === choice;
              return (
                <button
                  key={choice}
                  type="button"
                  onClick={() => onChangePlayAs(choice)}
                  aria-pressed={active}
                  className={`rounded-[6px] py-1 text-[12px] font-bold capitalize transition-colors ${
                    active ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {choice}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-[62px_minmax(0,1fr)] items-center gap-2">
          <span className="text-[11.5px] font-bold text-ink-muted">Mode</span>
          <div className="grid grid-cols-2 gap-1 rounded-[8px] bg-[#191816] p-0.5">
            <button
              type="button"
              onClick={() => onChangeAssistMode('friendly')}
              aria-pressed={assistMode === 'friendly'}
              className={`rounded-[6px] px-2 py-1 text-center transition-colors ${
                assistMode === 'friendly' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span className="block text-[12px] font-bold leading-tight">Friendly</span>
              <span className="block text-[10px] font-medium text-ink-dim">Eval &amp; hints</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeAssistMode('challenge')}
              aria-pressed={assistMode === 'challenge'}
              className={`rounded-[6px] px-2 py-1 text-center transition-colors ${
                assistMode === 'challenge' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span className="block text-[12px] font-bold leading-tight">Challenge</span>
              <span className="block text-[10px] font-medium text-ink-dim">No help</span>
            </button>
          </div>
        </div>

        <TimeControlTrigger selected={timeControl} onClick={onOpenTimePicker} />

        <button
          type="button"
          onClick={onStartMatch}
          className="pb-btn-primary inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-[12px] px-5 py-3.5 text-[17.5px] font-black tracking-[-0.015em]"
        >
          <PlayGlyphIcon size={24} />
          <span>Play {selectedBot.name}</span>
        </button>
        {playAs === 'white' && (
          <p className="hidden text-center text-[11.5px] font-semibold text-ink-dim md:block">
            Or move any White piece on the board to start right away
          </p>
        )}
      </div>
    </div>
  );
}
