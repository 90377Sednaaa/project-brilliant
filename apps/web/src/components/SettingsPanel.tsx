'use client';

import { CoachAvatar, type CoachGender } from './CoachAvatar';
import React, { useEffect, useState } from 'react';
import {
  REVIEW_DEPTH_PRESETS,
  type ReviewDepthPresetId,
  type TtsVoiceOption,
} from '@project-brilliant/chess-core';
import {
  Check,
  Cpu,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { DEFAULT_PREFERENCES, type UserPreferences } from '@/lib/storage';
import { getRecommendedReviewWorkerCount } from '@/lib/stockfish-engine';
import {
  KOKORO_VOICES,
  PIPER_VOICES,
  getKokoroState,
  getPiperState,
  inferOsVoiceGender,
  kokoroTts,
  resolveCoachGender,
  osTts,
  piperTts,
  type KokoroModelState,
  type PiperModelState,
} from '@/lib/tts-engine';
import { RedoIcon, SettingsIcon } from './NavIcons';

interface SettingsPanelProps {
  prefs: UserPreferences;
  onUpdate: (patch: Partial<UserPreferences>) => void;
  onTestSpeak: (text: string) => void;
  speechPhase?: 'idle' | 'generating' | 'speaking';
}

function SettingsCard({
  icon,
  title,
  subtitle,
  right,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="pb-card rounded-[14px] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#34312d] text-ink-muted">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 className="text-[15.5px] font-extrabold leading-tight tracking-[-0.01em] text-ink">{title}</h2>
            {subtitle && <p className="mt-1 max-w-[58ch] text-[12px] leading-snug text-ink-muted">{subtitle}</p>}
          </div>
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[13px] font-bold text-ink">{title}</div>
        {description && <div className="mt-0.5 text-[11.5px] leading-snug text-ink-muted">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={onChange}
        className="pb-toggle shrink-0"
        data-checked={checked}
      />
    </div>
  );
}

function StatusChip({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'teal' }) {
  return (
    <span
      className={`inline-flex items-center rounded-[6px] px-2 py-1 font-mono text-[10.5px] font-semibold ${
        tone === 'teal' ? 'bg-[#2a3324] text-[#a9d874]' : 'bg-[#34312d] text-ink-muted'
      }`}
    >
      {children}
    </span>
  );
}

export function SettingsPanel({ prefs, onUpdate, onTestSpeak, speechPhase = 'idle' }: SettingsPanelProps) {
  const [osVoices, setOsVoices] = useState<TtsVoiceOption[]>([]);
  const [kokoroState, setKokoroState] = useState<KokoroModelState>(() => getKokoroState());
  const [downloading, setDownloading] = useState(false);
  const [dlProgress, setDlProgress] = useState(0);
  const [dlStatus, setDlStatus] = useState('');
  const [dlError, setDlError] = useState<string | null>(null);
  const [piperState, setPiperState] = useState<PiperModelState>(() => getPiperState());
  const [piperPick, setPiperPick] = useState(() => {
    const state = getPiperState();
    return state.voiceId || PIPER_VOICES[0]!.id;
  });
  const [piperDownloading, setPiperDownloading] = useState(false);
  const [piperProgress, setPiperProgress] = useState(0);
  const [piperError, setPiperError] = useState<string | null>(null);
  const [isIsolated, setIsIsolated] = useState(false);
  const [workerCount, setWorkerCount] = useState(1);
  const [showKey, setShowKey] = useState(false);
  const [showTtsKey, setShowTtsKey] = useState(false);

  useEffect(() => {
    const isolated =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { crossOriginIsolated?: boolean }).crossOriginIsolated);
    setIsIsolated(isolated);
    setWorkerCount(getRecommendedReviewWorkerCount(isolated));
    void osTts.listVoices().then(setOsVoices);
  }, []);

  // Keep the Piper dropdown in sync with the active preference.
  useEffect(() => {
    if (prefs.ttsTier === 'piper' && prefs.ttsVoiceId && piperState.voices.includes(prefs.ttsVoiceId)) {
      setPiperPick(prefs.ttsVoiceId);
    }
  }, [prefs.ttsTier, prefs.ttsVoiceId, piperState.voices]);

  const handleDownloadKokoro = async () => {
    setDlError(null);
    setDownloading(true);
    setDlProgress(0);
    try {
      await kokoroTts.downloadAndInit((pct, status) => {
        setDlProgress(pct);
        setDlStatus(status);
      });
      const updated = getKokoroState();
      setKokoroState(updated);
      onUpdate({ ttsTier: 'kokoro', ttsVoiceId: updated.voiceId });
    } catch (err) {
      setDlError(
        err instanceof Error
          ? `${err.message} (You can keep using the instant OS voice at zero download.)`
          : 'Failed to download Kokoro-82M model.'
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleRemoveKokoro = async () => {
    await kokoroTts.clearCachedModel();
    setKokoroState(getKokoroState());
    if (prefs.ttsTier === 'kokoro') onUpdate({ ttsTier: 'os', ttsVoiceId: undefined });
  };

  const handleDownloadPiper = async (voiceId: string) => {
    setPiperError(null);
    setPiperDownloading(true);
    setPiperProgress(0);
    try {
      await piperTts.downloadVoice(voiceId, (pct) => setPiperProgress(pct));
      const updated = getPiperState();
      setPiperState(updated);
      setPiperPick(voiceId);
      onUpdate({ ttsTier: 'piper', ttsVoiceId: voiceId });
    } catch (err) {
      setPiperError(
        err instanceof Error
          ? `${err.message} (You can keep using the device voice at zero download.)`
          : 'Failed to download the Piper voice.'
      );
    } finally {
      setPiperDownloading(false);
    }
  };

  const handleRemovePiper = async () => {
    await piperTts.clearCachedModel();
    setPiperState(getPiperState());
    if (prefs.ttsTier === 'piper') onUpdate({ ttsTier: 'os', ttsVoiceId: undefined });
  };

  const handleSelectPiperVoice = (voiceId: string) => {
    setPiperPick(voiceId);
    setPiperError(null);
    if (piperState.voices.includes(voiceId)) {
      onUpdate({ ttsTier: 'piper', ttsVoiceId: voiceId });
    }
  };

  const handleReset = () => {
    onUpdate({
      depthPreset: DEFAULT_PREFERENCES.depthPreset,
      showBestMoveArrow: DEFAULT_PREFERENCES.showBestMoveArrow,
      ttsTier: DEFAULT_PREFERENCES.ttsTier,
      ttsEnabled: DEFAULT_PREFERENCES.ttsEnabled,
      ttsAutoRead: DEFAULT_PREFERENCES.ttsAutoRead,
      ttsAnnounceMoves: false,
      ttsRate: DEFAULT_PREFERENCES.ttsRate,
      ttsVoiceId: undefined,
      ttsVoiceGender: undefined,
      aiCoachAutoExplain: DEFAULT_PREFERENCES.aiCoachAutoExplain,
      byokCoach: undefined,
      byokTts: undefined,
    });
  };

  const updateByok = (patch: Partial<NonNullable<UserPreferences['byokCoach']>>) => {
    onUpdate({
      byokCoach: {
        provider: prefs.byokCoach?.provider ?? 'gemini',
        apiKey: prefs.byokCoach?.apiKey ?? '',
        model: prefs.byokCoach?.model,
        endpointUrl: prefs.byokCoach?.endpointUrl,
        ...patch,
      },
    });
  };

  const updateByokTts = (patch: Partial<NonNullable<UserPreferences['byokTts']>>) => {
    onUpdate({
      byokTts: {
        apiKey: prefs.byokTts?.apiKey ?? '',
        model: prefs.byokTts?.model,
        endpointUrl: prefs.byokTts?.endpointUrl,
        voice: prefs.byokTts?.voice ?? 'onyx',
        ...patch,
      },
    });
  };

  const hasTtsKey = Boolean(prefs.byokTts?.apiKey?.trim());

  const provider = prefs.byokCoach?.provider ?? 'gemini';
  const hasKey = Boolean(prefs.byokCoach?.apiKey?.trim());
  const kokoroVoiceValue = KOKORO_VOICES.some((v) => v.id === prefs.ttsVoiceId)
    ? prefs.ttsVoiceId!
    : kokoroState.voiceId;

  const activeGender: CoachGender = resolveCoachGender(prefs, osVoices);
  const activeVoiceLabel =
    prefs.ttsTier === 'kokoro'
      ? KOKORO_VOICES.find((v) => v.id === kokoroVoiceValue)?.label ?? kokoroVoiceValue
      : prefs.ttsTier === 'piper'
        ? PIPER_VOICES.find((v) => v.id === (prefs.ttsVoiceId || piperPick))?.label ?? piperPick
        : osVoices.find((v) => v.id === prefs.ttsVoiceId)?.label ?? 'Auto-select best voice';
  const activeEngineName =
    prefs.ttsTier === 'kokoro'
      ? 'Kokoro Neural'
      : prefs.ttsTier === 'piper'
        ? 'Piper Fast'
        : 'Device Voice';

  const handleSwitchCoachGender = (target: CoachGender) => {
    if (prefs.ttsTier === 'kokoro') {
      const match = KOKORO_VOICES.find((v) =>
        target === 'male' ? /^[ab]m_/.test(v.id) : /^[ab]f_/.test(v.id)
      );
      onUpdate({
        ttsTier: 'kokoro',
        ttsVoiceGender: target,
        ...(match ? { ttsVoiceId: match.id } : {}),
      });
      return;
    }
    if (prefs.ttsTier === 'piper') {
      const pool =
        piperState.voices.length > 0
          ? PIPER_VOICES.filter((v) => piperState.voices.includes(v.id))
          : PIPER_VOICES;
      const match = pool.find((v) =>
        target === 'male' ? /ryan|\bmale\b/i.test(v.label) : /female/i.test(v.label)
      );
      if (match) {
        setPiperPick(match.id);
        if (piperState.voices.includes(match.id)) {
          onUpdate({ ttsTier: 'piper', ttsVoiceId: match.id, ttsVoiceGender: target });
          return;
        }
      }
      onUpdate({ ttsVoiceGender: target });
      return;
    }
    const osMatch = osVoices.find((v) => inferOsVoiceGender(`${v.id} ${v.label}`) === target);
    onUpdate({
      ttsTier: 'os',
      ttsVoiceGender: target,
      ...(osMatch ? { ttsVoiceId: osMatch.id } : {}),
    });
  };

  return (
    <div className="pb-settings mx-auto w-full max-w-[880px] px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-8 sm:py-8 md:pb-10">
      {/* Page header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#34312d] sm:flex">
            <SettingsIcon size={28} />
          </span>
          <div>
            <h1 className="hidden text-[25px] font-extrabold tracking-[-0.025em] text-ink sm:block">Settings</h1>
            <p className="max-w-[62ch] text-[13px] leading-relaxed text-ink-muted sm:mt-1.5">
              Tune the Stockfish 19 Lite engine, local voiceovers and optional AI coaching. Everything
              stays in this browser and saves automatically.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="pb-btn-secondary inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12px] font-bold"
        >
          <RedoIcon size={16} />
          <span>Reset to defaults</span>
        </button>
      </div>

      <div className="mt-6 space-y-5">
        {/* Engine Settings */}
        <SettingsCard
          icon={<Cpu size={17} />}
          title="Stockfish 19 Lite Engine"
          subtitle="Choose how deeply Game Review searches each position. Higher depth is more accurate but takes longer."
          right={
            <StatusChip tone={isIsolated || workerCount > 1 ? 'teal' : 'neutral'}>
              {isIsolated
                ? 'Multi-Threaded WASM'
                : workerCount > 1
                  ? `Parallel WASM · ${workerCount} Workers`
                  : 'Single-Threaded WASM'}
            </StatusChip>
          }
        >
          <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Review depth preset">
            {(['fast', 'balanced', 'deep'] as ReviewDepthPresetId[]).map((id) => {
              const p = REVIEW_DEPTH_PRESETS[id];
              const active = prefs.depthPreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onUpdate({ depthPreset: id })}
                  className={`pb-card-lift group relative rounded-[11px] border p-3.5 text-left ${
                    active
                      ? 'border-[#7fbf45] bg-[#252d20]'
                      : 'border-white/8 bg-[#201f1c] hover:border-white/20 hover:bg-[#24221f]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-extrabold text-ink">{p.label}</span>
                    <span
                      className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                        active ? 'pb-chip-pop border-[#7fbf45] bg-[#7fbf45] text-[#17200f]' : 'border-white/18 text-transparent'
                      }`}
                      aria-hidden="true"
                    >
                      <Check size={11} strokeWidth={3.2} />
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[#a9d874] tabular-nums">
                    Depth {p.depth} · MultiPV {p.multiPv}
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-snug text-ink-muted">{p.description}</p>
                </button>
              );
            })}
          </div>

          <div className="border-t border-white/8 pt-3.5">
            <ToggleRow
              title="Best-move arrows"
              description="Show the engine's suggested move on the board for inaccuracies, mistakes, misses and blunders."
              checked={prefs.showBestMoveArrow}
              onChange={() => onUpdate({ showBestMoveArrow: !prefs.showBestMoveArrow })}
            />
          </div>
        </SettingsCard>

        {/* Voiceovers (TTS) */}
        <SettingsCard
          icon={<Volume2 size={17} />}
          title="Coach Voiceover"
          subtitle="Have the coach read its explanations aloud. Runs entirely on your device."
        >
          {/* Live Coach Avatar + Voiceover Preview Card */}
          <div className="pb-subcard flex flex-col gap-3 rounded-[12px] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="relative flex h-[68px] w-[68px] shrink-0 items-end justify-center overflow-visible">
                <CoachAvatar gender={activeGender} size={68} />
                {speechPhase === 'speaking' && (
                  <span
                    className="absolute bottom-0 right-0 inline-flex h-4 items-end gap-[2px] rounded-[5px] bg-black/75 px-1 py-0.5"
                    aria-hidden="true"
                  >
                    <span className="pb-eq-bar h-full w-[2px] rounded-full bg-[#27c6bb]" />
                    <span className="pb-eq-bar h-full w-[2px] rounded-full bg-[#27c6bb] [animation-delay:160ms]" />
                    <span className="pb-eq-bar h-full w-[2px] rounded-full bg-[#27c6bb] [animation-delay:320ms]" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[14px] font-extrabold leading-tight text-ink">
                    {activeGender === 'female' ? 'Female Coach' : 'Male Coach'}
                  </span>
                  <StatusChip tone={speechPhase === 'speaking' ? 'teal' : 'neutral'}>
                    {activeEngineName}
                  </StatusChip>
                </div>
                <p className="mt-0.5 truncate text-[12px] text-ink-muted">
                  {activeVoiceLabel}
                </p>
                <div
                  className="mt-2 inline-flex rounded-[7px] border border-white/10 bg-[#1a1917] p-0.5"
                  role="group"
                  aria-label="Coach voice gender"
                >
                  {(['male', 'female'] as const).map((g) => {
                    const active = activeGender === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSwitchCoachGender(g)}
                        className={`pb-press rounded-[5px] px-3 py-1 text-[11.5px] font-bold capitalize transition-colors ${
                          active
                            ? 'bg-[#374430] text-[#d3f0ad]'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={speechPhase === 'generating'}
              onClick={() => onTestSpeak('Knight takes f7, check. A bold sacrifice that opens the black king.')}
              className="pb-btn-secondary inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-3.5 py-2.5 text-[12.5px] font-bold disabled:opacity-70 sm:w-auto sm:py-2"
            >
              {speechPhase === 'generating' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Volume2 size={14} />
              )}
              <span>
                {speechPhase === 'generating'
                  ? prefs.ttsTier === 'kokoro' || prefs.ttsTier === 'piper'
                    ? 'Generating voice…'
                    : 'Starting…'
                  : speechPhase === 'speaking'
                    ? 'Speaking…'
                    : 'Test voice'}
              </span>
            </button>
          </div>
          <div className="pb-subcard space-y-3 rounded-[10px] p-3.5">
            <ToggleRow
              title="Coach voiceover (Speaker)"
              description="Enable spoken audio for coach explanations during Game Review."
              checked={prefs.ttsEnabled}
              onChange={() =>
                onUpdate({
                  ttsEnabled: !prefs.ttsEnabled,
                  ...(!prefs.ttsEnabled ? {} : { ttsAutoRead: false }),
                })
              }
            />
            <div className="border-t border-white/8 pt-3">
              <ToggleRow
                title="Auto-read explanations (Auto)"
                description="Speak the coach's notes automatically when stepping through moves."
                checked={prefs.ttsEnabled && prefs.ttsAutoRead}
                onChange={() =>
                  onUpdate({
                    ttsAutoRead: !prefs.ttsAutoRead,
                    ...(!prefs.ttsAutoRead ? { ttsEnabled: true } : {}),
                  })
                }
              />
            </div>
            <div className="flex flex-col gap-2 border-t border-white/8 pt-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div>
                <div className="text-[13px] font-bold text-ink">Speaking speed</div>
                <div className="mt-0.5 text-[11.5px] text-ink-muted">Applies to every voice engine.</div>
              </div>
              <label className="flex w-full shrink-0 items-center gap-2.5 sm:w-auto">
                <span className="sr-only">Speaking speed</span>
                <input
                  type="range"
                  min={0.8}
                  max={1.35}
                  step={0.05}
                  value={prefs.ttsRate}
                  onChange={(e) => onUpdate({ ttsRate: Number(e.target.value) })}
                  className="pb-range w-full sm:w-[150px]"
                />
                <span className="w-11 text-right font-mono text-[12px] font-bold text-ink tabular-nums">
                  {prefs.ttsRate.toFixed(2)}×
                </span>
              </label>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Voice engine">
            {/* Tier 1: Instant OS voice */}
            <div
              className={`flex flex-col rounded-[11px] border p-3.5 transition-colors ${
                prefs.ttsTier === 'os'
                  ? 'border-[#7fbf45] bg-[#252d20]'
                  : 'border-white/8 bg-[#1f1e1b] hover:border-white/14'
              }`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={prefs.ttsTier === 'os'}
                onClick={() => onUpdate({ ttsTier: 'os' })}
                className="flex w-full items-start gap-2.5 text-left"
              >
                <span
                  className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                    prefs.ttsTier === 'os'
                      ? 'border-[#7fbf45] bg-[#7fbf45] text-[#17200f]'
                      : 'border-white/18 text-transparent'
                  }`}
                  aria-hidden="true"
                >
                  <Check size={11} strokeWidth={3.2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-extrabold leading-tight text-ink">
                    Device Voice
                  </span>
                  <span className="mt-1 block font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                    Default · instant · 0 MB
                  </span>
                  <span className="mt-2 block min-h-[49px] text-[11.5px] leading-[1.4] text-ink-muted">
                    Uses your OS speech engine. Instant, zero download; quality varies by device.
                  </span>
                </span>
              </button>

              <div className="mt-auto space-y-2 pt-4">
                {osVoices.length > 0 ? (
                  <select
                    value={prefs.ttsTier === 'os' ? (prefs.ttsVoiceId ?? '') : ''}
                    onChange={(e) => onUpdate({ ttsTier: 'os', ttsVoiceId: e.target.value || undefined })}
                    aria-label="Select device voice"
                    className="pb-input w-full rounded-[8px] px-2.5 py-2 text-[12.5px]"
                  >
                    <option value="">Auto-select best voice</option>
                    {osVoices.map((v) => (
                      <option key={v.id} value={v.id}>{v.label}</option>
                    ))}
                  </select>
                ) : (
                  <div className="h-[35px] rounded-[8px] bg-white/[0.04]" aria-hidden="true" />
                )}
                <div className="flex h-[34px] items-center gap-1.5 rounded-[8px] bg-white/[0.05] px-2.5 text-[11.5px] font-bold text-ink-muted">
                  <Check size={12} strokeWidth={3} className="shrink-0 text-[#a9d874]" />
                  <span className="truncate">Ready — no download needed</span>
                </div>
              </div>
            </div>

            {/* Tier 2: Optional Kokoro-82M Neural Voice */}
            <div
              className={`flex flex-col rounded-[11px] border p-3.5 transition-colors ${
                prefs.ttsTier === 'kokoro'
                  ? 'border-[#7fbf45] bg-[#252d20]'
                  : 'border-white/8 bg-[#1f1e1b] hover:border-white/14'
              }`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={prefs.ttsTier === 'kokoro'}
                disabled={!kokoroState.downloaded}
                onClick={() => {
                  const voice = KOKORO_VOICES.some((v) => v.id === prefs.ttsVoiceId)
                    ? prefs.ttsVoiceId!
                    : kokoroState.voiceId;
                  onUpdate({ ttsTier: 'kokoro', ttsVoiceId: voice });
                }}
                className="flex w-full items-start gap-2.5 text-left disabled:cursor-default"
              >
                <span
                  className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                    prefs.ttsTier === 'kokoro'
                      ? 'border-[#7fbf45] bg-[#7fbf45] text-[#17200f]'
                      : 'border-white/18 text-transparent'
                  }`}
                  aria-hidden="true"
                >
                  <Check size={11} strokeWidth={3.2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-extrabold leading-tight text-ink">
                    Kokoro Neural Voice
                  </span>
                  <span className="mt-1 block font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                    Most natural · ~80 MB
                  </span>
                  <span className="mt-2 block min-h-[49px] text-[11.5px] leading-[1.4] text-ink-muted">
                    The most natural local voice, but it runs on your CPU: about{' '}
                    <span className="whitespace-nowrap">5–10 s</span> before speech starts.
                  </span>
                </span>
              </button>

              <div className="mt-auto space-y-2 pt-4">
                {kokoroState.downloaded ? (
                  <>
                    <select
                      value={kokoroVoiceValue}
                      onChange={(e) => onUpdate({ ttsTier: 'kokoro', ttsVoiceId: e.target.value })}
                      aria-label="Select Kokoro neural voice"
                      className="pb-input w-full rounded-[8px] px-2.5 py-2 text-[12.5px]"
                    >
                      {KOKORO_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>{v.label}</option>
                      ))}
                    </select>
                    <div className="flex h-[34px] items-center justify-between gap-2 rounded-[8px] bg-white/[0.05] pl-2.5 pr-1">
                      <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-bold text-[#c6e2a4]">
                        <Check size={12} strokeWidth={3} className="shrink-0" />
                        <span className="truncate">Downloaded</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleRemoveKokoro}
                        aria-label="Remove downloaded Kokoro model"
                        title="Remove downloaded model"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-white/[0.07] hover:text-[#f27977]"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDownloadKokoro}
                    className="pb-btn-primary inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-[8px] px-3.5 text-[12px] font-extrabold disabled:opacity-60"
                  >
                    {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    <span>{downloading ? `Downloading ${dlProgress}%` : 'Download (~80 MB)'}</span>
                  </button>
                )}

                {downloading && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#151412]">
                    <div
                      className="h-full rounded-full bg-[#7fbf45] transition-all duration-200"
                      style={{ width: `${dlProgress}%` }}
                    />
                  </div>
                )}
                {dlError && <p className="text-[11.5px] leading-snug text-[#f59c99]">{dlError}</p>}
              </div>
            </div>

            {/* Tier 3: Optional Piper fast local voice */}
            <div
              className={`flex flex-col rounded-[11px] border p-3.5 transition-colors sm:col-span-2 xl:col-span-1 ${
                prefs.ttsTier === 'piper'
                  ? 'border-[#7fbf45] bg-[#252d20]'
                  : 'border-white/8 bg-[#1f1e1b] hover:border-white/14'
              }`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={prefs.ttsTier === 'piper'}
                disabled={!piperState.downloaded}
                onClick={() => {
                  const voice = piperState.voices.includes(piperPick) ? piperPick : piperState.voiceId;
                  setPiperPick(voice);
                  onUpdate({ ttsTier: 'piper', ttsVoiceId: voice });
                }}
                className="flex w-full items-start gap-2.5 text-left disabled:cursor-default"
              >
                <span
                  className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                    prefs.ttsTier === 'piper'
                      ? 'border-[#7fbf45] bg-[#7fbf45] text-[#17200f]'
                      : 'border-white/18 text-transparent'
                  }`}
                  aria-hidden="true"
                >
                  <Check size={11} strokeWidth={3.2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-extrabold leading-tight text-ink">
                    Piper Fast Voice
                  </span>
                  <span className="mt-1 block font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                    Fast · ~63 MB
                  </span>
                  <span className="mt-2 block min-h-[49px] text-[11.5px] leading-[1.4] text-ink-muted sm:min-h-0 xl:min-h-[49px]">
                    Clear, natural local voice that starts in about 1–3 s. Slightly less expressive than
                    Kokoro.
                  </span>
                </span>
              </button>

              <div className="mt-auto space-y-2 pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center xl:flex-col xl:items-stretch">
                  <select
                    value={piperPick}
                    onChange={(e) => handleSelectPiperVoice(e.target.value)}
                    aria-label="Select Piper voice"
                    disabled={piperDownloading}
                    className="pb-input w-full min-w-0 rounded-[8px] px-2.5 py-2 text-[12.5px] sm:flex-1 xl:flex-none"
                  >
                    {PIPER_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                        {piperState.voices.includes(v.id) ? ' ✓' : ''}
                      </option>
                    ))}
                  </select>

                  {piperState.voices.includes(piperPick) ? (
                    <div className="flex h-[34px] w-full items-center justify-between gap-2 rounded-[8px] bg-white/[0.05] pl-2.5 pr-1 sm:w-[230px] sm:shrink-0 xl:w-auto xl:shrink">
                      <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-bold text-[#c6e2a4]">
                        <Check size={12} strokeWidth={3} className="shrink-0" />
                        <span className="truncate">Downloaded — ready offline</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleRemovePiper}
                        aria-label="Remove downloaded Piper voices"
                        title="Remove downloaded voices"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-white/[0.07] hover:text-[#f27977]"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={piperDownloading}
                      onClick={() => void handleDownloadPiper(piperPick)}
                      className="pb-btn-primary inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-[8px] px-3.5 text-[12px] font-extrabold disabled:opacity-60 sm:w-[230px] sm:shrink-0 xl:w-full xl:shrink"
                    >
                      {piperDownloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                      <span>
                        {piperDownloading
                          ? `Downloading ${piperProgress}%`
                          : `Download (~${PIPER_VOICES.find((v) => v.id === piperPick)?.downloadSizeMb ?? 63} MB)`}
                      </span>
                    </button>
                  )}
                </div>

                {piperDownloading && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#151412]">
                    <div
                      className="h-full rounded-full bg-[#7fbf45] transition-all duration-200"
                      style={{ width: `${piperProgress}%` }}
                    />
                  </div>
                )}
                {piperError && <p className="text-[11.5px] leading-snug text-[#f59c99]">{piperError}</p>}
              </div>
            </div>
          </div>

          <div className="border-t border-white/8 pt-3.5">
            <ToggleRow
              title="Spoken move announcements"
              description="Speak played moves aloud during Bot and Pass & Play games using your device voice."
              checked={Boolean(prefs.ttsAnnounceMoves)}
              onChange={() => onUpdate({ ttsAnnounceMoves: !prefs.ttsAnnounceMoves })}
            />
          </div>

          {/* Optional BYOK Cloud TTS */}
          <div className="rounded-[11px] border border-white/8 bg-[#201f1c] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[13.5px] font-extrabold text-ink">
                  Cloud TTS (Bring Your Own Key)
                </div>
                <p className="mt-0.5 text-[11.5px] text-ink-muted">
                  Optional OpenAI-compatible speech endpoint, stored locally in this browser.
                </p>
              </div>
              <button
                type="button"
                disabled={!hasTtsKey}
                onClick={() =>
                  onUpdate({
                    ttsTier: prefs.ttsTier === 'byok' ? 'os' : 'byok',
                    ttsVoiceId: prefs.ttsTier === 'byok' ? undefined : prefs.byokTts?.voice ?? 'onyx',
                  })
                }
                aria-pressed={prefs.ttsTier === 'byok'}
                className={`rounded-[7px] px-2.5 py-1.5 text-[11.5px] font-bold transition-colors disabled:opacity-40 ${
                  prefs.ttsTier === 'byok'
                    ? 'bg-[#7fbf45] text-[#142009]'
                    : 'bg-[#34312d] text-ink-muted hover:text-ink'
                }`}
              >
                {prefs.ttsTier === 'byok' ? 'Active' : 'Use BYOK TTS'}
              </button>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                  Voice
                </span>
                <select
                  value={prefs.byokTts?.voice ?? 'onyx'}
                  onChange={(e) => {
                    updateByokTts({ voice: e.target.value });
                    if (prefs.ttsTier === 'byok') onUpdate({ ttsVoiceId: e.target.value });
                  }}
                  aria-label="BYOK Cloud TTS voice"
                  className="pb-input w-full rounded-[8px] px-2.5 py-1.5 text-[12.5px]"
                >
                  {['onyx', 'alloy', 'nova', 'echo', 'shimmer'].map((v) => (
                    <option key={v} value={v}>
                      {v[0]!.toUpperCase() + v.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                  Model
                </span>
                <input
                  type="text"
                  value={prefs.byokTts?.model ?? ''}
                  onChange={(e) => updateByokTts({ model: e.target.value || undefined })}
                  placeholder="tts-1"
                  className="pb-input w-full rounded-[8px] px-2.5 py-1.5 text-[12.5px]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                  Endpoint URL
                </span>
                <input
                  type="url"
                  value={prefs.byokTts?.endpointUrl ?? ''}
                  onChange={(e) => updateByokTts({ endpointUrl: e.target.value.trim() || undefined })}
                  placeholder="https://api.openai.com/v1/audio/speech"
                  className="pb-input w-full rounded-[8px] px-2.5 py-1.5 text-[12.5px]"
                />
              </label>
            </div>

            <div className="mt-2.5 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <KeyRound
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim"
                />
                <input
                  type={showTtsKey ? 'text' : 'password'}
                  value={prefs.byokTts?.apiKey ?? ''}
                  onChange={(e) => updateByokTts({ apiKey: e.target.value.trim() })}
                  placeholder="Paste TTS API key (stored locally)"
                  autoComplete="off"
                  spellCheck={false}
                  className="pb-input w-full rounded-[8px] py-1.5 pl-9 pr-10 text-[12.5px]"
                />
                <button
                  type="button"
                  onClick={() => setShowTtsKey((v) => !v)}
                  aria-label={showTtsKey ? 'Hide TTS API key' : 'Show TTS API key'}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-muted hover:bg-white/[0.06] hover:text-ink"
                >
                  {showTtsKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              {hasTtsKey && (
                <button
                  type="button"
                  onClick={() => {
                    updateByokTts({ apiKey: '' });
                    if (prefs.ttsTier === 'byok') onUpdate({ ttsTier: 'os', ttsVoiceId: undefined });
                  }}
                  className="pb-btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[12px] font-bold hover:text-[#f27977]"
                >
                  <Trash2 size={13} />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              )}
            </div>
          </div>
        </SettingsCard>

        {/* Optional BYOK AI Coach */}
        <SettingsCard
          icon={<Sparkles size={17} />}
          title="AI Coach (Bring Your Own Key)"
          subtitle="The built-in coach always works offline for free. Add your own key for deeper conversational explanations, sent straight from your browser."
          right={<StatusChip tone={hasKey ? 'teal' : 'neutral'}>{hasKey ? 'Key saved locally' : 'Not configured'}</StatusChip>}
        >
          <div className="pb-subcard rounded-[10px] p-3.5">
            <ToggleRow
              title="Ask AI automatically"
              description="Automatically enrich Game Review coach notes using your configured AI provider."
              checked={Boolean(prefs.aiCoachAutoExplain)}
              onChange={() => onUpdate({ aiCoachAutoExplain: !prefs.aiCoachAutoExplain })}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                Provider
              </span>
              <select
                value={provider}
                onChange={(e) => updateByok({ provider: e.target.value as 'gemini' | 'openai-compatible', model: undefined })}
                aria-label="AI Coach provider"
                className="pb-input w-full rounded-[8px] px-3 py-2 text-[13px]"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai-compatible">OpenAI-Compatible</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                Model
              </span>
              <input
                type="text"
                value={prefs.byokCoach?.model ?? ''}
                onChange={(e) => updateByok({ model: e.target.value || undefined })}
                placeholder={provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'}
                className="pb-input w-full rounded-[8px] px-3 py-2 text-[13px]"
              />
            </label>
          </div>

          {provider === 'openai-compatible' && (
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                Endpoint URL
              </span>
              <input
                type="url"
                value={prefs.byokCoach?.endpointUrl ?? ''}
                onChange={(e) => updateByok({ endpointUrl: e.target.value.trim() || undefined })}
                placeholder="https://api.openai.com/v1/chat/completions"
                className="pb-input w-full rounded-[8px] px-3 py-2 text-[13px]"
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
              API key
            </span>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <KeyRound
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim"
                />
                <input
                  type={showKey ? 'text' : 'password'}
                  value={prefs.byokCoach?.apiKey ?? ''}
                  onChange={(e) => updateByok({ apiKey: e.target.value.trim() })}
                  placeholder="Paste API key (stored locally in this browser)"
                  autoComplete="off"
                  spellCheck={false}
                  className="pb-input w-full rounded-[8px] py-2 pl-9 pr-10 text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink"
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              {hasKey && (
                <button
                  type="button"
                  onClick={() => updateByok({ apiKey: '' })}
                  className="pb-btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12px] font-bold hover:text-[#f27977]"
                >
                  <Trash2 size={13} />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              )}
            </div>
          </label>

          <div className="pb-subcard flex items-start gap-2.5 rounded-[9px] px-3 py-2.5 text-[11.5px] leading-relaxed text-ink-muted">
            <KeyRound size={14} className="mt-0.5 shrink-0 text-[#a9d874]" />
            <span>
              Your key never leaves this device except in direct requests to the provider you choose. Leave
              this empty to keep using the free offline coach.
            </span>
          </div>
        </SettingsCard>
      </div>
    </div>
  );
}
