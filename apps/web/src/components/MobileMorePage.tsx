'use client';

import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronRight, Download, ExternalLink, GraduationCap, History, Palette, Settings, Upload } from 'lucide-react';
import { RELEASES_PAGE_URL, REPO_URL } from '@/lib/app-update';
import { triggerHaptic } from '@/lib/haptics';

export type MoreDestination = 'lessons' | 'import' | 'history' | 'themes' | 'settings';

interface MobileMorePageProps {
  onNavigate: (destination: MoreDestination) => void;
  onPreload?: (destination: MoreDestination) => void;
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
export function MobileMorePage({ onNavigate, onPreload }: MobileMorePageProps) {
  const [isNative, setIsNative] = useState(false);

  useEffect(() => {
    setIsNative(Capacitor.isNativePlatform());
  }, []);

  return (
    <div className="px-4 py-3">
      <p className="mb-3 truncate px-2 text-[12.5px] font-medium text-ink-muted">
        Local Stockfish review, puzzles &amp; play
      </p>

      {GROUPS.map((group) => (
        <div key={group.label} className="mb-4 last:mb-0">
          <h2 className="px-2 pb-2 text-[13px] font-bold tracking-[-0.01em] text-ink-muted">
            {group.label}
          </h2>
          <div className="overflow-hidden rounded-[16px] border border-white/[0.06] bg-[#2c2a27]">
            {group.items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onPointerDown={() => onPreload?.(item.id)}
                onClick={() => {
                  triggerHaptic('light');
                  onNavigate(item.id);
                }}
                className={`pb-m3-state flex min-h-[64px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors [-webkit-tap-highlight-color:transparent] active:bg-white/[0.06] ${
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

      <div className="mb-4 last:mb-0">
        <h2 className="px-2 pb-2 text-[13px] font-bold tracking-[-0.01em] text-ink-muted">
          {isNative ? 'About' : 'Links'}
        </h2>
        <div className="overflow-hidden rounded-[16px] border border-white/[0.06] bg-[#2c2a27]">
          {!isNative && (
            <a
              href={RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="pb-m3-state flex min-h-[64px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors [-webkit-tap-highlight-color:transparent] active:bg-white/[0.06]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-[#2a3324] text-[#a9d874]">
                <Download size={19} strokeWidth={2.2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold leading-tight text-ink">
                  Download Android APK
                </span>
                <span className="mt-0.5 block truncate text-[12px] font-medium leading-tight text-ink-muted">
                  Latest release from GitHub
                </span>
              </span>
              <ExternalLink size={16} className="shrink-0 text-ink-dim" aria-hidden="true" />
            </a>
          )}
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`pb-m3-state flex min-h-[64px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors [-webkit-tap-highlight-color:transparent] active:bg-white/[0.06] ${
              !isNative ? 'border-t border-white/[0.05]' : ''
            }`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-white/[0.06] text-ink-muted">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold leading-tight text-ink">
                GitHub Repository
              </span>
              <span className="mt-0.5 block truncate text-[12px] font-medium leading-tight text-ink-muted">
                Source code, issues &amp; releases
              </span>
            </span>
            <ExternalLink size={16} className="shrink-0 text-ink-dim" aria-hidden="true" />
          </a>
        </div>
      </div>

      <p className="pt-1 pb-2 text-center font-mono text-[11px] font-medium text-ink-dim">
        Project Brilliant · Offline Stockfish 19
      </p>
    </div>
  );
}
