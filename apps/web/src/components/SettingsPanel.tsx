'use client';

import { CoachAvatar, type CoachGender } from './CoachAvatar';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { triggerHaptic } from '@/lib/haptics';
import { useMobileBack } from '@/lib/mobile-back';
import {
  BYOK_PROVIDER_PRESETS,
  BYOK_THINKING_LEVELS,
  getByokProviderPreset,
  getReviewPresetTimeLabel,
  inferByokProviderPreset,
  REVIEW_DEPTH_PRESETS,
  type ByokModelOption,
  type ByokProviderPresetId,
  type ByokThinkingLevel,
  type ReviewDepthPresetId,
  type StockfishVariant,
  type TtsVoiceOption,
} from '@project-brilliant/chess-core';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  CURRENT_APP_VERSION,
  checkForAppUpdate,
  type AppUpdateCheckResult,
} from '@/lib/app-update';
import {
  applyBackup,
  buildBackup,
  clearAllLocalData,
  DEFAULT_PREFERENCES,
  getStorageSummary,
  type UserPreferences,
} from '@/lib/storage';
import {
  fetchByokCoachModels,
  testByokCoachConnection,
  testByokTtsConnection,
} from '@/lib/byok-test';
import { useDialogFocusTrap } from './GameOverOverlay';
import { getRecommendedReviewWorkerCount, STOCKFISH_VARIANT_META } from '@/lib/stockfish-engine';
import {
  clearAllTtsCache,
  getTtsCacheStats,
  type TtsCacheStats,
} from '@/lib/tts-cache';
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
    <section className="pb-card rounded-[14px] p-3.5 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#34312d] text-ink-muted">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
            <h2 className="text-[15.5px] font-extrabold leading-tight tracking-[-0.01em] text-balance text-ink">
              {title}
            </h2>
            {right && <div className="shrink-0">{right}</div>}
          </div>
          {subtitle && (
            <p className="mt-1 max-w-[58ch] text-[12px] leading-snug text-pretty text-ink-muted">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      <div className="mt-3.5 space-y-3.5 sm:mt-4 sm:space-y-4">{children}</div>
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
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        triggerHaptic('light');
        onChange();
      }}
      className="flex min-h-[48px] w-full items-center justify-between gap-3.5 rounded-[8px] py-1 text-left transition-colors [-webkit-tap-highlight-color:transparent] active:bg-white/[0.04] sm:min-h-[40px]"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-bold leading-snug text-ink sm:text-[13px]">{title}</span>
        {description && (
          <span className="mt-0.5 block text-[12px] leading-snug text-pretty text-ink-muted sm:text-[11.5px]">
            {description}
          </span>
        )}
      </span>
      <span className="pb-toggle shrink-0" data-checked={checked} aria-hidden="true" />
    </button>
  );
}

