'use client';

import React from 'react';
import { ChevronRight, GraduationCap, History, Palette, Settings, Upload } from 'lucide-react';
import { BrilliantLogo } from './BrilliantLogo';

export type MoreDestination = 'lessons' | 'import' | 'history' | 'themes' | 'settings';

interface MobileMorePageProps {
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
    label: 'Learn',
    items: [
      {
        id: 'lessons',
        title: 'Interactive Lessons',
        description: 'Guided courses from New to Chess to Advanced',
        icon: <GraduationCap size={20} strokeWidth={2.2} />,
      },
    ],
  },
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
 * Full-page "More" hub shown directly inside the phone shell when the user taps
 * the More tab. Hosts the secondary destinations (Import, History, Themes, Settings)
 * in grouped list rows so each one opens as its own pushed page with back navigation.
 */
export function MobileMorePage({ onNavigate }: MobileMorePageProps) {
  return (
    <div className="px-4 py-4">
      {/* App identity card */}
      <div className="mb-5 flex items-center gap-3.5 rounded-[16px] border border-white/[0.06] bg-[#312f2c] px-4 py-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#1f1e1c]">
          <BrilliantLogo size={32} compact />
        </span>
        <div className="min-w-0">
          <div className="truncate text-[16px] font-extrabold tracking-[-0.015em] text-ink">
            Project Brilliant
          </div>
          <div className="mt-0.5 truncate text-[12px] font-medium text-ink-muted">
            Local Stockfish review, puzzles &amp; play
          </div>
        </div>
      </div>

      {GROUPS.map((group) => (
        <div key={group.label} className="mb-4 last:mb-0">
          <div className="px-2 pb-1.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-dim">
            {group.label}
          </div>
          <div className="overflow-hidden rounded-[16px] border border-white/[0.06] bg-[#2c2a27]">
            {group.items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex min-h-[64px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors [-webkit-tap-highlight-color:transparent] active:bg-white/[0.06] ${
                  idx > 0 ? 'border-t border-white/[0.05]' : ''
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-white/[0.06] text-ink-muted">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold leading-tight text-ink">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] font-medium leading-tight text-ink-muted">
                    {item.description}
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-ink-dim" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
