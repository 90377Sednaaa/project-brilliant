'use client';

import React from 'react';
import { BrilliantLogo } from './BrilliantLogo';
import { BackIcon } from './NavIcons';
import { triggerHaptic } from '@/lib/haptics';

interface MobileAppHeaderProps {
  title: string;
  /** Render the title as an h1 (default) or a plain div when the page supplies its own h1. */
  titleAs?: 'h1' | 'div';
  /** Optional leading icon rendered right before the title (e.g. Analysis glyph). */
  titleIcon?: React.ReactNode;
  /** Pushed-page mode: shows a back chevron instead of the brand mark. */
  onBack?: () => void;
  /** Accessible label for the back button. */
  backLabel?: string;
  /** Right-aligned action buttons (settings gear, analysis, depth chip…). */
  right?: React.ReactNode;
}

/**
 * Native-style mobile app bar: left-aligned brand mark + title on top-level tabs,
 * or a back chevron + title on pushed pages (More destinations). Replaces the old
 * hamburger + centered-logo website header.
 */
export function MobileAppHeader({
  title,
  titleAs = 'h1',
  titleIcon,
  onBack,
  backLabel = 'Go back',
  right,
}: MobileAppHeaderProps) {
  const TitleTag = titleAs === 'div' ? 'div' : 'h1';
  return (
    <header className="shrink-0 select-none border-b border-white/8 bg-[#22211f] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] [contain:layout_style_paint] md:hidden">
      <div className="flex h-[52px] items-center justify-between gap-2 pl-3 pr-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {onBack ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onBack();
              }}
              aria-label={backLabel}
              className="pb-press -ml-1.5 flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-ink active:bg-white/10"
            >
              <BackIcon size={22} />
            </button>
          ) : (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center">
              <BrilliantLogo size={26} compact />
            </span>
          )}
          <TitleTag className="flex min-w-0 items-center gap-1.5 truncate text-[19px] font-extrabold leading-none tracking-[-0.02em] text-ink">
            {titleIcon}
            <span className="truncate">{title}</span>
          </TitleTag>
        </div>
        {right ? <div className="flex shrink-0 items-center gap-1">{right}</div> : null}
      </div>
    </header>
  );
}

/** 44px round icon button used for header actions. */
export function MobileHeaderAction({
  label,
  onClick,
  children,
  title,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic('light');
        onClick();
      }}
      aria-label={label}
      title={title ?? label}
      className="pb-press relative flex h-11 w-11 shrink-0 touch-manipulation select-none items-center justify-center rounded-full text-ink-muted active:bg-white/10 active:text-ink"
    >
      {children}
    </button>
  );
}