function StatusChip({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'teal' }) {
  return (
    <span
      className={`inline-flex items-center rounded-[6px] px-2 py-1 font-mono text-[11px] font-semibold ${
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
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetIncludeKeys, setResetIncludeKeys] = useState(false);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [storageSummary, setStorageSummary] = useState<{ games: number; bytes: number } | null>(null);
  const [ttsCacheStats, setTtsCacheStats] = useState<TtsCacheStats | null>(null);
  const [clearingVoiceCache, setClearingVoiceCache] = useState(false);
  const [dataNotice, setDataNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [byokTest, setByokTest] = useState<{ busy: boolean; ok?: boolean; text: string } | null>(null);
  const [byokTtsTest, setByokTtsTest] = useState<{ busy: boolean; ok?: boolean; text: string } | null>(null);
  const [byokModelsState, setByokModelsState] = useState<{
    busy: boolean;
    presetId?: ByokProviderPresetId;
    items: ByokModelOption[];
    error?: string;
    fetched?: boolean;
  }>({ busy: false, items: [] });
  const [customModelMode, setCustomModelMode] = useState(false);
  const [activeTab, setActiveTab] = useState<'engine' | 'voice' | 'coach' | 'data'>('engine');
  const tabRefs = useRef<Record<'engine' | 'voice' | 'coach' | 'data', HTMLButtonElement | null>>({
    engine: null,
    voice: null,
    coach: null,
    data: null,
  });
  const settingsTabs = [
    { id: 'engine', label: 'Engine', shortLabel: 'Engine', icon: <Cpu size={15} className="shrink-0" aria-hidden="true" /> },
    { id: 'voice', label: 'Voice', shortLabel: 'Voice', icon: <Volume2 size={15} className="shrink-0" aria-hidden="true" /> },
    { id: 'coach', label: 'AI Coach', shortLabel: 'AI Coach', icon: <Sparkles size={15} className="shrink-0" aria-hidden="true" /> },
    { id: 'data', label: 'Data & privacy', shortLabel: 'Data', icon: <Database size={15} className="shrink-0" aria-hidden="true" /> },
  ] as const;

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (index + 1) % settingsTabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (index - 1 + settingsTabs.length) % settingsTabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = settingsTabs.length - 1;
    if (nextIdx === -1) return;
    e.preventDefault();
    const nextTab = settingsTabs[nextIdx]!;
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  };
  const [cloudTtsOpen, setCloudTtsOpen] = useState(
    () => prefs.ttsTier === 'byok' || Boolean(prefs.byokTts?.apiKey?.trim())
  );
  const cloudTtsSyncedRef = useRef(false);
  useEffect(() => {
    if (!cloudTtsSyncedRef.current && (prefs.ttsTier === 'byok' || Boolean(prefs.byokTts?.apiKey?.trim()))) {
      cloudTtsSyncedRef.current = true;
      setCloudTtsOpen(true);
    }
  }, [prefs.ttsTier, prefs.byokTts?.apiKey]);
  const [updateCheck, setUpdateCheck] = useState<{
    busy: boolean;
    result?: AppUpdateCheckResult;
    error?: string;
  }>({ busy: false });
  const resetDialogRef = useRef<HTMLDivElement | null>(null);
  const clearDialogRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  useDialogFocusTrap(resetDialogRef, resetDialogOpen);
  useDialogFocusTrap(clearDialogRef, clearDialogOpen);

  // Native back closes the reset / clear-data confirmation dialogs first.
  useMobileBack(() => {
    if (resetDialogOpen) {
      setResetDialogOpen(false);
      setResetIncludeKeys(false);
      return true;
    }
    if (clearDialogOpen) {
      setClearDialogOpen(false);
      return true;
    }
    return false;
  });

  useEffect(() => {
    if (!resetDialogOpen && !clearDialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setResetDialogOpen(false);
        setResetIncludeKeys(false);
        setClearDialogOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [resetDialogOpen, clearDialogOpen]);

  useEffect(() => {
    const isolated =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { crossOriginIsolated?: boolean }).crossOriginIsolated);
    setIsIsolated(isolated);
    setWorkerCount(getRecommendedReviewWorkerCount(isolated, prefs.stockfishVariant));
    void osTts.listVoices().then(setOsVoices);
    void getStorageSummary().then(setStorageSummary);
    void getTtsCacheStats().then(setTtsCacheStats);
  }, [prefs.stockfishVariant]);

  useEffect(() => {
    if (activeTab === 'voice' && speechPhase === 'idle') {
      void getTtsCacheStats().then(setTtsCacheStats);
    }
  }, [activeTab, speechPhase]);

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
    void getTtsCacheStats().then(setTtsCacheStats);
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
    void getTtsCacheStats().then(setTtsCacheStats);
    if (prefs.ttsTier === 'piper') onUpdate({ ttsTier: 'os', ttsVoiceId: undefined });
  };

  const handleClearVoiceCache = async () => {
    setClearingVoiceCache(true);
    try {
      await clearAllTtsCache();
      setTtsCacheStats(await getTtsCacheStats());
    } finally {
      setClearingVoiceCache(false);
    }
  };

  const handleSelectPiperVoice = (voiceId: string) => {
    setPiperPick(voiceId);
    setPiperError(null);
    if (piperState.voices.includes(voiceId)) {
      onUpdate({ ttsTier: 'piper', ttsVoiceId: voiceId });
    }
  };

  const confirmReset = () => {
    onUpdate({
      stockfishVariant: DEFAULT_PREFERENCES.stockfishVariant,
      depthPreset: DEFAULT_PREFERENCES.depthPreset,
      analysisMaxTimeSec: DEFAULT_PREFERENCES.analysisMaxTimeSec,
      analysisMultiPv: DEFAULT_PREFERENCES.analysisMultiPv,
      showBestMoveArrow: DEFAULT_PREFERENCES.showBestMoveArrow,
      ttsTier: DEFAULT_PREFERENCES.ttsTier,
      ttsEnabled: DEFAULT_PREFERENCES.ttsEnabled,
      ttsAutoRead: DEFAULT_PREFERENCES.ttsAutoRead,
      ttsAnnounceMoves: false,
      ttsRate: DEFAULT_PREFERENCES.ttsRate,
      ttsVoiceId: undefined,
      ttsVoiceGender: undefined,
      aiCoachAutoExplain: DEFAULT_PREFERENCES.aiCoachAutoExplain,
      // API keys are preserved by default; only wiped when explicitly opted in.
      ...(resetIncludeKeys ? { byokCoach: undefined, byokTts: undefined } : {}),
    });
    setResetDialogOpen(false);
    setResetIncludeKeys(false);
    setDataNotice({ tone: 'ok', text: resetIncludeKeys ? 'Settings reset and API keys cleared.' : 'Settings reset. Your API keys were kept.' });
  };

  const refreshStorage = () => {
    void getStorageSummary().then(setStorageSummary);
  };

  const handleExport = async () => {
    try {
      const backup = await buildBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `project-brilliant-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDataNotice({ tone: 'ok', text: `Backup downloaded (${backup.savedGames.length} saved games).` });
    } catch {
      setDataNotice({ tone: 'error', text: 'Could not create the backup file.' });
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setDataNotice(null);
    try {
      const text = await file.text();
      await applyBackup(JSON.parse(text));
      setDataNotice({ tone: 'ok', text: 'Backup restored. Reload the page to see all changes.' });
      refreshStorage();
    } catch (err) {
      setDataNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not read the backup file.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const confirmClearData = async () => {
    await clearAllLocalData();
    setClearDialogOpen(false);
    setDataNotice({ tone: 'ok', text: 'All local data cleared. Reload the page to start fresh.' });
    refreshStorage();
  };

  // Clear any stale Coach test result whenever its connection settings change.
  useEffect(() => {
    setByokTest(null);
  }, [
    prefs.byokCoach?.provider,
    prefs.byokCoach?.presetId,
    prefs.byokCoach?.apiKey,
    prefs.byokCoach?.endpointUrl,
    prefs.byokCoach?.model,
    prefs.byokCoach?.thinkingLevel,
  ]);

  const handleTestByok = async () => {
    if (!prefs.byokCoach) return;
    setByokTest({ busy: true, text: 'Testing connection…' });
    try {
      const msg = await testByokCoachConnection(prefs.byokCoach);
      setByokTest({ busy: false, ok: true, text: msg });
    } catch (err) {
      setByokTest({ busy: false, ok: false, text: err instanceof Error ? err.message : 'Connection failed.' });
    }
  };

  const handleSelectByokPreset = (presetId: ByokProviderPresetId) => {
    const preset = getByokProviderPreset(presetId);
    setCustomModelMode(presetId === 'custom');
    setByokModelsState({ busy: false, presetId, items: [] });
    setByokTest(null);
    updateByok({
      presetId: preset.id,
      provider: preset.provider,
      endpointUrl: preset.provider === 'gemini' ? undefined : preset.endpointUrl,
      model: preset.defaultModel,
    });
  };

  const handleRefreshByokModels = async () => {
    const presetId = inferByokProviderPreset(prefs.byokCoach);
    const preset = getByokProviderPreset(presetId);
    const config = prefs.byokCoach ?? {
      provider: preset.provider,
      presetId: preset.id,
      apiKey: '',
      model: preset.defaultModel,
      endpointUrl: preset.provider === 'gemini' ? undefined : preset.endpointUrl,
    };
    setByokModelsState({ busy: true, presetId, items: [], error: undefined });
    try {
      const items = await fetchByokCoachModels(config);
      if (items.length === 0) {
        setByokModelsState({
          busy: false,
          presetId,
          items: [],
          fetched: true,
          error: 'No chat models returned by this endpoint.',
        });
        return;
      }
      setByokModelsState({ busy: false, presetId, items, fetched: true });
      const currentModel = config.model?.trim();
      if (!currentModel || !items.some((m) => m.id === currentModel)) {
        const preferred = items.find((m) => m.free)?.id ?? items[0]!.id;
        if (!currentModel) {
          updateByok({
            presetId: preset.id,
            provider: preset.provider,
            endpointUrl: preset.provider === 'gemini' ? undefined : (config.endpointUrl ?? preset.endpointUrl),
            model: preferred,
          });
        }
      }
    } catch (err) {
      setByokModelsState({
        busy: false,
        presetId,
        items: [],
        error: err instanceof Error ? err.message : 'Could not load models.',
      });
    }
  };

  // Clear any stale Cloud TTS test result whenever its connection settings change.
  useEffect(() => {
    setByokTtsTest(null);
  }, [prefs.byokTts?.apiKey, prefs.byokTts?.endpointUrl, prefs.byokTts?.model]);

  const handleTestByokTts = async () => {
    const config = prefs.byokTts;
    if (!config?.apiKey?.trim()) return;
    setByokTtsTest({ busy: true, text: 'Testing connection…' });
    try {
      const msg = await testByokTtsConnection(config);
      setByokTtsTest({ busy: false, ok: true, text: msg });
    } catch (err) {
      setByokTtsTest({ busy: false, ok: false, text: err instanceof Error ? err.message : 'Connection failed.' });
    }
  };

  const handleCheckForUpdate = async () => {
    setUpdateCheck({ busy: true });
    try {
      const result = await checkForAppUpdate();
      setUpdateCheck({ busy: false, result });
    } catch (err) {
      setUpdateCheck({
        busy: false,
        error:
          err instanceof Error
            ? err.message
            : 'Could not check for updates. Check your connection and try again.',
      });
    }
  };

  const updateByok = (patch: Partial<NonNullable<UserPreferences['byokCoach']>>) => {
    onUpdate({
      byokCoach: {
        provider: prefs.byokCoach?.provider ?? 'gemini',
        presetId: prefs.byokCoach?.presetId,
        apiKey: prefs.byokCoach?.apiKey ?? '',
        model: prefs.byokCoach?.model,
        endpointUrl: prefs.byokCoach?.endpointUrl,
        thinkingLevel: prefs.byokCoach?.thinkingLevel,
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
  const activePresetId = inferByokProviderPreset(prefs.byokCoach);
  const activePreset = getByokProviderPreset(activePresetId);
  const thinkingLevel: ByokThinkingLevel = prefs.byokCoach?.thinkingLevel ?? 'default';
  const activeThinkingMeta =
    BYOK_THINKING_LEVELS.find((l) => l.id === thinkingLevel) ?? BYOK_THINKING_LEVELS[0]!;
  const hasKey = Boolean(prefs.byokCoach?.apiKey?.trim());
  const presetModelOptions: readonly ByokModelOption[] =
    byokModelsState.presetId === activePresetId && byokModelsState.items.length > 0
      ? byokModelsState.items
      : activePreset.models;
  const currentModelValue = prefs.byokCoach?.model?.trim() || activePreset.defaultModel;
  const isModelInOptions = presetModelOptions.some((m) => m.id === currentModelValue);
  const showCustomModelInput = customModelMode || activePresetId === 'custom' || (presetModelOptions.length > 0 && !isModelInOptions);
  const effectiveEndpointUrl =
    provider === 'gemini'
      ? activePreset.endpointUrl
      : prefs.byokCoach?.endpointUrl?.trim() || activePreset.endpointUrl;
  const freeModelCount = presetModelOptions.filter((m) => m.free).length;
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
    <div className="pb-settings mx-auto w-full max-w-[880px] px-3 pb-[calc(1.5rem+var(--pb-safe-bottom,0px))] pt-0 sm:px-8 sm:py-8 md:pb-10">
      {/* Desktop page header (mobile uses MobileAppHeader for "Settings" and moves Reset below) */}
      <div className="hidden flex-wrap items-start justify-between gap-4 sm:flex">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#34312d]">
            <SettingsIcon size={28} />
          </span>
          <div>
            <h1 className="text-[25px] font-extrabold tracking-[-0.025em] text-ink">Settings</h1>
            <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-pretty text-ink-muted">
              Tune the Stockfish 19 engine (Lite or Full NNUE), local voiceovers and optional AI coaching. Everything
              stays in this browser and saves automatically.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setResetDialogOpen(true)}
          className="pb-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12px] font-bold"
        >
          <RedoIcon size={16} />
          <span>Reset to defaults</span>
        </button>
      </div>

      {/* Sticky 4-column segmented tabs — all 4 destinations visible at once on phones down to 320px */}
      <div className="sticky top-0 z-20 -mx-3 border-b border-white/[0.06] bg-[#2f2d2a]/95 px-3 py-2 backdrop-blur-sm sm:static sm:mx-0 sm:mt-5 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <div
          role="tablist"
          aria-label="Settings sections"
          className="grid grid-cols-4 gap-1 rounded-[12px] border border-white/[0.08] bg-[#22211f] p-1 sm:gap-1.5 sm:p-1.5"
        >
          {settingsTabs.map((s, idx) => {
            const active = activeTab === s.id;
            return (
              <button
                key={s.id}
                ref={(el) => { tabRefs.current[s.id] = el; }}
                id={`settings-tab-${s.id}`}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                onClick={() => {
                  triggerHaptic('light');
                  setActiveTab(s.id);
                }}
                className={`pb-press flex min-h-[48px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-[8px] border px-1.5 py-1.5 text-[11px] font-bold leading-none transition-colors sm:min-h-[40px] sm:flex-row sm:gap-1.5 sm:px-3 sm:py-0 sm:text-[12.5px] ${
                  active
                    ? 'border-[#7fbf45]/50 bg-[#323d28] text-[#d9f0ba]'
                    : 'border-transparent text-ink-muted hover:bg-white/[0.05] hover:text-ink'
                }`}
              >
                {s.icon}
                <span className="truncate sm:hidden">{s.shortLabel}</span>
                <span className="hidden truncate sm:inline">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        key={activeTab}
        id={`settings-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
        className="pb-tab-panel-in mt-3.5 sm:mt-5"
      >
        {/* Engine Settings */}
        {activeTab === 'engine' && (
        <SettingsCard
          icon={<Cpu size={17} />}
          title={STOCKFISH_VARIANT_META[prefs.stockfishVariant].label}
          subtitle="Runs locally on your device for Game Review and live Analysis."
          right={
            <StatusChip tone={isIsolated || workerCount > 1 ? 'teal' : 'neutral'}>
              {isIsolated && prefs.stockfishVariant === 'full'
                ? 'Multi-threaded'
                : workerCount > 1
                  ? `Ready · ${workerCount} workers`
                  : 'Ready'}
            </StatusChip>
          }
        >
          {/* Unified Chess Engine selector (replaces duplicate Game Review / Analysis dropdowns) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-dim">
                Chess Engine
              </span>
              <span className="text-[11px] font-medium text-ink-dim">
                Review &amp; Analysis
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Chess Engine version"
              className="grid grid-cols-2 gap-2"
            >
              {(
                [
                  {
                    id: 'lite' as const,
                    shortTitle: 'Lite',
                    fullTitle: 'Stockfish 19 Lite',
                    meta: '~1.8 MB · Instant',
                    desc: 'Fast multi-worker engine',
                  },
                  {
                    id: 'full' as const,
                    shortTitle: 'Full NNUE',
                    fullTitle: 'Stockfish 19 Full',
                    meta: '~99 MB · Max Elo',
                    desc: 'Strongest full neural net',
                  },
                ] as const
              ).map((opt) => {
                const active = prefs.stockfishVariant === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`${opt.fullTitle} (${opt.meta})`}
                    onClick={() => {
                      triggerHaptic('light');
                      onUpdate({ stockfishVariant: opt.id });
                    }}
                    className={`pb-card-lift flex min-h-[76px] flex-col rounded-[11px] border p-3 text-left transition-colors ${
                      active
                        ? 'border-[#7fbf45] bg-[#252d20]'
                        : 'border-white/8 bg-[#201f1c] hover:border-white/20 hover:bg-[#24221f]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="truncate text-[13.5px] font-extrabold text-ink sm:hidden">
                        {opt.shortTitle}
                      </span>
                      <span className="hidden truncate text-[14px] font-extrabold text-ink sm:inline">
                        {opt.fullTitle}
                      </span>
                      <span
                        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                          active ? 'pb-chip-pop border-[#7fbf45] bg-[#7fbf45] text-[#17200f]' : 'border-white/18 text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <Check size={11} strokeWidth={3.2} />
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.04em] text-[#a9d874] tabular-nums sm:text-[11px]">
                      {opt.meta}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-ink-muted sm:text-[11.5px]">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[11.5px] leading-snug text-pretty text-ink-dim">
              {STOCKFISH_VARIANT_META[prefs.stockfishVariant].description}
            </p>
          </div>

          {/* Game Review Strength — compact 2x2 grid on mobile, 4-column on desktop */}
          <div className="space-y-2 border-t border-white/8 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-dim">
                Game Review Strength
              </span>
              <span className="font-mono text-[11px] font-semibold text-ink-muted tabular-nums">
                {getReviewPresetTimeLabel(prefs.depthPreset, prefs.stockfishVariant)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4" role="radiogroup" aria-label="Review depth preset">
              {(['fast', 'balanced', 'deep', 'maximum'] as ReviewDepthPresetId[]).map((id) => {
                const p = REVIEW_DEPTH_PRESETS[id];
                const active = prefs.depthPreset === id;
                const timeLabel = getReviewPresetTimeLabel(id, prefs.stockfishVariant);
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      triggerHaptic('light');
                      onUpdate({ depthPreset: id });
                    }}
                    className={`pb-card-lift group relative flex min-h-[82px] flex-col rounded-[11px] border p-3 text-left sm:p-3.5 ${
                      active
                        ? 'border-[#7fbf45] bg-[#252d20]'
                        : 'border-white/8 bg-[#201f1c] hover:border-white/20 hover:bg-[#24221f]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="truncate text-[13.5px] font-extrabold text-ink sm:text-[14px]">
                        {p.label}
                      </span>
                      <span
                        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                          active ? 'pb-chip-pop border-[#7fbf45] bg-[#7fbf45] text-[#17200f]' : 'border-white/18 text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <Check size={11} strokeWidth={3.2} />
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[10.5px] font-bold uppercase tracking-[0.04em] text-[#a9d874] tabular-nums sm:text-[11px]">
                      <span className="sm:hidden">D{p.depth} · PV {p.multiPv}</span>
                      <span className="hidden sm:inline">Depth {p.depth} · MultiPV {p.multiPv}</span>
                    </div>
                    {p.ratingLabel && (
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-1 text-[11px] font-semibold leading-tight text-ink-dim tabular-nums">
                        <span>{timeLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{p.ratingLabel.replace(' Rating', '')}</span>
                      </div>
                    )}
                    <p className="mt-1.5 hidden text-[11.5px] leading-snug text-ink-muted sm:block">
                      {p.description}
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[11.5px] leading-snug text-pretty text-ink-muted sm:hidden">
              {REVIEW_DEPTH_PRESETS[prefs.depthPreset].description}
            </p>
          </div>

          {/* Live Analysis Controls — instant 1-tap segmented pills (zero clunky selects on mobile) */}
          <div className="space-y-3 border-t border-white/8 pt-3.5">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-dim">
              Live Analysis
            </div>
            <div className="space-y-3 sm:divide-y sm:divide-white/8 sm:space-y-0 sm:rounded-[10px] sm:border sm:border-white/[0.075] sm:bg-[#22211e] sm:px-3.5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:py-2.5">
                <span id="pb-analysis-time-label" className="text-[13px] font-bold text-ink">
                  Maximum Time
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="pb-analysis-time-label"
                  className="grid w-full grid-cols-5 gap-1 rounded-[9px] border border-white/10 bg-[#1c1b19] p-1 sm:inline-flex sm:w-auto sm:gap-0.5 sm:p-0.5"
                >
                  {(
                    [
                      { sec: 1, short: '1s', label: '1 second' },
                      { sec: 5, short: '5s', label: '5 seconds' },
                      { sec: 20, short: '20s', label: '20 seconds' },
                      { sec: 90, short: '90s', label: '1 min 30 sec' },
                      { sec: 0, short: '∞', label: 'Unlimited' },
                    ] as const
                  ).map((opt) => {
                    const active = (prefs.analysisMaxTimeSec ?? 5) === opt.sec;
                    return (
                      <button
                        key={opt.sec}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={opt.label}
                        onClick={() => {
                          triggerHaptic('light');
                          onUpdate({ analysisMaxTimeSec: opt.sec });
                        }}
                        className={`min-h-[44px] rounded-[7px] px-2 font-mono text-[12.5px] font-bold tabular-nums transition-colors sm:min-h-[34px] sm:px-2.5 sm:text-[12px] ${
                          active
                            ? 'bg-[#4f7f24] text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {opt.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:py-2.5">
                <span id="pb-analysis-lines-label" className="text-[13px] font-bold text-ink">
                  Number of Lines
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="pb-analysis-lines-label"
                  className="grid w-full grid-cols-5 gap-1 rounded-[9px] border border-white/10 bg-[#1c1b19] p-1 sm:inline-flex sm:w-auto sm:gap-0.5 sm:p-0.5"
                >
                  {[1, 2, 3, 4, 5].map((n) => {
                    const active = (prefs.analysisMultiPv ?? 3) === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`${n} ${n === 1 ? 'line' : 'lines'}`}
                        onClick={() => {
                          triggerHaptic('light');
                          onUpdate({ analysisMultiPv: n });
                        }}
                        className={`min-h-[44px] rounded-[7px] px-2 font-mono text-[13px] font-bold tabular-nums transition-colors sm:min-h-[34px] sm:px-3 sm:text-[12px] ${
                          active
                            ? 'bg-[#4f7f24] text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-white/8 pt-3">
            <ToggleRow
              title="Best-move arrows"
              description="Show the engine's suggested move on the board for inaccuracies, mistakes, misses and blunders."
              checked={prefs.showBestMoveArrow}
              onChange={() => onUpdate({ showBestMoveArrow: !prefs.showBestMoveArrow })}
            />
          </div>

          <div className="border-t border-white/8 pt-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-[13.5px] font-bold text-ink">Move animation</div>
                <p className="mt-0.5 text-[12px] leading-snug text-pretty text-ink-muted">
                  Piece slide speed across all boards (automatically disabled when reduced motion is enabled).
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label="Move animation speed"
                className="grid w-full grid-cols-3 gap-1 rounded-[9px] border border-white/10 bg-[#1c1b19] p-1 sm:inline-flex sm:w-auto sm:shrink-0 sm:gap-0.5 sm:p-0.5"
              >
                {(
                  [
                    { id: 'instant', label: 'Instant' },
                    { id: 'fast', label: 'Fast' },
                    { id: 'normal', label: 'Normal' },
                  ] as const
                ).map((opt) => {
                  const active = (prefs.moveAnimationSpeed ?? 'normal') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        triggerHaptic('light');
                        onUpdate({
                          moveAnimationSpeed: opt.id,
                          pieceAnimationsEnabled: opt.id !== 'instant',
                          ...(opt.id === 'fast'
                            ? { pieceAnimationStyle: 'fast' as const }
                            : opt.id === 'normal'
                              ? { pieceAnimationStyle: prefs.pieceAnimationStyle === 'fast' ? 'medium' : (prefs.pieceAnimationStyle ?? 'medium') }
                              : {}),
                        });
                      }}
                      className={`min-h-[44px] rounded-[7px] px-2.5 text-[12.5px] font-bold transition-colors sm:min-h-[34px] sm:text-[12px] ${
                        active
                          ? 'bg-[#4f7f24] text-white'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </SettingsCard>
        )}

        {/* Voiceovers (TTS) */}
        {activeTab === 'voice' && (
        <SettingsCard
          icon={<Volume2 size={17} />}
          title="Coach Voiceover"
          subtitle="Have the coach read explanations aloud. Runs entirely on your device."
        >
          {/* Live Coach Avatar + Voiceover Preview Card */}
          <div className="pb-subcard flex flex-col gap-3 rounded-[12px] p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="relative flex h-[64px] w-[64px] shrink-0 items-end justify-center overflow-visible sm:h-[68px] sm:w-[68px]">
                <CoachAvatar gender={activeGender} size={64} />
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
                  className="mt-2 grid w-full max-w-[200px] grid-cols-2 gap-1 rounded-[8px] border border-white/10 bg-[#1a1917] p-1 sm:inline-flex sm:w-auto sm:max-w-none sm:gap-0 sm:p-0.5"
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
                        onClick={() => {
                          triggerHaptic('light');
                          handleSwitchCoachGender(g);
                        }}
                        className={`pb-press min-h-[44px] rounded-[6px] px-3 text-[12px] font-bold capitalize transition-colors sm:min-h-[30px] sm:rounded-[5px] sm:text-[11.5px] ${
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
              onClick={() => {
                triggerHaptic('light');
                onTestSpeak('Knight takes f7, check. A bold sacrifice that opens the black king.');
              }}
              className="pb-btn-secondary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-[9px] px-3.5 text-[13px] font-bold disabled:opacity-70 sm:min-h-[40px] sm:w-auto sm:rounded-[8px] sm:text-[12.5px]"
            >
              {speechPhase === 'generating' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Volume2 size={15} />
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
          <div className="pb-subcard space-y-2.5 rounded-[10px] p-3.5 sm:space-y-3">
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
            <div className="border-t border-white/8 pt-2.5 sm:pt-3">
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
            <div className="flex flex-col gap-1.5 border-t border-white/8 pt-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="flex items-baseline justify-between gap-2 sm:block">
                <div className="text-[13.5px] font-bold text-ink sm:text-[13px]">Speaking speed</div>
                <span className="font-mono text-[12.5px] font-bold text-[#a9d874] tabular-nums sm:hidden">
                  {prefs.ttsRate.toFixed(2)}×
                </span>
                <div className="mt-0.5 hidden text-[11.5px] text-ink-muted sm:block">Applies to every voice engine.</div>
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
                <span className="hidden w-11 text-right font-mono text-[12px] font-bold text-ink tabular-nums sm:inline">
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
                onClick={() => {
                  triggerHaptic('light');
                  onUpdate({ ttsTier: 'os' });
                }}
                className="flex min-h-[44px] w-full items-start gap-2.5 text-left"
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
                  <span className="mt-1 block font-mono text-[10.5px] font-bold uppercase tracking-[0.05em] text-ink-dim sm:text-[11px]">
                    Default · Instant · <span className="whitespace-nowrap">0 MB</span>
                  </span>
                  <span className="mt-1.5 block text-[11.5px] leading-[1.4] text-pretty text-ink-muted sm:mt-2 sm:min-h-[49px]">
                    Uses your OS speech engine. Instant, zero download; quality varies by device.
                  </span>
                </span>
              </button>

              <div className="mt-auto space-y-2 pt-3 sm:pt-4">
                {osVoices.length > 0 ? (
                  <select
                    value={prefs.ttsTier === 'os' ? (prefs.ttsVoiceId ?? '') : ''}
                    onChange={(e) => onUpdate({ ttsTier: 'os', ttsVoiceId: e.target.value || undefined })}
                    aria-label="Select device voice"
                    className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 text-[16px] sm:min-h-[38px] sm:px-2.5 sm:text-[12.5px]"
                  >
                    <option value="">Auto-select best voice</option>
                    {osVoices.map((v) => (
                      <option key={v.id} value={v.id}>{v.label}</option>
                    ))}
                  </select>
                ) : (
                  <div className="hidden h-[38px] rounded-[8px] bg-white/[0.04] sm:block" aria-hidden="true" />
                )}
                <div className="flex min-h-[40px] items-center gap-1.5 rounded-[8px] bg-white/[0.05] px-2.5 text-[11.5px] font-bold text-ink-muted sm:h-[34px] sm:min-h-0">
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
                  triggerHaptic('light');
                  const voice = KOKORO_VOICES.some((v) => v.id === prefs.ttsVoiceId)
                    ? prefs.ttsVoiceId!
                    : kokoroState.voiceId;
                  onUpdate({ ttsTier: 'kokoro', ttsVoiceId: voice });
                }}
                className="flex min-h-[44px] w-full items-start gap-2.5 text-left disabled:cursor-default"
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
                  <span className="mt-1 block font-mono text-[10.5px] font-bold uppercase tracking-[0.05em] text-ink-dim sm:text-[11px]">
                    Best quality · CPU · <span className="whitespace-nowrap">~80 MB</span>
                  </span>
                  <span className="mt-1.5 block text-[11.5px] leading-[1.4] text-pretty text-ink-muted sm:mt-2 sm:min-h-[49px]">
                    Highest-quality local voice, but it runs on your CPU: about{' '}
                    <span className="whitespace-nowrap">5–10 s</span> before speech starts (~3–5× slower to
                    synthesize than Piper).
                  </span>
                </span>
              </button>

              <div className="mt-auto space-y-2 pt-3 sm:pt-4">
                {kokoroState.downloaded ? (
                  <>
                    <select
                      value={kokoroVoiceValue}
                      onChange={(e) => onUpdate({ ttsTier: 'kokoro', ttsVoiceId: e.target.value })}
                      aria-label="Select Kokoro neural voice"
                      className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 text-[16px] sm:min-h-[38px] sm:px-2.5 sm:text-[12.5px]"
                    >
                      {KOKORO_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>{v.label}</option>
                      ))}
                    </select>
                    <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-[8px] bg-white/[0.05] pl-3 pr-1 sm:h-[34px] sm:min-h-0 sm:pl-2.5">
                      <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-bold text-[#c6e2a4]">
                        <Check size={12} strokeWidth={3} className="shrink-0" />
                        <span className="truncate">Downloaded</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleRemoveKokoro}
                        aria-label="Remove downloaded Kokoro model"
                        title="Remove downloaded model"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-white/[0.07] hover:text-[#f27977] sm:h-7 sm:w-7"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDownloadKokoro}
                    className="pb-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[8px] px-3.5 text-[12.5px] font-extrabold disabled:opacity-60 sm:h-[36px] sm:min-h-0 sm:text-[12px]"
                  >
                    {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    <span>{downloading ? `Downloading ${dlProgress}%` : 'Download (~80 MB)'}</span>
                  </button>
                )}

                {downloading && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#151412]">
                    <div
                      className="h-full w-full origin-left rounded-full bg-[#7fbf45] transition-transform duration-200"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, dlProgress / 100))})` }}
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
                  triggerHaptic('light');
                  const voice = piperState.voices.includes(piperPick) ? piperPick : piperState.voiceId;
                  setPiperPick(voice);
                  onUpdate({ ttsTier: 'piper', ttsVoiceId: voice });
                }}
                className="flex min-h-[44px] w-full items-start gap-2.5 text-left disabled:cursor-default"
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
                  <span className="mt-1 block font-mono text-[10.5px] font-bold uppercase tracking-[0.05em] text-ink-dim sm:text-[11px]">
                    Fastest · CPU · <span className="whitespace-nowrap">~63 MB</span>
                  </span>
                  <span className="mt-1.5 block text-[11.5px] leading-[1.4] text-pretty text-ink-muted sm:mt-2 xl:min-h-[49px]">
                    ~3–5× faster synthesis than Kokoro on CPU: starts in about 1–3 s. Slightly less
                    expressive than Kokoro.
                  </span>
                </span>
              </button>

              <div className="mt-auto space-y-2 pt-3 sm:pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center xl:flex-col xl:items-stretch">
                  <select
                    value={piperPick}
                    onChange={(e) => handleSelectPiperVoice(e.target.value)}
                    aria-label="Select Piper voice"
                    disabled={piperDownloading}
                    className="pb-input min-h-[44px] w-full min-w-0 rounded-[8px] px-3 py-2 text-[16px] sm:min-h-[38px] sm:flex-1 sm:px-2.5 sm:text-[12.5px] xl:flex-none"
                  >
                    {PIPER_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                        {piperState.voices.includes(v.id) ? ' ✓' : ''}
                      </option>
                    ))}
                  </select>

                  {piperState.voices.includes(piperPick) ? (
                    <div className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[8px] bg-white/[0.05] pl-3 pr-1 sm:h-[34px] sm:min-h-0 sm:w-[230px] sm:shrink-0 sm:pl-2.5 xl:w-auto xl:shrink">
                      <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-bold text-[#c6e2a4]">
                        <Check size={12} strokeWidth={3} className="shrink-0" />
                        <span className="truncate">
                          {prefs.ttsTier === 'piper' && (prefs.ttsVoiceId || piperPick) === piperPick
                            ? 'Active — ready offline'
                            : 'Downloaded — ready offline'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={handleRemovePiper}
                        aria-label="Remove downloaded Piper voices"
                        title="Remove downloaded voices"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-white/[0.07] hover:text-[#f27977] sm:h-7 sm:w-7"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={piperDownloading}
                      onClick={() => void handleDownloadPiper(piperPick)}
                      className="pb-btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[8px] px-3.5 text-[12.5px] font-extrabold disabled:opacity-60 sm:h-[36px] sm:min-h-0 sm:w-[230px] sm:shrink-0 sm:text-[12px] xl:w-full xl:shrink"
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
                      className="h-full w-full origin-left rounded-full bg-[#7fbf45] transition-transform duration-200"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, piperProgress / 100))})` }}
                    />
                  </div>
                )}
                {piperError && <p className="text-[11.5px] leading-snug text-[#f59c99]">{piperError}</p>}
                <p className="text-[11px] leading-snug text-ink-dim">
                  {piperState.voices.length}/{PIPER_VOICES.length} Piper voices downloaded. Pick any voice
                  above to download it individually or switch instantly.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-white/8 pt-3">
            <ToggleRow
              title="Spoken move announcements"
              description="Speak played moves aloud during Bot and Pass & Play games using your device voice."
              checked={Boolean(prefs.ttsAnnounceMoves)}
              onChange={() => onUpdate({ ttsAnnounceMoves: !prefs.ttsAnnounceMoves })}
            />
          </div>

          <div className="pb-subcard flex flex-col gap-2.5 rounded-[10px] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-ink">Cached voice lines</div>
              <p className="mt-0.5 text-[11.5px] leading-snug text-pretty text-ink-muted">
                {ttsCacheStats && ttsCacheStats.clips > 0
                  ? `${ttsCacheStats.clips} cached ${ttsCacheStats.clips === 1 ? 'line' : 'lines'} · ${
                      ttsCacheStats.bytes >= 1024 * 1024
                        ? `${(ttsCacheStats.bytes / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.max(1, Math.round(ttsCacheStats.bytes / 1024))} KB`
                    } — replays instantly offline.`
                  : 'Voice lines save automatically after first play for Kokoro, Piper, and Cloud TTS.'}
              </p>
            </div>
            {ttsCacheStats && ttsCacheStats.clips > 0 && (
              <button
                type="button"
                disabled={clearingVoiceCache}
                onClick={() => void handleClearVoiceCache()}
                className="pb-btn-secondary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-bold text-ink hover:text-[#f59c99] disabled:opacity-60 sm:h-[34px] sm:min-h-0 sm:w-auto sm:text-[12px]"
              >
                <Trash2 size={13} />
                <span>{clearingVoiceCache ? 'Clearing…' : 'Clear cache'}</span>
              </button>
            )}
          </div>

          {/* Optional BYOK Cloud TTS */}
          <div className="rounded-[11px] border border-white/8 bg-[#201f1c] p-3.5 sm:p-4">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setCloudTtsOpen((v) => !v);
              }}
              aria-expanded={cloudTtsOpen}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-extrabold text-ink">
                    Cloud TTS (BYOK)
                  </span>
                  {prefs.ttsTier === 'byok' ? (
                    <StatusChip tone="teal">Active</StatusChip>
                  ) : hasTtsKey ? (
                    <StatusChip tone="neutral">Key saved</StatusChip>
                  ) : null}
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug text-pretty text-ink-muted">
                  Optional OpenAI-compatible speech endpoint, stored locally in this browser.
                </p>
              </div>
              <ChevronDown
                size={18}
                className={`shrink-0 text-ink-muted transition-transform ${cloudTtsOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {cloudTtsOpen && (
            <div className="mt-3 space-y-3 border-t border-white/8 pt-3">
              <div className="flex items-center justify-between gap-3 rounded-[9px] bg-[#1a1917] px-3 py-2">
                <span className="text-[12px] font-semibold text-ink-muted">
                  {hasTtsKey ? 'Use Cloud TTS as active voice' : 'Add an API key below to enable'}
                </span>
                <button
                  type="button"
                  disabled={!hasTtsKey}
                  onClick={() => {
                    triggerHaptic('light');
                    onUpdate({
                      ttsTier: prefs.ttsTier === 'byok' ? 'os' : 'byok',
                      ttsVoiceId: prefs.ttsTier === 'byok' ? undefined : prefs.byokTts?.voice ?? 'onyx',
                    });
                  }}
                  aria-pressed={prefs.ttsTier === 'byok'}
                  className={`min-h-[40px] shrink-0 rounded-[8px] px-3 text-[12px] font-bold transition-colors disabled:opacity-40 sm:min-h-[34px] ${
                    prefs.ttsTier === 'byok'
                      ? 'bg-[#7fbf45] text-[#142009]'
                      : 'bg-[#34312d] text-ink hover:bg-[#413d38]'
                  }`}
                >
                  {prefs.ttsTier === 'byok' ? 'Active' : 'Enable'}
                </button>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                    Voice
                  </span>
                  <select
                    value={prefs.byokTts?.voice ?? 'onyx'}
                    onChange={(e) => {
                      updateByokTts({ voice: e.target.value });
                      if (prefs.ttsTier === 'byok') onUpdate({ ttsVoiceId: e.target.value });
                    }}
                    aria-label="BYOK Cloud TTS voice"
                    className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 text-[16px] sm:min-h-[38px] sm:px-2.5 sm:text-[12.5px]"
                  >
                    {['onyx', 'alloy', 'nova', 'echo', 'shimmer'].map((v) => (
                      <option key={v} value={v}>
                        {v[0]!.toUpperCase() + v.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                    Model
                  </span>
                  <input
                    type="text"
                    value={prefs.byokTts?.model ?? ''}
                    onChange={(e) => updateByokTts({ model: e.target.value || undefined })}
                    placeholder="tts-1"
                    className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 text-[16px] sm:min-h-[38px] sm:px-2.5 sm:text-[12.5px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                    Endpoint URL
                  </span>
                  <input
                    type="url"
                    value={prefs.byokTts?.endpointUrl ?? ''}
                    onChange={(e) => updateByokTts({ endpointUrl: e.target.value.trim() || undefined })}
                    placeholder="https://api.openai.com/v1/audio/speech"
                    className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 text-[16px] sm:min-h-[38px] sm:px-2.5 sm:text-[12.5px]"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                  Cloud TTS API key
                </span>
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <KeyRound
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim"
                    />
                    <input
                      type={showTtsKey ? 'text' : 'password'}
                      value={prefs.byokTts?.apiKey ?? ''}
                      onChange={(e) => updateByokTts({ apiKey: e.target.value.trim() })}
                      placeholder="Paste TTS API key"
                      autoComplete="off"
                      spellCheck={false}
                      className="pb-input min-h-[44px] w-full rounded-[8px] py-2 pl-9 pr-11 text-[16px] sm:min-h-[40px] sm:text-[12.5px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTtsKey((v) => !v)}
                      aria-label={showTtsKey ? 'Hide TTS API key' : 'Show TTS API key'}
                      className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-muted hover:bg-white/[0.06] hover:text-ink sm:right-1 sm:h-9 sm:w-9"
                    >
                      {showTtsKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {hasTtsKey && (
                    <button
                      type="button"
                      aria-label="Clear Cloud TTS API key"
                      onClick={() => {
                        updateByokTts({ apiKey: '' });
                        if (prefs.ttsTier === 'byok') onUpdate({ ttsTier: 'os', ttsVoiceId: undefined });
                      }}
                      className="pb-btn-secondary inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[12px] font-bold hover:text-[#f27977] sm:min-h-[40px]"
                    >
                      <Trash2 size={14} />
                      <span className="hidden sm:inline">Clear</span>
                    </button>
                  )}
                </div>
              </label>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
                <button
                  type="button"
                  disabled={!hasTtsKey || Boolean(byokTtsTest?.busy)}
                  onClick={() => void handleTestByokTts()}
                  className="pb-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[8px] px-3.5 text-[12.5px] font-bold disabled:opacity-45 sm:min-h-[40px] sm:w-auto"
                >
                  {byokTtsTest?.busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
                  <span>Test connection</span>
                </button>
                {byokTtsTest && !byokTtsTest.busy && (
                  <span
                    className={`text-[12px] font-semibold ${byokTtsTest.ok ? 'text-[#a9d874]' : 'text-[#f59c99]'}`}
                    role="status"
                  >
                    {byokTtsTest.text}
                  </span>
                )}
              </div>

              <p className="text-[11.5px] leading-snug text-ink-muted">
                Endpoint must be an OpenAI-compatible{' '}
                <code className="break-all rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[11px] text-ink">
                  /v1/audio/speech
                </code>{' '}
                route (default <span className="break-all font-mono text-[11px]">https://api.openai.com/v1/audio/speech</span>).
                Model examples: <span className="font-mono text-[11px]">tts-1</span>,{' '}
                <span className="font-mono text-[11px]">gpt-4o-mini-tts</span>.
              </p>
            </div>
            )}
          </div>
        </SettingsCard>
        )}

        {/* Optional BYOK AI Coach */}
        {activeTab === 'coach' && (
        <SettingsCard
          icon={<Sparkles size={17} />}
          title="AI Coach"
          subtitle="The built-in coach works offline for free. Add a provider key below to unlock deeper AI explanations."
          right={<StatusChip tone={hasKey ? 'teal' : 'neutral'}>{hasKey ? 'Key saved' : 'Not configured'}</StatusChip>}
        >
          <div className="pb-subcard rounded-[10px] px-3.5 py-2">
            <ToggleRow
              title="Ask AI automatically"
              description="Automatically enrich Game Review coach notes using your configured AI provider."
              checked={Boolean(prefs.aiCoachAutoExplain)}
              onChange={() => onUpdate({ aiCoachAutoExplain: !prefs.aiCoachAutoExplain })}
            />
          </div>

          {/* 1. Provider presets */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                1. Choose Provider
              </span>
              <span className="text-[11px] font-medium text-ink-dim">
                Auto-fills endpoint &amp; models
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {BYOK_PROVIDER_PRESETS.map((preset) => {
                const selected = preset.id === activePresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      triggerHaptic('light');
                      handleSelectByokPreset(preset.id);
                    }}
                    className={`flex min-h-[54px] flex-col items-start justify-center rounded-[10px] border px-3 py-2 text-left transition-colors last:odd:col-span-2 sm:last:odd:col-span-1 ${
                      selected
                        ? 'border-[#7fbf45] bg-[#252e1e] text-ink'
                        : 'border-white/8 bg-[#201f1c] text-ink-muted hover:border-white/18 hover:text-ink'
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1.5">
                      <span className="truncate text-[12.5px] font-extrabold leading-tight">
                        {preset.name}
                      </span>
                      {selected && <Check size={14} className="shrink-0 text-[#a9d874]" />}
                    </span>
                    {preset.hasFreeTier ? (
                      <span
                        className={`mt-1 inline-flex items-center rounded-[4px] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.04em] leading-none ${
                          selected
                            ? 'bg-[#7fbf45]/25 text-[#c8ee9e]'
                            : 'bg-[#2a3324] text-[#a9d874]'
                        }`}
                      >
                        {preset.badge ?? 'Free tier'}
                      </span>
                    ) : (
                      <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.04em] text-ink-dim">
                        {preset.id === 'custom' ? 'Any URL' : 'Paid API'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. API Key */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                2. API key {activePreset.apiKeyOptional ? '(optional)' : ''}
              </span>
              {activePreset.keyUrl && (
                <a
                  href={activePreset.keyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="-mr-2 inline-flex min-h-[44px] items-center gap-1 rounded-[6px] px-2 text-[12px] font-bold text-[#a9d874] hover:underline sm:min-h-[28px] sm:text-[11.5px]"
                >
                  <span>{activePreset.hasFreeTier ? 'Get free API key' : 'Get API key'}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              )}
            </div>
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
                  placeholder={
                    activePreset.apiKeyOptional
                      ? 'Enter "ollama" (no key needed)'
                      : `Paste ${activePreset.name} API key`
                  }
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="AI Coach API key"
                  className="pb-input min-h-[44px] w-full rounded-[8px] py-2 pl-9 pr-11 text-[16px] sm:min-h-[40px] sm:text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink sm:right-1 sm:h-9 sm:w-9"
                >
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {hasKey && (
                <button
                  type="button"
                  aria-label="Clear AI Coach API key"
                  onClick={() => updateByok({ apiKey: '' })}
                  className="pb-btn-secondary inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-3 py-2 text-[12px] font-bold hover:text-[#f27977] sm:min-h-[40px]"
                >
                  <Trash2 size={14} />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              )}
            </div>
            {activePreset.keyHint && (
              <p className="mt-1.5 text-[11.5px] leading-snug text-pretty text-ink-muted">
                {activePreset.keyHint}
              </p>
            )}
          </div>

          {/* 3. Model dropdown + live fetch + custom input */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                3. Model
                {freeModelCount > 0 ? (
                  <span className="ml-1.5 rounded-[4px] bg-[#2a3324] px-1.5 py-0.5 text-[10px] font-bold text-[#a9d874]">
                    {freeModelCount} free
                  </span>
                ) : null}
              </span>
              <div className="flex items-center gap-1.5">
                {activePreset.modelsUrl || activePresetId === 'custom' ? (
                  <button
                    type="button"
                    disabled={byokModelsState.busy}
                    onClick={() => void handleRefreshByokModels()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[7px] border border-white/10 bg-[#201f1c] px-3 text-[11.5px] font-bold text-ink-muted transition-colors hover:border-white/20 hover:text-ink disabled:opacity-50 sm:min-h-[32px] sm:px-2.5 sm:text-[11px]"
                  >
                    {byokModelsState.busy ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <RefreshCw size={12} />
                    )}
                    <span>
                      {byokModelsState.presetId === activePresetId && byokModelsState.fetched
                        ? 'Refresh'
                        : 'Load live list'}
                    </span>
                  </button>
                ) : null}
                {presetModelOptions.length > 0 && activePresetId !== 'custom' && (
                  <button
                    type="button"
                    onClick={() => setCustomModelMode((v) => !v)}
                    className="inline-flex min-h-[44px] items-center rounded-[7px] border border-white/10 bg-[#201f1c] px-3 text-[11.5px] font-bold text-ink-muted transition-colors hover:border-white/20 hover:text-ink sm:min-h-[32px] sm:border-transparent sm:bg-transparent sm:px-1.5 sm:text-[11px]"
                  >
                    {showCustomModelInput ? 'Dropdown' : 'Custom ID'}
                  </button>
                )}
              </div>
            </div>

            {!showCustomModelInput && presetModelOptions.length > 0 ? (
              <select
                value={isModelInOptions ? currentModelValue : '__custom__'}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  if (nextVal === '__custom__') {
                    setCustomModelMode(true);
                    return;
                  }
                  setCustomModelMode(false);
                  updateByok({
                    presetId: activePreset.id,
                    provider: activePreset.provider,
                    model: nextVal,
                  });
                }}
                aria-label="AI Coach model"
                className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 text-[16px] sm:min-h-[40px] sm:text-[13px]"
              >
                {presetModelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.free ? `[FREE] ${m.label}` : m.label}
                  </option>
                ))}
                <option value="__custom__">Custom model ID…</option>
              </select>
            ) : (
              <input
                type="text"
                value={prefs.byokCoach?.model ?? ''}
                onChange={(e) =>
                  updateByok({
                    presetId: activePreset.id,
                    provider: activePreset.provider,
                    model: e.target.value || undefined,
                  })
                }
                placeholder={activePreset.defaultModel}
                aria-label="Custom AI Coach model ID"
                autoComplete="off"
                spellCheck={false}
                className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 font-mono text-[16px] sm:min-h-[40px] sm:text-[13px]"
              />
            )}

            {byokModelsState.presetId === activePresetId && byokModelsState.error && (
              <p className="text-[11.5px] leading-snug text-[#f59c99]" role="status">
                {byokModelsState.error}
              </p>
            )}
            {byokModelsState.presetId === activePresetId &&
              byokModelsState.fetched &&
              byokModelsState.items.length > 0 && (
                <p className="text-[11px] leading-snug text-[#a9d874]" role="status">
                  Loaded {byokModelsState.items.length} models from {activePreset.name}
                  {freeModelCount > 0 ? ' (free models sorted first).' : '.'}
                </p>
              )}
          </div>

          {/* 4. Thinking level */}
          <div className="pb-subcard space-y-2 rounded-[10px] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                4. Thinking level
              </span>
              <span className="rounded-[5px] bg-[#34312d] px-2 py-0.5 text-[10.5px] font-bold text-ink-muted">
                {activeThinkingMeta.label}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="AI Coach thinking level"
              className="grid grid-cols-3 gap-1.5 sm:grid-cols-6"
            >
              {BYOK_THINKING_LEVELS.map((opt) => {
                const active = opt.id === thinkingLevel;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      triggerHaptic('light');
                      updateByok({ thinkingLevel: opt.id });
                    }}
                    className={`min-h-[44px] rounded-[8px] border px-2 text-[12px] font-bold transition-colors sm:min-h-[40px] ${
                      active
                        ? 'border-[#7fbf45] bg-[#7fbf45] text-[#142009]'
                        : 'border-white/8 bg-[#1c1b19] text-ink-muted hover:border-white/20 hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11.5px] leading-snug text-pretty text-ink-muted">
              {activeThinkingMeta.hint} Note: not every model accepts custom thinking settings — use{' '}
              <span className="font-semibold text-ink">Default</span> if a provider rejects it.
            </p>
          </div>

          {/* 5. Endpoint URL (auto-filled, editable for OpenAI-compatible) */}
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                Endpoint URL
              </span>
              {provider !== 'gemini' &&
                activePresetId !== 'custom' &&
                prefs.byokCoach?.endpointUrl &&
                prefs.byokCoach.endpointUrl !== activePreset.endpointUrl && (
                  <button
                    type="button"
                    onClick={() => updateByok({ endpointUrl: activePreset.endpointUrl })}
                    className="inline-flex min-h-[32px] items-center text-[11px] font-bold text-[#a9d874] hover:underline"
                  >
                    Reset to default
                  </button>
                )}
            </div>
            {provider === 'gemini' ? (
              <div className="min-w-0 overflow-hidden rounded-[8px] border border-white/8 bg-[#1c1b19] px-3 py-2.5 font-mono text-[11.5px] leading-relaxed break-all text-ink-muted sm:text-[12px]">
                {activePreset.endpointUrl}/models/{currentModelValue}:generateContent
              </div>
            ) : (
              <input
                type="url"
                value={effectiveEndpointUrl}
                onChange={(e) => updateByok({ endpointUrl: e.target.value.trim() || undefined })}
                placeholder={activePreset.endpointUrl}
                aria-label="AI Coach endpoint URL"
                className="pb-input min-h-[44px] w-full rounded-[8px] px-3 py-2 font-mono text-[16px] sm:min-h-[40px] sm:text-[12.5px]"
              />
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
            <button
              type="button"
              disabled={!hasKey || byokTest?.busy}
              onClick={() => void handleTestByok()}
              className="pb-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[8px] px-3.5 text-[12.5px] font-bold disabled:opacity-45 sm:min-h-[40px] sm:w-auto"
            >
              {byokTest?.busy ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
              <span>Test connection</span>
            </button>
            {byokTest && !byokTest.busy && (
              <span className={`text-[12px] font-semibold ${byokTest.ok ? 'text-[#a9d874]' : 'text-[#f59c99]'}`} role="status">
                {byokTest.text}
              </span>
            )}
          </div>

          <div className="pb-subcard flex items-start gap-2.5 rounded-[9px] px-3 py-2.5 text-[11.5px] leading-relaxed text-pretty text-ink-muted">
            <KeyRound size={14} className="mt-0.5 shrink-0 text-[#a9d874]" />
            <span>
              Your key never leaves this device except in direct requests to the provider you choose. Leave
              this empty to keep using the free offline coach.
            </span>
          </div>
        </SettingsCard>
        )}

        {/* Data & Privacy */}
        {activeTab === 'data' && (
        <SettingsCard
          icon={<Database size={17} />}
          title="Data & privacy"
          subtitle="Everything stays in this browser — no account, no cloud sync. API keys are never included in backups."
        >
          {dataNotice && (
            <div
              role="status"
              className={`rounded-[8px] border px-3 py-2.5 text-[12.5px] font-semibold ${
                dataNotice.tone === 'ok'
                  ? 'border-[#7fbf45]/40 bg-[#252e1e] text-[#d9f0ba]'
                  : 'border-[#ca3431]/40 bg-[#3a1f1e] text-[#f5b4b2]'
              }`}
            >
              {dataNotice.text}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => void handleExport()}
              className="pb-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[9px] px-3.5 text-[13px] font-extrabold sm:px-4"
            >
              <Download size={16} />
              <span>Export backup</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[9px] px-3.5 text-[13px] font-extrabold sm:px-4"
            >
              <Upload size={16} />
              <span>Import backup</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              aria-label="Import backup JSON file"
              className="sr-only"
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
          </div>

          <p className="text-[12px] text-ink-muted tabular-nums">
            {storageSummary
              ? `Saved locally: ${storageSummary.games} reviewed game${storageSummary.games === 1 ? '' : 's'} · ~${(storageSummary.bytes / 1024).toFixed(1)} KB used.`
              : 'Checking local storage…'}
          </p>

          <div className="border-t border-white/8 pt-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-ink">Clear all local data</div>
                <div className="mt-0.5 text-[11.5px] leading-snug text-pretty text-ink-muted">
                  Deletes saved games, bot stars, puzzle and lesson progress, and settings from this browser.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClearDialogOpen(true)}
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-[8px] border border-[#ca3431]/45 bg-[#3a1f1e] px-3.5 text-[12.5px] font-extrabold text-[#f5b4b2] hover:bg-[#4a2524] sm:min-h-[40px] sm:w-auto"
              >
                <Trash2 size={15} />
                <span>Clear data</span>
              </button>
            </div>
          </div>
        </SettingsCard>
        )}
      </div>

      {/* Mobile-only App Updates card (under Backup & Data tab) */}
      {activeTab === 'data' && (
      <div className="mt-3.5 md:hidden">
        <SettingsCard
          icon={<Download size={17} />}
          title="App updates"
          subtitle="Check GitHub Releases for a newer Android APK."
          right={<StatusChip tone="neutral">v{CURRENT_APP_VERSION}</StatusChip>}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={updateCheck.busy}
              onClick={() => void handleCheckForUpdate()}
              className="pb-btn-secondary inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[9px] px-4 text-[13px] font-extrabold disabled:opacity-60"
            >
              <RefreshCw size={15} className={updateCheck.busy ? 'animate-spin' : ''} />
              <span>{updateCheck.busy ? 'Checking…' : 'Check for update'}</span>
            </button>
            {updateCheck.result?.status === 'update-available' && (
              <a
                href={updateCheck.result.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pb-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[9px] px-4 text-[13px] font-extrabold text-white"
              >
                {updateCheck.result.apkName ? <Download size={15} /> : <ExternalLink size={15} />}
                <span>{updateCheck.result.apkName ? 'Download APK' : 'View release'}</span>
              </a>
            )}
          </div>

          <div role="status" aria-live="polite">
            {updateCheck.error && (
              <div className="rounded-[8px] border border-[#ca3431]/40 bg-[#3a1f1e] px-3 py-2 text-[12px] font-semibold text-[#f5b4b2]">
                {updateCheck.error}
              </div>
            )}
            {updateCheck.result?.status === 'up-to-date' && (
              <div className="flex items-center gap-2 rounded-[8px] border border-[#7fbf45]/40 bg-[#252e1e] px-3 py-2 text-[12px] font-semibold text-[#d9f0ba]">
                <Check size={14} className="shrink-0 text-[#a9d874]" />
                <span>You&apos;re up to date (v{updateCheck.result.currentVersion}).</span>
              </div>
            )}
            {updateCheck.result?.status === 'update-available' && (
              <div className="space-y-1 rounded-[8px] border border-[#7fbf45]/45 bg-[#252e1e] px-3 py-2.5 text-[12px] text-[#d9f0ba]">
                <div className="font-extrabold">
                  Update available: v{updateCheck.result.latestVersion}
                </div>
                {updateCheck.result.releaseNotes && (
                  <p className="line-clamp-2 text-[11.5px] font-medium text-[#d9f0ba]/80">
                    {updateCheck.result.releaseNotes}
                  </p>
                )}
              </div>
            )}
          </div>
        </SettingsCard>
      </div>
      )}

      {/* Mobile footer action — Reset stays reachable from every tab without crowding the top */}
      <div className="mt-4 flex flex-col items-center gap-2 sm:hidden">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setResetDialogOpen(true);
          }}
          className="pb-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[11px] px-4 text-[13px] font-bold text-ink-muted"
        >
          <RedoIcon size={16} />
          <span>Reset settings to defaults</span>
        </button>
        <p className="text-center text-[11px] text-ink-dim">
          Changes save automatically on this device.
        </p>
      </div>

      {/* Reset confirmation (portaled to body so scrim covers mobile header and tab bar) */}
      {resetDialogOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
          onPointerDown={() => setResetDialogOpen(false)}
          className="pb-backdrop-enter fixed inset-0 z-[70] flex items-end justify-center overflow-hidden overscroll-contain bg-black/76 p-0 sm:items-center sm:p-4 sm:backdrop-blur-sm"
        >
          <div
            ref={resetDialogRef}
            onPointerDown={(e) => e.stopPropagation()}
            className="pb-dialog-enter w-full max-w-[400px] overscroll-contain rounded-t-[28px] border border-white/10 bg-[#262421] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:rounded-[16px] sm:p-5"
          >
            <div className="mx-auto mb-3.5 h-1 w-9 rounded-full bg-white/18 sm:hidden" aria-hidden="true" />
            <h2 id="reset-dialog-title" className="text-[17px] font-extrabold text-balance text-ink">
              Reset settings to defaults?
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-pretty text-ink-muted">
              Your saved games, bot stars and puzzle progress are not affected. API keys are kept unless you choose otherwise.
            </p>
            <label className="mt-4 flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[10px] bg-[#1f1e1c] px-3.5 py-2.5 text-[12.5px] text-ink">
              <input
                type="checkbox"
                checked={resetIncludeKeys}
                onChange={(e) => setResetIncludeKeys(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[#ca3431]"
              />
              <span>Also clear my AI Coach and Cloud TTS API keys</span>
            </label>
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end sm:gap-2">
              <button
                type="button"
                onClick={() => { setResetDialogOpen(false); setResetIncludeKeys(false); }}
                className="pb-btn-secondary min-h-[48px] rounded-[10px] px-4 text-[13px] font-bold sm:min-h-[40px] sm:rounded-[8px]"
              >
                Cancel
              </button>
              <button
                type="button"
                data-autofocus
                onClick={confirmReset}
                className="min-h-[48px] rounded-[10px] bg-[#ca3431] px-4 text-[13px] font-extrabold text-white sm:min-h-[40px] sm:rounded-[8px]"
              >
                Reset settings
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Clear data confirmation (portaled to body so scrim covers mobile header and tab bar) */}
      {clearDialogOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="clear-dialog-title"
          onPointerDown={() => setClearDialogOpen(false)}
          className="pb-backdrop-enter fixed inset-0 z-[70] flex items-end justify-center overflow-hidden overscroll-contain bg-black/76 p-0 sm:items-center sm:p-4 sm:backdrop-blur-sm"
        >
          <div
            ref={clearDialogRef}
            onPointerDown={(e) => e.stopPropagation()}
            className="pb-dialog-enter w-full max-w-[400px] overscroll-contain rounded-t-[28px] border border-white/10 bg-[#262421] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:rounded-[16px] sm:p-5"
          >
            <div className="mx-auto mb-3.5 h-1 w-9 rounded-full bg-white/18 sm:hidden" aria-hidden="true" />
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={20} className="shrink-0 text-[#f5b4b2]" />
              <h2 id="clear-dialog-title" className="text-[17px] font-extrabold text-balance text-ink">
                Clear all local data?
              </h2>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-pretty text-ink-muted">
              This permanently deletes all saved games, bot stars, puzzle and lesson progress, and settings on this device. This cannot be undone — export a backup first if you want to keep them.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex sm:justify-end sm:gap-2">
              <button
                type="button"
                data-autofocus
                onClick={() => setClearDialogOpen(false)}
                className="pb-btn-secondary min-h-[48px] rounded-[10px] px-4 text-[13px] font-bold sm:min-h-[40px] sm:rounded-[8px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmClearData()}
                className="min-h-[48px] rounded-[10px] bg-[#ca3431] px-4 text-[13px] font-extrabold text-white sm:min-h-[40px] sm:rounded-[8px]"
              >
                Delete everything
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
