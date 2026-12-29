'use client';

import React from 'react';
import { triggerHaptic } from '@/lib/haptics';

export type MobileTabId = 'review' | 'puzzles' | 'play' | 'openings' | 'more';

interface MobileTabBarProps {
  activeTab: MobileTabId;
  onSelect: (tab: MobileTabId) => void;
  onPreload?: (tab: MobileTabId) => void;
}

/* ------------------------------------------------------------------ */
/*  Monochrome tab glyphs (24×24, currentColor, bold integer geometry) */
/* ------------------------------------------------------------------ */

function TabReviewIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" shapeRendering="geometricPrecision">
      <circle cx="12" cy="5.9" r="3.3" />
      <path d="M9.2 9.5h5.6l-.6 2c1.9 1.5 3.1 3.8 3.4 6.3H6.4c.3-2.5 1.5-4.8 3.4-6.3l-.6-2Z" />
      <rect x="4.6" y="18.7" width="14.8" height="2.8" rx="1.4" />
    </svg>
  );
}

function TabPuzzlesIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" shapeRendering="geometricPrecision">
      <path d="M9.4 3.2a2.3 2.3 0 0 1 5.2 0c0 .5-.2 1-.5 1.4h3.5c.9 0 1.6.7 1.6 1.6v3.5c.4-.3.9-.5 1.4-.5a2.3 2.3 0 1 1 0 4.6c-.5 0-1-.2-1.4-.5v3.5c0 .9-.7 1.6-1.6 1.6h-3.4c.3.4.5.9.5 1.4a2.3 2.3 0 1 1-4.6 0c0-.5.2-1 .5-1.4H6.4c-.9 0-1.6-.7-1.6-1.6v-3.5c.4.3.9.5 1.4.5a2.3 2.3 0 1 0 0-4.6c-.5 0-1 .2-1.4.5V6.2c0-.9.7-1.6 1.6-1.6h3.5c-.3-.4-.5-.9-.5-1.4Z" />
    </svg>
  );
}

function TabPlayIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" shapeRendering="geometricPrecision">
      <path d="M7.6 4.9c0-1.1 1.2-1.8 2.1-1.2l10.1 6.5c.9.6.9 1.9 0 2.5l-10.1 6.5c-.9.6-2.1-.1-2.1-1.2V4.9Z" />
    </svg>
  );
}

function TabOpeningsIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" shapeRendering="geometricPrecision">
      <path d="M10.9 6.2C9.5 5.1 7.6 4.6 5.3 4.6c-1 0-1.8.8-1.8 1.8v10.4c0 1 .8 1.8 1.8 1.8 2.1 0 3.8.5 5 1.4.4.3.6.7.6 1.2V6.2Z" />
      <path d="M13.1 6.2c1.4-1.1 3.3-1.6 5.6-1.6 1 0 1.8.8 1.8 1.8v10.4c0 1-.8 1.8-1.8 1.8-2.1 0-3.8.5-5 1.4-.4.3-.6.7-.6 1.2V6.2Z" />
    </svg>
  );
}

function TabMoreIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" shapeRendering="geometricPrecision">
      <rect x="4" y="6.2" width="16" height="2.6" rx="1.3" />
      <rect x="4" y="10.7" width="11" height="2.6" rx="1.3" />
      <rect x="4" y="15.2" width="16" height="2.6" rx="1.3" />
    </svg>
  );
}

const TABS: Array<{ id: MobileTabId; label: string; icon: React.ReactNode }> = [
  { id: 'review', label: 'Review', icon: <TabReviewIcon /> },
  { id: 'puzzles', label: 'Puzzles', icon: <TabPuzzlesIcon /> },
  { id: 'play', label: 'Play', icon: <TabPlayIcon /> },
  { id: 'openings', label: 'Openings', icon: <TabOpeningsIcon /> },
  { id: 'more', label: 'More', icon: <TabMoreIcon /> },
];

/**
 * Native-style bottom tab bar: 5 equal monochrome tabs with a Material 3 pill
 * indicator on the active destination. Sits as a normal flex child at the bottom
 * of the phone shell (never overlays content) and hides on `md+`.
 */
export function MobileTabBar({ activeTab, onSelect, onPreload }: MobileTabBarProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="shrink-0 border-t border-white/[0.08] bg-[#1b1a18] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] [contain:layout_style_paint] md:hidden"
    >
      <div className="grid h-[58px] grid-cols-5 items-stretch px-1">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onPointerDown={() => onPreload?.(tab.id)}
              onClick={() => {
                if (!active) triggerHaptic('light');
                onSelect(tab.id);
              }}
              aria-current={active ? 'page' : undefined}
              aria-label={tab.label}
              className={`pb-press flex min-w-0 touch-manipulation select-none flex-col items-center justify-center gap-[3px] rounded-[12px] text-[11px] font-bold leading-none tracking-[0.01em] transition-colors [-webkit-tap-highlight-color:transparent] ${
                active ? 'text-[#d9f0ba]' : 'text-[#8f8a82] active:text-ink'
              }`}
            >
              <span className="relative flex h-[30px] w-[52px] items-center justify-center">
                {active && (
                  <span
                    aria-hidden="true"
                    className="pb-m3-pill-in absolute inset-0 rounded-full bg-[#2e3a24]"
                  />
                )}
                <span className="relative z-10 flex items-center justify-center">
                  {tab.icon}
                </span>
              </span>
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
