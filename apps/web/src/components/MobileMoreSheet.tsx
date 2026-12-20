'use client';

import React from 'react';
import { Check, ChevronRight, History, Palette, Settings, Upload } from 'lucide-react';
import { BrilliantLogo } from './BrilliantLogo';
import { MobileBottomSheet } from './MobileBottomSheet';

export type MoreDestination = 'import' | 'history' | 'themes' | 'settings';

interface MobileMoreSheetProps {
  open: boolean;
  onClose: () => void;
  /** Currently open destination (highlights its row), if any. */
  activeView?: string;
  onNavigate: (destination: MoreDestination) => void;
}

const GROUPS: Array<{
  label: string;
  items: Array<{
    id: MoreDestination;
    title: string;
    description: string;
    icon: React.ReactNode;
  }>;
}> = [
  {
    label: 'Library',
    items: [
      {
        id: 'import',
        title: 'Import Game',
        description: 'Chess.com, Lichess, PGN or FEN',
        icon: <Upload size={19} strokeWidth={2.2} />,
      },
      {
        id: 'history',
        title: 'Game History',
        description: 'Reopen reviewed, imported and played games',
        icon: <History size={19} strokeWidth={2.2} />,
      },
    ],
  },
  {
    label: 'App',
    items: [
      {
        id: 'themes',
        title: 'Themes & Audio',
        description: 'Boards, pieces, arrows and sounds',
        icon: <Palette size={19} strokeWidth={2.1} />,
      },
      {
        id: 'settings',
        title: 'Settings',
        description: 'Engine depth, voice and coach options',
        icon: <Settings size={19} strokeWidth={2.1} />,
      },
    ],
  },
];

/**
 * Native "More" hub opened from the last bottom-tab. Hosts the secondary
 * destinations (Import, History, Themes, Settings) in grouped list rows so the
 * primary tab bar stays focused on the four core destinations.
 */
export function MobileMoreSheet({ open, onClose, activeView, onNavigate }: MobileMoreSheetProps) {
  return (
    <MobileBottomSheet
      open={open}
      onClose={onClose}
      title="More"
      maxHeightClass="max-h-[78dvh]"
    >
      <div className="px-4 pb-2 pt-3">
        {/* App identity card */}
        <div className="mb-4 flex items-center gap-3 rounded-[16px] border border-white/[0.06] bg-[#312f2c] px-4 py-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#1f1e1c]">
            <BrilliantLogo size={30} compact />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-extrabold tracking-[-0.01em] text-ink">
              Project Brilliant
            </div>
            <div className="mt-0.5 truncate text-[11.5px] font-medium text-ink-muted">
              Local Stockfish review, puzzles &amp; play
            </div>
          </div>
        </div>

        {GROUPS.map((group) => (
          <div key={group.label} className="mb-3 last:mb-1">
            <div className="px-2 pb-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-dim">
              {group.label}
            </div>
            <div className="overflow-hidden rounded-[16px] border border-white/[0.06] bg-[#2c2a27]">
              {group.items.map((item, idx) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[62px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors [-webkit-tap-highlight-color:transparent] active:bg-white/[0.06] ${
                      idx > 0 ? 'border-t border-white/[0.05]' : ''
                    } ${active ? 'bg-[#2c3823]' : ''}`}
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] ${
                        active ? 'bg-[#3a4a2e] text-[#d9f0ba]' : 'bg-white/[0.06] text-ink-muted'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-[15px] font-bold leading-tight ${
                          active ? 'text-[#d9f0ba]' : 'text-ink'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] font-medium leading-tight text-ink-muted">
                        {item.description}
                      </span>
                    </span>
                    {active ? (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#7fbf45] text-[#17200f]">
                        <Check size={14} strokeWidth={3.2} aria-hidden="true" />
                      </span>
                    ) : (
                      <ChevronRight size={18} className="shrink-0 text-ink-dim" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </MobileBottomSheet>
  );
}
