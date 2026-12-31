'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BOT_ROSTER,
  BOT_TIERS,
  getBotBestStars,
  getBotTierStarSummary,
  getPieceAssetUrl,
  getTotalBotStars,
  parseFenGame,
  type BotAssistMode,
  type BotProfile,
  type BotStatsMap,
  type BotTierId,
  type PieceSetId,
} from '@project-brilliant/chess-core';
import { Check, ChevronDown, Crown, SlidersHorizontal } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import type { PlayMode } from '@/lib/storage';
import { BotAvatar } from './BotAvatar';
import { BotStars } from './BotStars';
import { CoachSpeechBubble } from './CoachSpeechBubble';
import { PlayGlyphIcon, StarGlyphIcon } from './NavIcons';
import {
  TIME_CONTROL_CATEGORIES,
  TIME_CONTROL_PRESETS,
  TimeControlIcon,
  type TimeControlPreset,
} from './TimeControlIcons';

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
  onSelectTimeControl?: (preset: TimeControlPreset) => void;
  onOpenTimePicker: () => void;
  onStartMatch: () => void;
  /** Sync assistMode label without bulk-overwriting individual assist toggles. */
  onSyncAssistMode?: (mode: 'friendly' | 'challenge') => void;
  /** Desktop: granular game toggles shown inside the Options panel. */
  botChatEnabled?: boolean;
  onChangeBotChatEnabled?: (enabled: boolean) => void;
  showEvalBar?: boolean;
  onChangeShowEvalBar?: (enabled: boolean) => void;
  allowHints?: boolean;
  onChangeAllowHints?: (enabled: boolean) => void;
  allowUndo?: boolean;
  onChangeAllowUndo?: (enabled: boolean) => void;
  /** Desktop: optional starting position (Standard vs Custom FEN). */
  customFen?: string;
  onChangeCustomFen?: (fen: string) => void;
  /** Piece set used for White / Random / Black king icons. */
  pieceSetId?: PieceSetId;
  /** Desktop: paused active bot game that can be resumed via Continue. */
  hasPausedGame?: boolean;
  pausedBotName?: string;
  onContinueGame?: () => void;
  onDiscardPausedGame?: () => void;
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

const TIER_COMPACT_LABELS: Record<BotTierId, string> = {
  beginner: 'Beg.',
  intermediate: 'Inter.',
  advanced: 'Adv.',
  master: 'Master',
  engine: 'Engine',
};

/** King icons for White / Random / Black — chess pieces on white/black tiles + split `?` tile. */
function ColorKingIcon({
  variant,
  pieceSetId,
}: {
  variant: 'white' | 'random' | 'black';
  pieceSetId: PieceSetId;
}) {
  if (variant === 'random') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-full w-full items-center justify-center rounded-[7px] bg-[#3b3833] text-[15px] font-black leading-none text-ink"
      >
        ?
      </span>
    );
  }

  const src = getPieceAssetUrl(pieceSetId, variant === 'white' ? 'wK' : 'bK');
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className="h-[27px] w-[27px] shrink-0 object-contain"
    />
  );
}

/** Accessible flat pill toggle matching Project Brilliant's dark studio palette. */
function OptionToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-3 rounded-[9px] px-1 py-2 text-left transition-colors duration-200 hover:bg-white/[0.04]"
    >
      <div className="min-w-0">
        <span className="block text-[13px] font-bold leading-tight text-ink">{label}</span>
        {description && (
          <span className="mt-0.5 block text-[11px] font-medium leading-tight text-ink-dim">
            {description}
          </span>
        )}
      </div>
      <span
        aria-hidden="true"
        data-checked={checked}
        className="pb-toggle shrink-0"
      />
    </button>
  );
}

