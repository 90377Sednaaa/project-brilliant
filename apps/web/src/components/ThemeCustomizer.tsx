'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BOARD_THEMES,
  BOARD_THEME_MAP,
  DEFAULT_ARROW_HUE,
  DEFAULT_ARROW_OPACITY,
  DEFAULT_HIGHLIGHT_OPACITY,
  HIGHLIGHT_RED_HEX,
  PIECE_SETS,
  SOUND_PACKS,
  arrowColorForHue,
  getPieceAssetUrl,
  normalizeArrowHue,
  normalizeArrowOpacity,
  normalizeHighlightOpacity,
  type BoardThemeId,
  type PieceSetId,
  type SoundPackId,
} from '@project-brilliant/chess-core';
import { Check, ChevronDown, FolderOpen, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import { ALL_SOUND_KEYS, audioEngine, matchSoundKeyFromFilename } from '@/lib/audio-engine';
import {
  DEFAULT_ANIMATION_FEEL,
  PIECE_ANIMATION_LIST,
  resolvePieceAnimationPreset,
  type PieceAnimationStyle,
} from '@/lib/piece-animations';
import {
  deleteCustomSoundPack,
  loadCustomSoundPack,
  saveCustomSoundPack,
  type StoredCustomSoundCue,
  type StoredCustomSoundPack,
  type UserPreferences,
} from '@/lib/storage';
import { BoardArrowOverlay } from './BoardArrowOverlay';
import { ThemesIcon } from './NavIcons';
import { PieceAnimationPreview } from './PieceAnimationPreview';

interface ThemeCustomizerProps {
  prefs: UserPreferences;
  onUpdate: (patch: Partial<UserPreferences>) => void;
}

const ARROW_HUE_PRESETS = [
  { hue: 94, name: 'Fairway green' },
  { hue: 176, name: 'Teal' },
  { hue: 210, name: 'Sky blue' },
  { hue: 245, name: 'Indigo' },
  { hue: 285, name: 'Violet' },
  { hue: 325, name: 'Magenta' },
  { hue: 8, name: 'Coral' },
  { hue: 32, name: 'Amber' },
] as const;

export function ThemeCustomizer({ prefs, onUpdate }: ThemeCustomizerProps) {
  const [activeTab, setActiveTab] = useState<'boards' | 'arrows' | 'pieces' | 'sounds'>('boards');
  const [animReplayKey, setAnimReplayKey] = useState(0);
  const [customImportOpen, setCustomImportOpen] = useState(false);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [customPack, setCustomPack] = useState<StoredCustomSoundPack | null>(null);
  const [importStatus, setImportStatus] = useState<{ kind: 'idle' | 'ok' | 'error'; message: string }>({
    kind: 'idle',
    message: '',
  });
  const playTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadCustomSoundPack().then(setCustomPack);
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
    return () => {
      if (playTimerRef.current !== null) window.clearTimeout(playTimerRef.current);
    };
  }, []);

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const cues: Record<string, StoredCustomSoundCue> = {};
    let inferredName = 'Custom Sound Pack';

    for (const file of files) {
      const key = matchSoundKeyFromFilename(file.name);
      if (!key || cues[key]) continue;
      if (inferredName === 'Custom Sound Pack') {
        const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
        if (rel && rel.includes('/')) {
          const folder = rel.split('/')[0]?.trim();
          if (folder) inferredName = folder;
        }
      }
      const data = await file.arrayBuffer();
      cues[key] = {
        name: file.name,
        mimeType: file.type || 'audio/mpeg',
        data,
      };
    }

    const matchedKeys = Object.keys(cues);
    if (matchedKeys.length === 0) {
      setImportStatus({
        kind: 'error',
        message: 'No matching chess cue filenames found (e.g. Move.mp3, Capture.mp3, Check.mp3).',
      });
      return;
    }

    const saved: StoredCustomSoundPack = {
      name: inferredName,
      updatedAt: Date.now(),
      cues,
    };

    try {
      await saveCustomSoundPack(saved);
      setCustomPack(saved);
      audioEngine.invalidateCustomPack();
      onUpdate({ soundPackId: 'custom' });
      audioEngine.setPack('custom');
      triggerSoundPreview('custom', 'Move');
      setImportStatus({
        kind: 'ok',
        message: `Imported ${matchedKeys.length}/${ALL_SOUND_KEYS.length} cues (${matchedKeys.join(', ')}).`,
      });
    } catch {
      setImportStatus({
        kind: 'error',
        message: 'Could not save custom sounds in browser storage.',
      });
    }
  };

  const handleRemoveCustomPack = async () => {
    await deleteCustomSoundPack();
    setCustomPack(null);
    audioEngine.invalidateCustomPack();
    setImportStatus({ kind: 'idle', message: '' });
    if (prefs.soundPackId === 'custom') {
      onUpdate({ soundPackId: 'classic' });
      audioEngine.setPack('classic');
    }
  };

  const triggerSoundPreview = (packId: SoundPackId, cue: 'Move' | 'Capture' | 'Castle') => {
    if (packId === 'muted') return;
    void audioEngine.play(cue, packId);
    setPlayingKey(`${packId}:${cue}`);
    if (playTimerRef.current !== null) window.clearTimeout(playTimerRef.current);
    playTimerRef.current = window.setTimeout(() => setPlayingKey(null), 650);
  };

  const arrowHue = normalizeArrowHue(prefs.arrowHue);
  const arrowColor = arrowColorForHue(arrowHue, 'best');
  const arrowOpacity = normalizeArrowOpacity(prefs.arrowOpacity);
  const arrowPct = Math.round(arrowOpacity * 100);
  const highlightOpacity = normalizeHighlightOpacity(prefs.highlightOpacity);
  const highlightPct = Math.round(highlightOpacity * 100);
  const previewTheme = BOARD_THEME_MAP[prefs.boardThemeId] ?? BOARD_THEME_MAP['classic-green'];
  const validHex = (hex: string | undefined, fallback: string) =>
    hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
  const safeLightHex = validHex(prefs.customLightHex, previewTheme.lightSquare);
  const safeDarkHex = validHex(prefs.customDarkHex, previewTheme.darkSquare);
  const previewLight = prefs.useCustomBoardColors ? safeLightHex : previewTheme.lightSquare;
  const previewDark = prefs.useCustomBoardColors ? safeDarkHex : previewTheme.darkSquare;
  const previewCoordLight = prefs.useCustomBoardColors ? safeDarkHex : previewTheme.coordLight;
  const previewCoordDark = prefs.useCustomBoardColors ? safeLightHex : previewTheme.coordDark;
  const { enabled: animEnabled, preset: activeAnimPreset, feel: animFeel } =
    resolvePieceAnimationPreset(prefs);

  const handleSelectAnimStyle = (style: PieceAnimationStyle) => {
    const nextPreset = PIECE_ANIMATION_LIST.find((p) => p.id === style);
    onUpdate({
      pieceAnimationsEnabled: true,
      pieceAnimationStyle: style,
      moveAnimationSpeed: style === 'fast' ? 'fast' : 'normal',
      expressiveAnimations:
        style === 'natural' || style === 'arcade' || style === 'dynamic' || style === 'playful',
      ...(nextPreset ? { captureScalePct: nextPreset.defaultCaptureScalePct } : {}),
    });
    setAnimReplayKey((k) => k + 1);
  };

  const isFeelCustom =
    animFeel.dragSwayEnabled !== DEFAULT_ANIMATION_FEEL.dragSwayEnabled ||
    animFeel.dragSwayStrength !== DEFAULT_ANIMATION_FEEL.dragSwayStrength ||
    animFeel.pieceBouncinessEnabled !== DEFAULT_ANIMATION_FEEL.pieceBouncinessEnabled ||
    animFeel.motionBlurStrength !== DEFAULT_ANIMATION_FEEL.motionBlurStrength ||
    animFeel.captureScalePct !== activeAnimPreset.defaultCaptureScalePct;

  const handleToggleAnimEnabled = () => {
    const next = !animEnabled;
    onUpdate({
      pieceAnimationsEnabled: next,
      moveAnimationSpeed: next
        ? activeAnimPreset.id === 'fast'
          ? 'fast'
          : 'normal'
        : 'instant',
    });
    if (next) setAnimReplayKey((k) => k + 1);
  };

  return (
    <div className="mx-auto max-w-[1040px] space-y-6 px-4 py-4 sm:space-y-10 sm:px-8 sm:py-8">
      <div className="hidden items-start gap-3.5 md:flex">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#252d20] sm:h-12 sm:w-12">
          <ThemesIcon size={28} />
        </span>
        <div>
          <h1 className="text-[25px] font-extrabold tracking-[-0.025em] text-ink">
            Themes &amp; Audio
          </h1>
          <p className="mt-1.5 max-w-[65ch] text-[13.5px] leading-relaxed text-ink-muted">
            Customize board colors, the pointing-arrow hue, open-licensed vector piece sets, and
            real recorded game sounds. Changes apply immediately and save offline.
          </p>
        </div>
      </div>

      {/* Mobile-only category tabs */}
      <div
        role="tablist"
        aria-label="Theme customization sections"
        className="grid grid-cols-4 gap-1 rounded-[12px] border border-white/8 bg-[#1e1d1a] p-1 md:hidden"
      >
        {(
          [
            { id: 'boards', label: 'Boards' },
            { id: 'arrows', label: 'Arrows' },
            { id: 'pieces', label: 'Pieces' },
            { id: 'sounds', label: 'Sounds' },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`theme-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] rounded-[9px] text-[12.5px] font-extrabold transition-colors ${
                selected
                  ? 'bg-[#364429] text-[#d9f0ba] ring-1 ring-[#7fbf45]/45'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Board Themes */}
      <section id="theme-panel-boards" className={activeTab === 'boards' ? 'block' : 'hidden md:block'}>
        <div className="mb-4 flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-white/[0.06] pb-3">
          <div>
            <h2 className="text-[17px] font-extrabold tracking-[-0.015em] text-ink">
              Board Themes
            </h2>
            <p className="mt-0.5 text-[12.5px] text-ink-muted">
              True-proportion square previews paired with your active piece set.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.useCustomBoardColors}
            onClick={() => onUpdate({ useCustomBoardColors: !prefs.useCustomBoardColors })}
            className="inline-flex shrink-0 items-center gap-2.5 text-[13px] font-semibold text-ink-muted hover:text-ink"
          >
            <span
              className="pb-toggle"
              data-checked={prefs.useCustomBoardColors}
              aria-hidden="true"
            />
            <span>Custom colors</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {BOARD_THEMES.map((theme) => {
            const active = !prefs.useCustomBoardColors && prefs.boardThemeId === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onUpdate({
                    boardThemeId: theme.id as BoardThemeId,
                    useCustomBoardColors: false,
                  })
                }
                className={`pb-theme-card group relative flex flex-col rounded-[12px] border p-2.5 text-left ${
                  active
                    ? 'border-[#7fbf45] bg-[#252d20] ring-1 ring-[#7fbf45]/40'
                    : 'border-white/8 bg-[#262421] hover:border-white/22 hover:bg-[#2c2a27]'
                }`}
              >
                {/* True square 4x4 mini-board with theme border, coordinates & active pieces */}
                <div
                  className="relative aspect-square w-full overflow-hidden rounded-[8px] border-2"
                  style={{ borderColor: theme.border }}
                >
                  <div className="grid h-full w-full grid-cols-4 grid-rows-4">
                    {Array.from({ length: 16 }).map((_, i) => {
                      const row = Math.floor(i / 4);
                      const col = i % 4;
                      const isLight = (row + col) % 2 === 0;
                      const coordColor = isLight ? theme.coordLight : theme.coordDark;
                      return (
                        <div
                          key={i}
                          className="relative flex items-center justify-center"
                          style={{
                            backgroundColor: isLight ? theme.lightSquare : theme.darkSquare,
                          }}
                        >
                          {row === 0 && col === 0 && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-[3px] top-[1px] font-mono text-[8px] font-extrabold leading-none opacity-85"
                              style={{ color: coordColor }}
                            >
                              4
                            </span>
                          )}
                          {row === 3 && col === 0 && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-[3px] top-[1px] font-mono text-[8px] font-extrabold leading-none opacity-85"
                              style={{ color: coordColor }}
                            >
                              1
                            </span>
                          )}
                          {row === 3 && col === 3 && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute bottom-[1px] right-[3px] font-mono text-[8px] font-extrabold leading-none opacity-85"
                              style={{ color: coordColor }}
                            >
                              d
                            </span>
                          )}
                          {row === 0 && col === 1 && (
                            <img
                              src={getPieceAssetUrl(prefs.pieceSetId, 'bK')}
                              alt=""
                              aria-hidden="true"
                              draggable={false}
                              className="h-[82%] w-[82%] select-none transition-transform duration-150 group-hover:scale-105"
                            />
                          )}
                          {row === 2 && col === 2 && (
                            <img
                              src={getPieceAssetUrl(prefs.pieceSetId, 'wN')}
                              alt=""
                              aria-hidden="true"
                              draggable={false}
                              className="h-[82%] w-[82%] select-none transition-transform duration-150 group-hover:scale-105"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {active && (
                    <span className="pb-badge-pop absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#7fbf45] text-[#141311] shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
                  <span className="truncate text-[13px] font-bold text-ink">{theme.name}</span>
                  <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
                    <span
                      className="h-3 w-3 rounded-full border border-black/25"
                      style={{ backgroundColor: theme.lightSquare }}
                    />
                    <span
                      className="h-3 w-3 rounded-full border border-black/25"
                      style={{ backgroundColor: theme.darkSquare }}
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {prefs.useCustomBoardColors && (
          <div className="pb-subcard pb-fade-slide-in mt-4 flex flex-wrap items-center gap-5 rounded-[12px] p-4">
            <label className="flex items-center gap-2.5 text-[13px] font-semibold text-ink">
              <span>Light square</span>
              <input
                type="color"
                value={prefs.customLightHex}
                onChange={(e) => onUpdate({ customLightHex: e.target.value })}
                className="h-11 w-11 cursor-pointer rounded border border-white/15 bg-transparent sm:h-8 sm:w-10"
              />
              <span className="font-mono text-[12px] font-medium text-ink-muted tabular-nums">
                {prefs.customLightHex}
              </span>
            </label>
            <label className="flex items-center gap-2.5 text-[13px] font-semibold text-ink">
              <span>Dark square</span>
              <input
                type="color"
                value={prefs.customDarkHex}
                onChange={(e) => onUpdate({ customDarkHex: e.target.value })}
                className="h-11 w-11 cursor-pointer rounded border border-white/15 bg-transparent sm:h-8 sm:w-10"
              />
              <span className="font-mono text-[12px] font-medium text-ink-muted tabular-nums">
                {prefs.customDarkHex}
              </span>
            </label>
          </div>
        )}
      </section>

      {/* Board Arrows */}
      <section id="theme-panel-arrows" aria-labelledby="board-arrows-heading" className={activeTab === 'arrows' ? 'block' : 'hidden md:block'}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-white/[0.06] pb-3">
          <div>
            <h2
              id="board-arrows-heading"
              className="text-[17px] font-extrabold tracking-[-0.015em] text-ink"
            >
              Board Arrows
            </h2>
            <p className="mt-0.5 max-w-[65ch] text-[12.5px] leading-relaxed text-ink-muted">
              Pick the hue for the engine&apos;s pointing arrow. Knight moves bend in an L along the
              two-square leg first.
            </p>
          </div>
          {(arrowHue !== DEFAULT_ARROW_HUE ||
            arrowOpacity !== DEFAULT_ARROW_OPACITY ||
            highlightOpacity !== DEFAULT_HIGHLIGHT_OPACITY) && (
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  arrowHue: DEFAULT_ARROW_HUE,
                  arrowOpacity: DEFAULT_ARROW_OPACITY,
                  highlightOpacity: DEFAULT_HIGHLIGHT_OPACITY,
                })
              }
              className="pb-btn-secondary rounded-[8px] px-3 py-1.5 text-[12px] font-bold"
            >
              Reset arrow settings
            </button>
          )}
        </div>

        <div className="pb-subcard grid gap-5 rounded-[12px] p-4 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-center sm:p-5">
          <div className="mx-auto w-[220px] max-w-full sm:mx-0">
            <div className="relative aspect-square w-full overflow-hidden rounded-[8px] border border-white/12">
              <div className="grid h-full w-full grid-cols-8 grid-rows-8" aria-hidden="true">
                {Array.from({ length: 64 }).map((_, i) => {
                  const row = Math.floor(i / 8);
                  const col = i % 8;
                  return (
                    <div
                      key={i}
                      style={{
                        backgroundColor: (row + col) % 2 === 0 ? previewLight : previewDark,
                      }}
                    />
                  );
                })}
              </div>
              <BoardArrowOverlay
                arrows={[{ orig: 'b1', dest: 'c3', brush: 'best' }]}
                orientation="white"
                arrowHue={arrowHue}
                arrowOpacity={arrowOpacity}
                highlights={['d4']}
                highlightOpacity={highlightOpacity}
              />
            </div>
            <p className="mt-2 text-center text-[11.5px] font-medium text-ink-dim">
              Arrow <span className="hidden md:inline">+ right-click tile </span>preview
            </p>
            <p className="mt-0.5 hidden text-center text-[11px] leading-tight text-ink-dim md:block">
              Shift green · Ctrl red/orange · Alt blue
            </p>
          </div>

          <div className="min-w-0 space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold text-ink">Presets</span>
                <span
                  className="rounded-[5px] border bg-[#1b1a18] px-2 py-0.5 font-mono text-[11px] font-bold text-ink-muted tabular-nums"
                  style={{ borderColor: `${arrowColor}66` }}
                >
                  {arrowColor.toUpperCase()}
                </span>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Arrow hue presets">
                {ARROW_HUE_PRESETS.map((preset) => {
                  const active = arrowHue === preset.hue;
                  return (
                    <button
                      key={preset.hue}
                      type="button"
                      aria-label={`${preset.name} (${preset.hue} degrees)`}
                      aria-pressed={active}
                      title={`${preset.name} · ${preset.hue}°`}
                      onClick={() => onUpdate({ arrowHue: preset.hue })}
                      className={`pb-press h-11 w-11 rounded-[8px] border border-white/15 transition-transform hover:scale-105 sm:h-8 sm:w-8 ${
                        active ? 'ring-2 ring-white/85 ring-offset-2 ring-offset-[#22211e]' : ''
                      }`}
                      style={{ backgroundColor: arrowColorForHue(preset.hue, 'best') }}
                    />
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="arrow-hue" className="text-[12.5px] font-bold text-ink">
                  Fine-tune hue
                </label>
                <span className="font-mono text-[12px] font-bold text-ink tabular-nums">
                  {arrowHue}°
                </span>
              </div>
              <input
                id="arrow-hue"
                type="range"
                min={0}
                max={359}
                step={1}
                value={arrowHue}
                aria-valuetext={`${arrowHue} degrees, ${arrowColor}`}
                onChange={(e) => onUpdate({ arrowHue: Number(e.target.value) })}
                className="pb-range pb-range-arrow w-full focus-visible:!outline-[var(--arrow-preview)]"
                style={{ ['--arrow-preview' as string]: arrowColor }}
              />
              <div className="mt-0.5 flex justify-between font-mono text-[11px] font-medium text-ink-dim tabular-nums">
                <span>0°</span>
                <span>180°</span>
                <span>359°</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="highlight-opacity" className="text-[12.5px] font-bold text-ink">
                  Red tile intensity
                </label>
                <span className="font-mono text-[12px] font-bold text-ink tabular-nums">
                  {highlightPct}%
                </span>
              </div>
              <input
                id="highlight-opacity"
                type="range"
                min={10}
                max={90}
                step={1}
                value={highlightPct}
                aria-valuetext={`${highlightPct} percent opacity`}
                onChange={(e) => onUpdate({ highlightOpacity: Number(e.target.value) / 100 })}
                className="pb-range pb-range-arrow w-full focus-visible:!outline-[var(--arrow-preview)]"
                style={{ ['--arrow-preview' as string]: HIGHLIGHT_RED_HEX }}
              />
              <div className="mt-0.5 flex justify-between font-mono text-[11px] font-medium text-ink-dim tabular-nums">
                <span>10% · lighter</span>
                <span>90% · stronger</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="arrow-opacity" className="text-[12.5px] font-bold text-ink">
                  Arrow intensity
                </label>
                <span className="font-mono text-[12px] font-bold text-ink tabular-nums">
                  {arrowPct}%
                </span>
              </div>
              <input
                id="arrow-opacity"
                type="range"
                min={20}
                max={100}
                step={1}
                value={arrowPct}
                aria-valuetext={`${arrowPct} percent opacity`}
                onChange={(e) => onUpdate({ arrowOpacity: Number(e.target.value) / 100 })}
                className="pb-range pb-range-arrow w-full focus-visible:!outline-[var(--arrow-preview)]"
                style={{ ['--arrow-preview' as string]: arrowColor }}
              />
              <div className="mt-0.5 flex justify-between font-mono text-[11px] font-medium text-ink-dim tabular-nums">
                <span>20% · subtle</span>
                <span>100% · bold</span>
              </div>
            </div>

            <p className="hidden text-[12px] leading-relaxed text-ink-muted md:block">
              Hue and intensity apply to the best-move arrow and your right-click arrows. Red tile
              intensity sets how strong the semi-transparent right-click highlight looks. Engine
              threats stay red so tactical ideas stay easy to tell apart.
            </p>
          </div>
        </div>
      </section>

      {/* Piece Sets */}
      <section id="theme-panel-pieces" className={activeTab === 'pieces' ? 'block' : 'hidden md:block'}>
        <div className="mb-4 border-b border-white/[0.06] pb-3">
          <h2 className="text-[17px] font-extrabold tracking-[-0.015em] text-ink">Piece Sets</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-muted">
            Previewed directly on your active board colors.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {PIECE_SETS.map((set) => {
            const active = prefs.pieceSetId === set.id;
            return (
              <button
                key={set.id}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdate({ pieceSetId: set.id as PieceSetId })}
                className={`pb-theme-card group relative flex flex-col rounded-[12px] border p-3 text-left ${
                  active
                    ? 'border-[#7fbf45] bg-[#252d20] ring-1 ring-[#7fbf45]/40'
                    : 'border-white/8 bg-[#262421] hover:border-white/22 hover:bg-[#2c2a27]'
                }`}
              >
                <div className="relative grid grid-cols-4 overflow-hidden rounded-[8px] border border-black/25">
                  {[
                    { code: 'wQ', light: true },
                    { code: 'wN', light: false },
                    { code: 'bK', light: true },
                    { code: 'bR', light: false },
                  ].map((item) => (
                    <div
                      key={item.code}
                      className="flex aspect-square items-center justify-center"
                      style={{ backgroundColor: item.light ? previewLight : previewDark }}
                    >
                      <img
                        src={getPieceAssetUrl(set.id as PieceSetId, item.code)}
                        alt=""
                        draggable={false}
                        className="h-[80%] w-[80%] transition-transform duration-150 group-hover:-translate-y-0.5"
                      />
                    </div>
                  ))}
                  {active && (
                    <span className="pb-badge-pop absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#7fbf45] text-[#141311] shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-bold text-ink">{set.name}</div>
                    <div className="truncate text-[11.5px] text-ink-dim">
                      {set.author} · {set.license}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Piece Animations (Chess.com-style list + live 3x3 preview) */}
        <div className="pb-subcard mt-5 rounded-[12px] p-4 sm:p-5">
          <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={animEnabled}
                  aria-label="Piece Animations"
                  onClick={handleToggleAnimEnabled}
                  className="pb-toggle shrink-0"
                  data-checked={animEnabled}
                />
                <span className="text-[15px] font-extrabold tracking-[-0.01em] text-ink">
                  Piece Animations
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Piece animation style"
                className={`mt-4 space-y-1 pl-1 transition-opacity ${
                  animEnabled ? 'opacity-100' : 'opacity-55'
                }`}
              >
                {PIECE_ANIMATION_LIST.map((opt) => {
                  const selected = activeAnimPreset.id === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectAnimStyle(opt.id)}
                      className="group flex w-full max-w-[260px] items-center gap-2.5 rounded-[7px] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                          selected
                            ? 'border-[#b8b4ab] bg-transparent'
                            : 'border-white/30 group-hover:border-white/50'
                        }`}
                        aria-hidden="true"
                      >
                        {selected && (
                          <span className="h-2 w-2 rounded-full bg-[#e8e4db]" />
                        )}
                      </span>
                      <span
                        className={`text-[13.5px] font-semibold transition-colors ${
                          selected ? 'text-ink' : 'text-ink-muted group-hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 max-w-[46ch] pl-3 text-[12px] leading-snug text-ink-muted">
                {animEnabled
                  ? activeAnimPreset.description
                  : 'Pieces move instantaneously with no slide, trail, capture burst, or drag sway.'}
              </p>
            </div>

            <div className="flex flex-col items-center sm:items-end">
              <PieceAnimationPreview
                enabled={animEnabled}
                preset={activeAnimPreset}
                feel={animFeel}
                lightSquare={previewLight}
                darkSquare={previewDark}
                lastMoveLight={previewTheme.lastMoveLight}
                lastMoveDark={previewTheme.lastMoveDark}
                coordLight={previewCoordLight}
                coordDark={previewCoordDark}
                pieceSetId={prefs.pieceSetId}
                replayKey={animReplayKey}
              />
            </div>
          </div>

          {/* Feel Tuning */}
          <div
            className={`mt-5 border-t border-white/8 pt-4 transition-opacity ${
              animEnabled ? 'opacity-100' : 'pointer-events-none opacity-45'
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-dim">
                Feel Tuning
              </span>
              {isFeelCustom && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({
                      dragSwayEnabled: DEFAULT_ANIMATION_FEEL.dragSwayEnabled,
                      dragSwayStrength: DEFAULT_ANIMATION_FEEL.dragSwayStrength,
                      pieceBouncinessEnabled: DEFAULT_ANIMATION_FEEL.pieceBouncinessEnabled,
                      motionBlurStrength: DEFAULT_ANIMATION_FEEL.motionBlurStrength,
                      captureScalePct: activeAnimPreset.defaultCaptureScalePct,
                    });
                    setAnimReplayKey((k) => k + 1);
                  }}
                  className="rounded-[6px] px-2 py-0.5 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink"
                >
                  Reset feel
                </button>
              )}
            </div>

            <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-bold text-ink">Drag Sway</div>
                    <div className="text-[11.5px] text-ink-muted">
                      Pendulum tilt &amp; swinging shadow when grabbing a piece.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={animFeel.dragSwayEnabled}
                    aria-label="Drag Sway"
                    onClick={() => onUpdate({ dragSwayEnabled: !animFeel.dragSwayEnabled })}
                    className="pb-toggle shrink-0"
                    data-checked={animFeel.dragSwayEnabled}
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[13px] font-bold text-ink">Piece Bounciness</div>
                    <div className="text-[11.5px] text-ink-muted">
                      Landing squash, rock-back settle &amp; playful hops.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={animFeel.pieceBouncinessEnabled}
                    aria-label="Piece Bounciness"
                    onClick={() => {
                      onUpdate({ pieceBouncinessEnabled: !animFeel.pieceBouncinessEnabled });
                      setAnimReplayKey((k) => k + 1);
                    }}
                    className="pb-toggle shrink-0"
                    data-checked={animFeel.pieceBouncinessEnabled}
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className={animFeel.dragSwayEnabled ? '' : 'opacity-45'}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="feel-drag-sway" className="text-[12.5px] font-bold text-ink">
                      Sway Strength
                    </label>
                    <span className="font-mono text-[12px] font-bold text-ink tabular-nums">
                      {animFeel.dragSwayEnabled ? `${animFeel.dragSwayStrength}%` : 'Off'}
                    </span>
                  </div>
                  <input
                    id="feel-drag-sway"
                    type="range"
                    min={0}
                    max={200}
                    step={5}
                    disabled={!animFeel.dragSwayEnabled}
                    value={animFeel.dragSwayStrength}
                    onChange={(e) => onUpdate({ dragSwayStrength: Number(e.target.value) })}
                    className="pb-range w-full"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="feel-motion-blur" className="text-[12.5px] font-bold text-ink">
                      Trail Intensity
                    </label>
                    <span className="font-mono text-[12px] font-bold text-ink tabular-nums">
                      {animFeel.motionBlurStrength}%
                    </span>
                  </div>
                  <input
                    id="feel-motion-blur"
                    type="range"
                    min={0}
                    max={200}
                    step={5}
                    value={animFeel.motionBlurStrength}
                    onChange={(e) => {
                      onUpdate({ motionBlurStrength: Number(e.target.value) });
                    }}
                    className="pb-range w-full"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="feel-capture-scale" className="text-[12.5px] font-bold text-ink">
                      Capture Scale
                    </label>
                    <span className="font-mono text-[12px] font-bold text-ink tabular-nums">
                      {animFeel.captureScalePct}%
                    </span>
                  </div>
                  <input
                    id="feel-capture-scale"
                    type="range"
                    min={115}
                    max={220}
                    step={5}
                    value={animFeel.captureScalePct}
                    onChange={(e) => {
                      onUpdate({ captureScalePct: Number(e.target.value) });
                    }}
                    className="pb-range w-full"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sound Packs */}
      <section id="theme-panel-sounds" className={activeTab === 'sounds' ? 'block' : 'hidden md:block'}>
        <div className="mb-4 border-b border-white/[0.06] pb-3">
          <h2 className="text-[17px] font-extrabold tracking-[-0.015em] text-ink">Sound Effects</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-muted">
            Pick the cue set used for moves, captures, castling, checks and promotions.
          </p>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-3">
          {SOUND_PACKS.map((pack) => {
            const active = prefs.soundPackId === pack.id;
            const packPlaying = playingKey?.startsWith(`${pack.id}:`);
            return (
              <div
                key={pack.id}
                className={`flex flex-col rounded-[12px] border p-4 transition-colors ${
                  active
                    ? 'border-[#7fbf45] bg-[#252d20] ring-1 ring-[#7fbf45]/40'
                    : 'border-white/8 bg-[#262421] hover:border-white/18'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ soundPackId: pack.id as SoundPackId });
                    audioEngine.setPack(pack.id as SoundPackId);
                    if (pack.id !== 'muted') triggerSoundPreview(pack.id as SoundPackId, 'Move');
                  }}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2 text-[14px] font-extrabold text-ink">
                      {pack.id === 'muted' ? (
                        <VolumeX size={15} className="shrink-0 text-ink-dim" />
                      ) : packPlaying ? (
                        <span className="inline-flex h-3.5 shrink-0 items-end gap-[2px]" aria-hidden="true">
                          <span className="pb-eq-bar h-full w-[2.5px] rounded-full bg-[#7fbf45]" />
                          <span className="pb-eq-bar h-full w-[2.5px] rounded-full bg-[#7fbf45] [animation-delay:150ms]" />
                          <span className="pb-eq-bar h-full w-[2.5px] rounded-full bg-[#7fbf45] [animation-delay:300ms]" />
                        </span>
                      ) : (
                        <Volume2 size={15} className={`shrink-0 ${active ? 'text-[#7fbf45]' : 'text-ink-dim'}`} />
                      )}
                      <span className="truncate">{pack.name}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded-[5px] px-1.5 py-[2px] font-mono text-[11px] font-bold uppercase tracking-[0.04em] ${
                          pack.id === 'classic' || pack.id === 'piano'
                            ? 'bg-[#2a3821] text-[#a9d874]'
                            : 'bg-white/[0.06] text-ink-dim'
                        }`}
                      >
                        {pack.id === 'classic' || pack.id === 'piano'
                          ? 'AGPL-3.0+'
                          : 'Silent'}
                      </span>
                      {active && (
                        <span className="pb-badge-pop flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7fbf45] text-[#141311]">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-snug text-ink-muted">
                    {pack.description}
                  </p>
                </button>
                {pack.id !== 'muted' && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                    {(['Move', 'Capture', 'Castle'] as const).map((cue) => {
                      const isThisCue = playingKey === `${pack.id}:${cue}`;
                      return (
                        <button
                          key={cue}
                          type="button"
                          onClick={() => triggerSoundPreview(pack.id as SoundPackId, cue)}
                          className={`pb-btn-secondary pb-press inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[11.5px] font-bold ${
                            isThisCue ? '!border-[#7fbf45] !text-[#d9f0ba]' : ''
                          }`}
                        >
                          <Volume2 size={12} /> {cue}
                        </button>
                      );
                    })}
                  </div>
                )}
                {pack.license && (
                  <div className="mt-auto hidden pt-3 md:block">
                    <div className="border-t border-white/8 pt-2 text-[11px] font-medium text-ink-dim">
                      {pack.license}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Custom Sound Pack Importer (stored locally in IndexedDB) */}
        <div className="pb-subcard mt-4 rounded-[12px] p-4 sm:p-5">
          <button
            type="button"
            onClick={() => setCustomImportOpen((v) => !v)}
            aria-expanded={customImportOpen}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left md:hidden"
          >
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-extrabold text-ink">Import Custom Sound Pack</span>
              <span className="rounded-[5px] bg-white/[0.07] px-1.5 py-[2px] font-mono text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-muted">
                Local
              </span>
            </div>
            <ChevronDown
              size={16}
              className={`shrink-0 text-ink-muted transition-transform ${customImportOpen ? 'rotate-180' : ''}`}
            />
          </button>
          <div className={customImportOpen ? 'mt-3 block md:mt-0' : 'hidden md:block'}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="hidden flex-wrap items-center gap-2 md:flex">
                <h3 className="text-[14.5px] font-extrabold text-ink">
                  Import Custom Sound Pack
                </h3>
                <span className="rounded-[5px] bg-white/[0.07] px-1.5 py-[2px] font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-ink-muted">
                  Local Only
                </span>
              </div>
              <p className="mt-1 max-w-[60ch] text-[12px] leading-relaxed text-ink-muted">
                Load your own <code className="rounded bg-black/25 px-1 py-0.5 font-mono text-[11px]">.mp3</code>,{' '}
                <code className="rounded bg-black/25 px-1 py-0.5 font-mono text-[11px]">.ogg</code>, or{' '}
                <code className="rounded bg-black/25 px-1 py-0.5 font-mono text-[11px]">.wav</code>{' '}
                cues (e.g. Move, Capture, Castle, Promote, Check, Checkmate, Victory, Defeat, Draw).
                Stored privately in your browser.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="audio/*,.mp3,.ogg,.wav"
                data-testid="custom-sound-files-input"
                onChange={(e) => {
                  void handleImportFiles(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                accept="audio/*,.mp3,.ogg,.wav"
                onChange={(e) => {
                  void handleImportFiles(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="pb-btn-secondary inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12px] font-bold"
              >
                <Upload size={14} />
                <span>Import Audio Files</span>
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="pb-btn-secondary inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-[12px] font-bold"
              >
                <FolderOpen size={14} />
                <span>Import Folder</span>
              </button>
            </div>
          </div>
          </div>

          {importStatus.kind !== 'idle' && (
            <p
              role="status"
              className={`mt-3 rounded-[8px] px-3 py-2 text-[12px] font-semibold ${
                importStatus.kind === 'ok'
                  ? 'bg-[#2a3821] text-[#d9f0ba]'
                  : 'bg-[#3d2120] text-[#f7c0bd]'
              }`}
            >
              {importStatus.message}
            </p>
          )}

          {customPack && (
            <div
              className={`mt-3.5 rounded-[11px] border p-3.5 transition-colors ${
                prefs.soundPackId === 'custom'
                  ? 'border-[#7fbf45] bg-[#252d20] ring-1 ring-[#7fbf45]/40'
                  : 'border-white/10 bg-[#262421]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ soundPackId: 'custom' });
                    audioEngine.setPack('custom');
                    triggerSoundPreview('custom', 'Move');
                  }}
                  className="inline-flex min-w-0 items-center gap-2 text-left"
                >
                  <Volume2
                    size={15}
                    className={prefs.soundPackId === 'custom' ? 'text-[#7fbf45]' : 'text-ink-dim'}
                  />
                  <span className="truncate text-[14px] font-extrabold text-ink">
                    {customPack.name}
                  </span>
                  <span className="shrink-0 rounded-[5px] bg-white/[0.08] px-1.5 py-[2px] font-mono text-[11px] font-bold text-ink-muted tabular-nums">
                    {Object.keys(customPack.cues).length}/{ALL_SOUND_KEYS.length} cues
                  </span>
                  {prefs.soundPackId === 'custom' && (
                    <span className="pb-badge-pop flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7fbf45] text-[#141311]">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </button>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['Move', 'Capture', 'Castle'] as const).map((cue) => {
                    const isThisCue = playingKey === `custom:${cue}`;
                    return (
                      <button
                        key={cue}
                        type="button"
                        onClick={() => triggerSoundPreview('custom', cue)}
                        className={`pb-btn-secondary pb-press inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 text-[11.5px] font-bold ${
                          isThisCue ? '!border-[#7fbf45] !text-[#d9f0ba]' : ''
                        }`}
                      >
                        <Volume2 size={12} /> {cue}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => void handleRemoveCustomPack()}
                    aria-label="Remove custom sound pack"
                    className="pb-btn-secondary inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 text-[11.5px] font-bold text-[#f7b1ae] hover:bg-[#3d2120]"
                  >
                    <Trash2 size={12} />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
