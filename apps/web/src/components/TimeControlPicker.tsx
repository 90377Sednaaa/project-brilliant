'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';
import { MobileBottomSheet } from './MobileBottomSheet';
import { BackIcon } from './NavIcons';
import {
  TIME_CONTROL_CATEGORIES,
  TIME_CONTROL_PRESETS,
  TimeControlIcon,
  type TimeControlPreset,
} from './TimeControlIcons';

interface TimeControlTriggerProps {
  selected: TimeControlPreset;
  onClick: () => void;
  className?: string;
}

/**
 * Chess.com-style full-width time control dropdown button (icon + label + chevron)
 * rendered directly above the green Play CTA.
 */
export function TimeControlTrigger({
  selected,
  onClick,
  className = '',
}: TimeControlTriggerProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Time control: ${selected.label} (${selected.category}). Tap to change`}
      className={`pb-m3-state flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[10px] border border-white/10 bg-[#2e2c29] px-3.5 py-2 text-ink hover:bg-[#383531] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#81b64c] ${className}`}
    >
      <span className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="inline-flex min-w-0 items-center justify-center gap-2">
        <TimeControlIcon category={selected.category} unlimited={selected.unlimited} size={22} className="shrink-0" />
        <span className="truncate text-[14px] font-extrabold tracking-[-0.01em] text-ink">
          {selected.label}
        </span>
      </span>
      <ChevronDown size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
    </button>
  );
}

interface TimeControlPickerProps {
  open: boolean;
  selected: TimeControlPreset;
  onSelect: (preset: TimeControlPreset) => void;
  onClose: () => void;
}

/**
 * Material 3 Time Control modal sheet displaying Bullet, Blitz, Rapid, and
 * Classical categories with custom SVGs and 3-column preset grids.
 * Slides up as a draggable M3 modal bottom sheet on mobile and scales in as a dialog on desktop.
 */
export function TimeControlPicker({
  open,
  selected,
  onSelect,
  onClose,
}: TimeControlPickerProps) {
  return (
    <MobileBottomSheet
      open={open}
      onClose={onClose}
      title="Time"
      desktopModal
      maxHeightClass="max-h-[88dvh]"
      header={
        <div className="relative flex h-12 shrink-0 items-center justify-between border-b border-white/8 px-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close time selector"
            className="pb-m3-state flex h-10 w-10 items-center justify-center rounded-full text-ink-muted hover:bg-white/[0.08] hover:text-ink"
          >
            <BackIcon size={22} />
          </button>
          <h2 className="pointer-events-none absolute inset-x-0 text-center text-[15.5px] font-extrabold tracking-[-0.01em] text-ink">
            Time
          </h2>
          <span className="h-10 w-10 shrink-0" aria-hidden="true" />
        </div>
      }
    >
      <div className="space-y-5 px-4 py-4">
        {TIME_CONTROL_CATEGORIES.map((cat, catIdx) => {
          const presets = TIME_CONTROL_PRESETS.filter((p) => p.category === cat.id);
          return (
            <section
              key={cat.id}
              aria-label={cat.label}
              className="pb-sheet-item"
              style={{ animationDelay: `${catIdx * 35}ms` }}
            >
              <div className="mb-2.5 flex items-center gap-2">
                <TimeControlIcon category={cat.id} size={22} className="shrink-0" />
                <h3 className="text-[14.5px] font-extrabold tracking-[-0.01em] text-ink">
                  {cat.label}
                </h3>
                {cat.subtitle && (
                  <span className="text-[12px] font-semibold text-ink-dim">
                    ({cat.subtitle})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {presets.map((preset) => {
                  const active = preset.id === selected.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onSelect(preset);
                        onClose();
                      }}
                      aria-pressed={active}
                      className={`pb-m3-state flex h-11 items-center justify-center rounded-[12px] px-2 text-[13.5px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#81b64c] ${
                        active
                          ? 'border-2 border-[#81b64c] bg-[#364429] text-white'
                          : 'border border-white/[0.08] bg-[#32302d] text-[#e6e3dc] hover:bg-[#3d3a36] hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </MobileBottomSheet>
  );
}