export function BotPickerPanel({
  playMode,
  onChangePlayMode,
  selectedBot,
  onSelectBot,
  playAs,
  onChangePlayAs,
  assistMode,
  onChangeAssistMode,
  onSyncAssistMode,
  botStats,
  timeControl,
  onSelectTimeControl,
  onOpenTimePicker,
  onStartMatch,
  botChatEnabled = true,
  onChangeBotChatEnabled,
  showEvalBar = true,
  onChangeShowEvalBar,
  allowHints = true,
  onChangeAllowHints,
  allowUndo = true,
  onChangeAllowUndo,
  customFen = '',
  onChangeCustomFen,
  pieceSetId = 'brilliant-hd',
  hasPausedGame = false,
  pausedBotName,
  onContinueGame,
  onDiscardPausedGame,
  variant = 'default',
}: BotPickerPanelProps) {
  const [activeTier, setActiveTier] = useState<BotTierId>(selectedBot.tier);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [mobileAdvancedOpen, setMobileAdvancedOpen] = useState(false);
  const [setupMode, setSetupMode] = useState(!hasPausedGame);
  const [positionMode, setPositionMode] = useState<'standard' | 'custom'>(
    customFen.trim() ? 'custom' : 'standard'
  );
  const [positionMenuOpen, setPositionMenuOpen] = useState(false);
  const [fenDraft, setFenDraft] = useState(customFen);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const optionsScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveTier(selectedBot.tier);
  }, [selectedBot.tier]);

  useEffect(() => {
    setDetailsOpen(false);
  }, [selectedBot.id]);

  useEffect(() => {
    setSetupMode(!hasPausedGame);
    if (hasPausedGame) setOptionsOpen(false);
  }, [hasPausedGame]);

  useEffect(() => {
    if (gridScrollRef.current) {
      gridScrollRef.current.scrollTop = 0;
    }
  }, [activeTier]);

  useEffect(() => {
    if (optionsOpen && optionsScrollRef.current) {
      optionsScrollRef.current.scrollTop = 0;
    }
  }, [optionsOpen]);

  const toggleOptions = () => setOptionsOpen((open) => !open);

  const fenValidation = useMemo(() => {
    const trimmed = fenDraft.trim();
    if (!trimmed) return { valid: false, error: 'Paste a valid FEN string' };
    try {
      parseFenGame(trimmed);
      return { valid: true, error: null };
    } catch {
      return { valid: false, error: 'Invalid FEN position' };
    }
  }, [fenDraft]);

  const selectedRecord = botStats[selectedBot.id];
  const selectedStars = getBotBestStars(selectedRecord);
  const selectedTotalGames = selectedRecord
    ? selectedRecord.wins + selectedRecord.losses + selectedRecord.draws
    : 0;
  const totalSummary = getTotalBotStars(botStats);
  const tierBots = BOT_ROSTER.filter((b) => b.tier === activeTier);
  const isLandingPaused = hasPausedGame && !setupMode;
  const isChallengeActive = !showEvalBar && !allowHints && !allowUndo;
  const unlimitedPreset =
    TIME_CONTROL_PRESETS.find((t) => t.unlimited) ?? TIME_CONTROL_PRESETS[TIME_CONTROL_PRESETS.length - 1]!;
  const timerCategories = TIME_CONTROL_CATEGORIES.map((cat) => ({
    ...cat,
    presets: TIME_CONTROL_PRESETS.filter((p) => p.category === cat.id && !p.unlimited),
  })).filter((c) => c.presets.length > 0);

  if (variant === 'mobile') {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Slim mode switch + star counter on one row */}
        <div className="flex shrink-0 items-center gap-2 px-3 pt-2 pb-1.5">
          <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-[9px] bg-[#1e1d1a] p-0.5">
            {([
              { id: 'bots', label: 'Bots' },
              { id: 'friend', label: 'Friend' },
              { id: 'local', label: 'Local' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onChangePlayMode(item.id);
                }}
                aria-pressed={playMode === item.id}
                className={`min-h-[44px] rounded-[7px] px-1.5 text-[11.5px] font-bold transition-colors ${
                  playMode === item.id ? 'bg-[#3b3833] text-ink' : 'text-ink-muted active:bg-white/[0.04]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span
            title={`${totalSummary.beaten}/${totalSummary.total} bots beaten`}
            aria-label={`${totalSummary.earned} of ${totalSummary.max} bot stars earned, ${totalSummary.beaten} of ${totalSummary.total} bots beaten`}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-[9px] bg-[#1e1d1a] px-2.5 font-mono text-[11px] font-bold tabular-nums text-[#f2c230]"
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
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTier(tier.id);
                  }}
                  className={`flex min-h-[44px] items-center justify-center rounded-[8px] px-1 text-[11px] font-extrabold leading-none transition-colors ${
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
                  onClick={() => {
                    triggerHaptic('light');
                    onSelectBot(bot.id);
                  }}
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
                  <span className="font-mono text-[11px] font-semibold leading-tight tabular-nums text-ink-dim">
                    {bot.rating}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact pinned footer: selected-bot summary (+ expandable bio/banter), options, Play / Resume */}
        <div className="shrink-0 space-y-1.5 border-t border-white/8 bg-[#22211f] px-3 pt-1.5 pb-[max(0.5rem,var(--pb-safe-bottom,env(safe-area-inset-bottom)))] [contain:layout_style]">
          {detailsOpen && (
            <div className="space-y-1.5 rounded-[10px] border border-white/8 bg-[#282624] p-2">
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
          <div className="flex items-center gap-2 rounded-[10px] border border-white/8 bg-[#2b2926] px-2 py-1">
            <div className="relative shrink-0">
              <BotAvatar
                bot={selectedBot}
                size={36}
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
                <span className="text-[13.5px] font-extrabold leading-tight text-ink">{selectedBot.name}</span>
                <span className="rounded-[4px] bg-white/[0.08] px-1.5 py-[1px] font-mono text-[11px] font-bold tabular-nums text-ink-muted">
                  {selectedBot.rating}
                </span>
                <span className="rounded-[4px] bg-[#2e3528] px-1.5 py-[1px] text-[11px] font-bold text-[#a9d874]">
                  {STYLE_LABELS[selectedBot.style]}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <BotStars
                  stars={selectedStars}
                  size={10}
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
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-ink-muted active:bg-white/[0.06]"
            >
              <ChevronDown
                size={18}
                className={`transition-transform duration-200 ${detailsOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {isLandingPaused ? (
            <div className="space-y-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onContinueGame?.()}
                className="pb-btn-primary inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[11px] px-4 text-[15.5px] font-extrabold tracking-[-0.01em]"
              >
                <PlayGlyphIcon size={20} className="shrink-0" />
                <span className="truncate">Continue{pausedBotName ? ` vs ${pausedBotName}` : ''}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onDiscardPausedGame?.();
                  setSetupMode(true);
                }}
                className="flex min-h-[44px] w-full items-center justify-center rounded-[10px] bg-[#363430] px-4 text-[14px] font-extrabold text-ink active:bg-[#2f2d29]"
              >
                New Game
              </button>
            </div>
          ) : (
            <>
              {/* Time control + Assist mode on one compact row */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenTimePicker}
                  aria-label={`Time control: ${timeControl.label} (${timeControl.category}). Tap to change`}
                  className="flex min-h-[44px] w-[122px] shrink-0 items-center justify-between gap-1.5 rounded-[9px] border border-white/10 bg-[#2e2c29] px-2.5 text-ink active:bg-[#383531]"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <TimeControlIcon
                      category={timeControl.category}
                      unlimited={timeControl.unlimited}
                      size={17}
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
                  className="grid min-h-[44px] flex-1 grid-cols-2 gap-1 rounded-[9px] bg-[#191816] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => onChangeAssistMode('friendly')}
                    aria-pressed={assistMode === 'friendly'}
                    title="Friendly mode: eval bar, hints, and undo enabled"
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
                    title="Challenge mode: no eval, hints, or undo"
                    className={`rounded-[7px] px-2 text-[12px] font-bold transition-colors ${
                      assistMode === 'challenge' ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
                    }`}
                  >
                    Challenge
                  </button>
                </div>
              </div>

              {/* Play as color + collapsible Assist & Custom FEN disclosure */}
              <div className="flex items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Play as color"
                  className="grid min-h-[44px] flex-1 grid-cols-3 gap-0.5 rounded-[9px] bg-[#191816] p-0.5"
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
                        className={`rounded-[7px] px-1.5 text-[11.5px] font-bold transition-colors ${
                          active ? 'bg-[#3b3833] text-ink' : 'text-ink-muted'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setMobileAdvancedOpen((v) => !v)}
                  aria-expanded={mobileAdvancedOpen}
                  aria-controls="mobile-bot-advanced"
                  className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[9px] border px-2.5 text-[11.5px] font-bold transition-colors ${
                    mobileAdvancedOpen || (positionMode === 'custom' && !!fenDraft.trim())
                      ? 'border-[#81b64c]/60 bg-[#2d3426] text-ink'
                      : 'border-white/10 bg-[#2e2c29] text-ink-muted active:bg-[#383531]'
                  }`}
                >
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span>Assist &amp; FEN</span>
                </button>
              </div>

              {mobileAdvancedOpen && (
                <div
                  id="mobile-bot-advanced"
                  className="pb-scroll max-h-[28dvh] space-y-2 overflow-y-auto rounded-[10px] border border-white/8 bg-[#282624] p-2.5"
                >
                  <div className="space-y-0.5">
                    <OptionToggle
                      label="Bot Chat"
                      checked={botChatEnabled}
                      onChange={(next) => onChangeBotChatEnabled?.(next)}
                    />
                    <OptionToggle
                      label="Evaluation Bar"
                      checked={showEvalBar}
                      onChange={(next) => {
                        onChangeShowEvalBar?.(next);
                        (onSyncAssistMode ?? onChangeAssistMode)(!next && !allowHints && !allowUndo ? 'challenge' : 'friendly');
                      }}
                    />
                    <OptionToggle
                      label="Allow Hints"
                      checked={allowHints}
                      onChange={(next) => {
                        onChangeAllowHints?.(next);
                        (onSyncAssistMode ?? onChangeAssistMode)(!showEvalBar && !next && !allowUndo ? 'challenge' : 'friendly');
                      }}
                    />
                    <OptionToggle
                      label="Allow Undo"
                      checked={allowUndo}
                      onChange={(next) => {
                        onChangeAllowUndo?.(next);
                        (onSyncAssistMode ?? onChangeAssistMode)(!showEvalBar && !allowHints && !next ? 'challenge' : 'friendly');
                      }}
                    />
                  </div>
                  <div className="space-y-1.5 border-t border-white/8 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="mobile-bot-custom-fen" className="text-[11px] font-bold text-ink-muted">
                        Custom Starting FEN
                      </label>
                      {fenDraft.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setPositionMode('standard');
                            setFenDraft('');
                            onChangeCustomFen?.('');
                          }}
                          className="text-[11px] font-bold text-[#a9d874]"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      id="mobile-bot-custom-fen"
                      type="text"
                      value={fenDraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFenDraft(val);
                        if (!val.trim()) {
                          setPositionMode('standard');
                          onChangeCustomFen?.('');
                          return;
                        }
                        setPositionMode('custom');
                        try {
                          parseFenGame(val.trim());
                          onChangeCustomFen?.(val.trim());
                        } catch {
                          // wait until valid before updating live board preview
                        }
                      }}
                      placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                      className="w-full rounded-[7px] border border-white/10 bg-[#1e1d1a] px-2.5 py-2 font-mono text-[16px] text-ink placeholder:text-ink-dim focus:border-[#81b64c] focus:outline-none"
                    />
                    {fenDraft.trim() && (
                      <p
                        className={`text-[11px] font-semibold ${
                          fenValidation.valid ? 'text-[#a9d874]' : 'text-[#e07975]'
                        }`}
                      >
                        {fenValidation.valid ? 'Valid position ready to play' : fenValidation.error}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Full-width Play CTA */}
              <button
                type="button"
                onClick={onStartMatch}
                disabled={positionMode === 'custom' && !!fenDraft.trim() && !fenValidation.valid}
                className="pb-btn-primary inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[11px] px-4 text-[15.5px] font-extrabold tracking-[-0.01em] disabled:opacity-45"
              >
                <PlayGlyphIcon size={20} className="shrink-0" />
                <span className="truncate">Play {selectedBot.name}</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const renderOptionsRow = () => (
    <div className="flex w-full items-center gap-2">
      <button
        type="button"
        onClick={toggleOptions}
        aria-expanded={optionsOpen}
        aria-controls="bot-options-panel"
        className={`flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-[9px] border px-3 text-[13px] font-bold transition-[background-color,border-color,color,transform] duration-[300ms] ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.975] ${
          optionsOpen
            ? 'border-[#81b64c]/60 bg-[#2d3426] text-ink'
            : 'border-white/[0.08] bg-[#2e2c29] text-ink hover:bg-[#383531]'
        }`}
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <SlidersHorizontal
            size={15}
            className={`shrink-0 transition-transform duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
              optionsOpen ? 'rotate-90 text-[#a9d874]' : 'text-ink-muted'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">Options</span>
          <span
            className={`ml-0.5 truncate rounded-[5px] bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-muted transition-[opacity,scale] duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
              optionsOpen ? 'pointer-events-none scale-95 opacity-0' : 'scale-100 opacity-100'
            }`}
          >
            {timeControl.unlimited ? 'No Timer' : timeControl.label}
            {isChallengeActive ? ' · Challenge' : ''}
          </span>
        </span>
        <ChevronDown
          size={16}
          className={`shrink-0 text-ink-muted transition-transform duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
            optionsOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      <div role="group" aria-label="Play as color" className="flex shrink-0 items-center gap-1.5">
        {(['white', 'random', 'black'] as const).map((choice) => {
          const active = playAs === choice;
          const label =
            choice === 'white'
              ? 'Play as White'
              : choice === 'random'
                ? 'Play as Random'
                : 'Play as Black';
          const tileSurface =
            choice === 'white'
              ? 'bg-[#f4f1ea] hover:bg-[#ffffff]'
              : choice === 'black'
                ? 'bg-[#191816] hover:bg-[#23211e]'
                : 'bg-[#2e2c29] hover:bg-[#383531]';
          const tileRing = active
            ? 'border-2 border-[#81b64c] shadow-[0_0_0_1px_rgba(129,182,76,0.38)]'
            : choice === 'white'
              ? 'border border-[#cfcac0]'
              : 'border border-white/15';
          return (
            <button
              key={choice}
              type="button"
              onClick={() => onChangePlayAs(choice)}
              aria-pressed={active}
              aria-label={label}
              title={label}
              className={`group flex h-10 w-10 items-center justify-center overflow-hidden rounded-[9px] transition-[background-color,border-color,box-shadow,scale] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.91] ${tileSurface} ${tileRing} ${
                choice === 'random' ? 'p-[3px]' : ''
              }`}
            >
              <span
                className={`inline-flex h-full w-full items-center justify-center transition-transform duration-[300ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  active ? 'scale-[1.06]' : 'group-hover:scale-[1.05]'
                }`}
              >
                <ColorKingIcon variant={choice} pieceSetId={pieceSetId} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const handlePickPreset = (preset: TimeControlPreset) => {
    if (onSelectTimeControl) {
      onSelectTimeControl(preset);
    } else {
      onOpenTimePicker();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Selected Bot Hero — compact in Landing (Image 1), with greeting bubble in Setup/Options (Images 2–4) */}
      <div className="shrink-0 px-4 pt-3 pb-2.5">
        <div key={selectedBot.id} className="pb-hero-swap">
          <div className="flex items-start gap-3">
            <div className="relative shrink-0">
              <BotAvatar
                bot={selectedBot}
                size={68}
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

            {!isLandingPaused ? (
              <CoachSpeechBubble className="min-w-0 flex-1">
                <p className="line-clamp-3 text-[12.5px] font-semibold leading-snug text-[#23211e]">
                  {selectedBot.banter.greeting[0] ?? selectedBot.tagline}
                </p>
              </CoachSpeechBubble>
            ) : (
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="line-clamp-2 text-[12px] font-medium leading-snug text-ink-muted">
                  {selectedBot.tagline}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-[5px] bg-[#2e3528] px-1.5 py-0.5 text-[11px] font-bold text-[#a9d874]">
                    {STYLE_LABELS[selectedBot.style]}
                  </span>
                  <BotStars
                    stars={selectedStars}
                    size={12}
                    variant={selectedRecord?.beatenChallenge ? 'crown' : 'star'}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-[15.5px] font-extrabold leading-tight text-ink">
                {selectedBot.name}
              </h2>
              <span className="font-mono text-[12.5px] font-bold tabular-nums text-ink-muted">
                {selectedBot.rating}
              </span>
              {!isLandingPaused && (
                <BotStars
                  stars={selectedStars}
                  size={12}
                  variant={selectedRecord?.beatenChallenge ? 'crown' : 'star'}
                />
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {selectedTotalGames > 0 && selectedRecord ? (
                <span className="inline-flex items-center gap-1 rounded-[5px] bg-[#1e1d1a] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-ink-muted">
                  <span className="text-[#a9d874]">{selectedRecord.wins}W</span>
                  <span>{selectedRecord.draws}D</span>
                  <span className="text-[#e07975]">{selectedRecord.losses}L</span>
                </span>
              ) : (
                <span
                  title={`${totalSummary.beaten}/${totalSummary.total} bots beaten`}
                  className="inline-flex items-center gap-1 rounded-[5px] bg-[#1e1d1a] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#f2c230]"
                >
                  <StarGlyphIcon size={11} />
                  <span>
                    {totalSummary.earned}/{totalSummary.max}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Middle Region: Tier Accordion behind a UNIFIED sliding Options drawer (bar + body move as ONE) */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* Layer A — Tier Accordion List (Images 1 & 2) */}
        <div
          ref={gridScrollRef}
          aria-hidden={!isLandingPaused && optionsOpen}
          style={{
            transform:
              !isLandingPaused && optionsOpen
                ? 'translate3d(0, -28px, 0) scale(0.968)'
                : 'translate3d(0, 0, 0) scale(1)',
          }}
          className={`pb-scroll absolute inset-0 space-y-1.5 overflow-y-auto px-4 transition-[opacity,transform] duration-[500ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
            !isLandingPaused ? 'pb-[68px]' : 'pb-2'
          } ${
            !isLandingPaused && optionsOpen
              ? 'pointer-events-none opacity-0'
              : 'opacity-100'
          }`}
        >
          {BOT_TIERS.map((tier) => {
            const expanded = tier.id === activeTier;
            const summary = getBotTierStarSummary(tier.id, botStats);
            const botsInTier = BOT_ROSTER.filter((b) => b.tier === tier.id);
            const previewBot = botsInTier[0];

            return (
              <section
                key={tier.id}
                className={`overflow-hidden rounded-[10px] border transition-[background-color,border-color] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  expanded
                    ? 'border-white/[0.08] bg-[#1e1d1a]'
                    : 'border-white/[0.06] bg-[#2e2c29] hover:bg-[#383531]'
                }`}
              >
                <button
                  id={`bot-tier-tab-${tier.id}`}
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`bot-tier-panel-${tier.id}`}
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveTier(tier.id);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 px-2.5 text-left transition-[height,padding] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    expanded ? 'h-[36px] pt-1' : 'h-[44px]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    {previewBot && (
                      <span
                        className={`shrink-0 overflow-hidden transition-[width,opacity,margin] duration-[340ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                          expanded ? 'w-0 -mr-2.5 opacity-0' : 'w-[30px] opacity-100'
                        }`}
                      >
                        <BotAvatar
                          bot={previewBot}
                          size={30}
                          className="rounded-[7px] ring-1 ring-white/10"
                        />
                      </span>
                    )}
                    <span className="truncate text-[13px] font-extrabold text-ink">
                      {tier.label}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {summary.earned > 0 && (
                      <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-bold tabular-nums text-[#f2c230]">
                        <StarGlyphIcon size={10} />
                        {summary.earned}/{summary.max}
                      </span>
                    )}
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-ink-dim">
                      {botsInTier.length} bots
                    </span>
                  </span>
                </button>

                <div
                  id={`bot-tier-panel-${tier.id}`}
                  aria-labelledby={`bot-tier-tab-${tier.id}`}
                  className={`grid transition-[grid-template-rows,opacity] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="grid grid-cols-5 gap-2 px-2.5 pt-1 pb-2.5">
                      {botsInTier.map((bot) => {
                        const selected = bot.id === selectedBot.id;
                        const rec = botStats[bot.id];
                        const stars = getBotBestStars(rec);
                        const beaten = stars > 0;
                        return (
                          <button
                            key={bot.id}
                            type="button"
                            onClick={() => {
                    triggerHaptic('light');
                    onSelectBot(bot.id);
                  }}
                            aria-pressed={selected}
                            aria-label={`${bot.name}, rating ${bot.rating}${beaten ? `, ${stars} of 3 stars` : ''}`}
                            title={`${bot.name} (${bot.rating}) — ${bot.tagline}`}
                            className="group relative aspect-square w-full overflow-visible rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27c6bb]"
                          >
                            <div
                              className={`h-full w-full overflow-hidden rounded-[8px] border-2 transition-[transform,border-color,background-color] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5 group-active:scale-[0.93] ${
                                selected
                                  ? 'border-[#81b64c] bg-[#2a3323]'
                                  : 'border-white/[0.08] bg-[#2a2825] group-hover:border-white/30'
                              }`}
                            >
                              <BotAvatar
                                bot={bot}
                                size={56}
                                className="!h-full !w-full rounded-[6px]"
                              />
                            </div>
                            {beaten && (
                              <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#1c1b19] px-1 py-[1px] ring-1 ring-white/10">
                                <BotStars
                                  stars={stars}
                                  size={8}
                                  variant={rec?.beatenChallenge ? 'crown' : 'star'}
                                />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        {/* Layer B — Unified Sliding Options Drawer (Header bar + Body slide up/down as ONE sheet) */}
        {!isLandingPaused && (
          <div
            style={{
              transform: optionsOpen
                ? 'translate3d(0, 0, 0)'
                : 'translate3d(0, calc(100% - 60px), 0)',
            }}
            className={`absolute inset-0 z-10 flex flex-col bg-[#262421] transition-[transform,box-shadow] duration-[520ms] ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
              optionsOpen
                ? 'shadow-[0_-14px_34px_rgba(0,0,0,0.42)]'
                : 'shadow-none'
            }`}
          >
            {/* Attached Sheet Header: Options trigger + White / Random / Black color tiles */}
            <div
              className={`flex h-[60px] shrink-0 items-center border-t border-white/8 bg-[#22211f] px-4 transition-[border-color] duration-[360ms] ${
                optionsOpen ? 'border-b border-b-white/8' : 'border-b border-b-transparent'
              }`}
            >
              {renderOptionsRow()}
            </div>

            {/* Attached Sheet Body: slides up seamlessly right underneath the header */}
            <div
              id="bot-options-panel"
              ref={optionsScrollRef}
              aria-hidden={!optionsOpen}
              className={`pb-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 ${
                optionsOpen ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
            {/* Full-width No Timer button */}
            <div>
              <button
                type="button"
                onClick={() => handlePickPreset(unlimitedPreset)}
                aria-pressed={!!timeControl.unlimited}
                className={`flex h-10 w-full items-center justify-center rounded-[9px] border text-[13px] font-extrabold transition-[background-color,border-color,color,transform] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] ${
                  timeControl.unlimited
                    ? 'border-2 border-[#81b64c] bg-[#364429] text-white'
                    : 'border-white/[0.08] bg-[#2f2d2a] text-[#e6e3dc] hover:bg-[#3a3733]'
                }`}
              >
                No Timer
              </button>
            </div>

            {/* Time Control Category Grids */}
            <div className="space-y-3.5">
              {timerCategories.map((cat) => (
                <section key={cat.id} aria-label={cat.label}>
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <TimeControlIcon category={cat.id} size={17} className="shrink-0" />
                    <h3 className="text-[12.5px] font-extrabold text-ink">{cat.label}</h3>
                  </div>
                  <div
                    className={`grid gap-1.5 ${
                      cat.presets.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
                    }`}
                  >
                    {cat.presets.map((preset) => {
                      const active = !timeControl.unlimited && preset.id === timeControl.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handlePickPreset(preset)}
                          aria-pressed={active}
                          className={`flex h-9 items-center justify-center rounded-[8px] border text-[12.5px] font-bold transition-[background-color,border-color,color,transform] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.94] ${
                            active
                              ? 'border-2 border-[#81b64c] bg-[#364429] text-white'
                              : 'border-white/[0.06] bg-[#302e2b] text-[#e2dfd7] hover:bg-[#3b3833] hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {/* Starting Position selector (Standard / Custom Position) */}
            <div className="space-y-2 border-t border-white/8 pt-3">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setPositionMenuOpen((v) => !v)}
                  aria-expanded={positionMenuOpen}
                  className="flex h-10 w-full items-center justify-between rounded-[9px] border border-white/[0.08] bg-[#302e2b] px-3 text-[13px] font-bold text-ink transition-[background-color,border-color,transform] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-[#3a3733] active:scale-[0.985]"
                >
                  <span className="w-4 shrink-0" aria-hidden="true" />
                  <span>{positionMode === 'custom' ? 'Custom Position' : 'Standard'}</span>
                  <ChevronDown
                    size={16}
                    className={`shrink-0 text-ink-muted transition-transform duration-[380ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      positionMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <div
                  className={`grid transition-[grid-template-rows,opacity,margin] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    positionMenuOpen
                      ? 'mt-1 grid-rows-[1fr] opacity-100'
                      : 'mt-0 grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="overflow-hidden rounded-[9px] border border-white/10 bg-[#1e1d1a] p-1 shadow-lg">
                      {(
                        [
                          { id: 'standard', label: 'Standard' },
                          { id: 'custom', label: 'Custom Position' },
                        ] as const
                      ).map((opt) => {
                        const selected = positionMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setPositionMode(opt.id);
                              setPositionMenuOpen(false);
                              if (opt.id === 'standard') {
                                setFenDraft('');
                                onChangeCustomFen?.('');
                              }
                            }}
                            className={`flex w-full items-center justify-between rounded-[7px] px-3 py-2 text-[12.5px] font-bold transition-colors duration-200 ${
                              selected
                                ? 'bg-[#364429] text-white'
                                : 'text-ink-muted hover:bg-white/[0.05] hover:text-ink'
                            }`}
                          >
                            <span>{opt.label}</span>
                            {selected && <Check size={14} className="text-[#a9d874]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div
                className={`grid transition-[grid-template-rows,opacity] duration-[380ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  positionMode === 'custom'
                    ? 'grid-rows-[1fr] opacity-100'
                    : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="space-y-1.5 rounded-[9px] border border-white/[0.08] bg-[#1e1d1a] p-2.5">
                    <label htmlFor="bot-custom-fen" className="block text-[11px] font-bold text-ink-muted">
                      Starting FEN
                    </label>
                    <input
                      id="bot-custom-fen"
                      type="text"
                      tabIndex={positionMode === 'custom' && optionsOpen ? 0 : -1}
                      value={fenDraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFenDraft(val);
                        if (!val.trim()) {
                          onChangeCustomFen?.('');
                          return;
                        }
                        try {
                          parseFenGame(val.trim());
                          onChangeCustomFen?.(val.trim());
                        } catch {
                          // wait until valid before updating live board preview
                        }
                      }}
                      placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                      className="w-full rounded-[7px] border border-white/10 bg-[#2a2825] px-2.5 py-2 font-mono text-[16px] text-ink placeholder:text-ink-dim transition-colors focus:border-[#81b64c] focus:outline-none sm:text-[11.5px]"
                    />
                    {fenDraft.trim() ? (
                      <p
                        className={`text-[11px] font-semibold ${
                          fenValidation.valid ? 'text-[#a9d874]' : 'text-[#e07975]'
                        }`}
                      >
                        {fenValidation.valid ? 'Valid position ready to play' : fenValidation.error}
                      </p>
                    ) : (
                      <p className="text-[11px] font-medium text-ink-dim">
                        Leave blank to start from the standard setup.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Real Game Assist / Chat Toggles (Image 4) */}
            <div className="space-y-0.5 border-t border-white/8 pt-2.5 pb-1">
              <OptionToggle
                label="Bot Chat"
                checked={botChatEnabled}
                onChange={(next) => onChangeBotChatEnabled?.(next)}
              />
              <OptionToggle
                label="Evaluation Bar"
                checked={showEvalBar}
                onChange={(next) => {
                  onChangeShowEvalBar?.(next);
                  onChangeAssistMode(!next && !allowHints && !allowUndo ? 'challenge' : 'friendly');
                }}
              />
              <OptionToggle
                label="Allow Hints"
                checked={allowHints}
                onChange={(next) => {
                  onChangeAllowHints?.(next);
                  onChangeAssistMode(!showEvalBar && !next && !allowUndo ? 'challenge' : 'friendly');
                }}
              />
              <OptionToggle
                label="Allow Undo"
                checked={allowUndo}
                onChange={(next) => {
                  onChangeAllowUndo?.(next);
                  onChangeAssistMode(!showEvalBar && !allowHints && !next ? 'challenge' : 'friendly');
                }}
              />
              {isChallengeActive && (
                <div className="mt-1.5 flex items-center gap-2 rounded-[8px] border border-[#f2c230]/25 bg-[#2e291d] px-2.5 py-2 text-[11px] font-semibold text-[#f5d576]">
                  <Crown size={14} className="shrink-0 text-[#f2c230]" aria-hidden="true" />
                  <span>Challenge Mode active — win to earn the crown badge.</span>
                </div>
              )}
            </div>
          </div>
          </div>
        )}
      </div>

      {/* Pinned Footer: Image 1 (New Game + Continue) vs Images 2–4 (Play CTA) */}
      <div className="relative z-20 shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:pb-6 lg:pb-8">
        {isLandingPaused ? (
          <>
            <button
              type="button"
              onClick={() => {
                onDiscardPausedGame?.();
                setSetupMode(true);
              }}
              className="flex h-[46px] w-full items-center justify-center rounded-[11px] bg-[#363430] text-[15.5px] font-extrabold text-ink transition-colors hover:bg-[#413e39] active:bg-[#2f2d29]"
            >
              New Game
            </button>
            <button
              type="button"
              onClick={() => onContinueGame?.()}
              className="pb-btn-primary flex h-[50px] w-full items-center justify-center gap-2 rounded-[11px] text-[16.5px] font-black tracking-[-0.01em]"
            >
              <PlayGlyphIcon size={20} />
              <span>Continue{pausedBotName ? ` vs ${pausedBotName}` : ''}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onStartMatch}
            disabled={positionMode === 'custom' && !!fenDraft.trim() && !fenValidation.valid}
            className="pb-btn-primary inline-flex h-[50px] w-full items-center justify-center gap-2 rounded-[11px] px-5 text-[17px] font-black tracking-[-0.015em] disabled:opacity-45"
          >
            <span>Play</span>
          </button>
        )}
      </div>
    </div>
  );
}
