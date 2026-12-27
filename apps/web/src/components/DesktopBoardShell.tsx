'use client';

import React from 'react';

export interface DesktopBoardShellProps {
  /** Top bar aligned cleanly above the board (e.g. opponent PlayerBar or opening header). */
  topBar: React.ReactNode;
  /** Bottom bar aligned cleanly below the board (defaults to an empty locked spacer). */
  bottomBar?: React.ReactNode;
  /** Optional desktop vertical EvalBar docked in the persistent 32px left slot. */
  evalBar?: React.ReactNode;
  /** Optional tablet horizontal EvalBar docked inside the persistent 40px lower slot. */
  mobileTabletEvalBar?: React.ReactNode;
  /** Square chess board stage (plus overlays/chips/promotion pickers). */
  board: React.ReactNode;
  /** Docked right studio sidebar contents. */
  sidebar: React.ReactNode;
  /** Optional accessible label for the right sidebar landmark. */
  sidebarAriaLabel?: string;
  /** Landmark element for the right sidebar ('aside' by default, 'section' for Review). */
  sidebarAs?: 'aside' | 'section';
  /** Optional dialogs/modals rendered alongside the shell. */
  modals?: React.ReactNode;
  /** Extra outer display classes (defaults to 'flex'; pass 'hidden md:flex' when paired with a mobile layout). */
  className?: string;
}

/**
 * Shared desktop/tablet board shell guaranteeing identical pixel geometry (x, y, width, height)
 * for the chess board when navigating between Review, Play, Puzzles, and Openings.
 */
export function DesktopBoardShell({
  topBar,
  bottomBar,
  evalBar,
  mobileTabletEvalBar,
  board,
  sidebar,
  sidebarAriaLabel,
  sidebarAs = 'aside',
  modals,
  className = 'flex',
}: DesktopBoardShellProps) {
  const SidebarTag = sidebarAs;

  return (
    <div
      className={`${className} min-h-dvh w-full flex-col lg:h-dvh lg:flex-row lg:overflow-hidden`}
    >
      {modals}

      {/* Locked Board Column */}
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-3 py-2 sm:px-4 sm:py-2 lg:px-2 lg:py-1.5">
        <div className="flex w-full max-w-[min(960px,calc(100dvh-74px))] flex-col">
          <div className="flex h-[50px] shrink-0 items-center lg:pl-[42px]">
            <div className="w-full">{topBar}</div>
          </div>

          <div className="pb-play-stage grid w-full grid-cols-1 items-stretch lg:grid-cols-[32px_minmax(0,1fr)] lg:gap-2.5">
            {evalBar ? (
              <div className="hidden lg:block">{evalBar}</div>
            ) : (
              <div className="hidden lg:block" aria-hidden="true" />
            )}
            <div className="relative aspect-square w-full">{board}</div>
          </div>

          <div className="flex h-[50px] shrink-0 items-center lg:pl-[42px]">
            <div className="w-full">
              {bottomBar ?? <div className="h-[50px]" aria-hidden="true" />}
            </div>
          </div>

          <div className="h-[40px] pt-2 lg:hidden">{mobileTabletEvalBar}</div>
        </div>
      </div>

      {/* Fixed-Width Docked Right Studio Sidebar */}
      <SidebarTag
        aria-label={sidebarAriaLabel}
        className="flex w-full max-lg:max-h-[75dvh] flex-col overflow-hidden border-t border-white/8 bg-[#262421] lg:h-dvh lg:min-h-[560px] lg:w-[390px] lg:shrink-0 lg:border-l lg:border-t-0 xl:w-[416px]"
      >
        {sidebar}
      </SidebarTag>
    </div>
  );
}
