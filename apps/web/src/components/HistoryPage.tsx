'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search, Share2, Trash2, Upload, X } from 'lucide-react';
import type { GameSource } from '@project-brilliant/chess-core';
import type { StoredGameRecord } from '@/lib/storage';
import { HistoryIcon, PlayGlyphIcon } from './NavIcons';

export interface HistoryPageProps {
  savedRecords: StoredGameRecord[];
  onOpenSaved: (record: StoredGameRecord) => void;
  onDeleteSaved: (id: string) => void;
  onImportGame: () => void;
  onPlayBots: () => void;
}

type HistoryFilter = 'all' | 'reviewed' | 'imported' | 'played';

function isPlayedSource(source: GameSource): boolean {
  return source === 'bot' || source === 'local';
}

function formatSourceLabel(source: GameSource): string {
  switch (source) {
    case 'bot':
      return 'Bot';
    case 'local':
      return 'Pass & Play';
    case 'chesscom-url':
    case 'chesscom-pubapi':
      return 'Chess.com';
    case 'lichess':
      return 'Lichess';
    case 'pgn':
      return 'PGN';
    case 'fen':
      return 'FEN';
    case 'sample':
      return 'Sample';
    default:
      return 'Game';
  }
}

function formatResult(result: string): string {
  if (result === '1/2-1/2') return '½-½';
  if (result === '1-0' || result === '0-1') return result;
  return '—';
}

function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `Today, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) {
    return `Yesterday, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function accuracyTone(acc: number): string {
  if (acc >= 85) return 'bg-[#2a3b1f] text-[#a9d874] border-[#4b6e2f]/60';
  if (acc >= 70) return 'bg-[#363330] text-ink border-white/10';
  return 'bg-[#3b2926] text-[#f2b3a9] border-[#7a3f37]/50';
}

export function HistoryPage({
  savedRecords,
  onOpenSaved,
  onDeleteSaved,
  onImportGame,
  onPlayBots,
}: HistoryPageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const hasActiveFilter = query.trim().length > 0 || filter !== 'all';

  useEffect(
    () => () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    },
    []
  );

  useEffect(() => {
    if (confirmDeleteId && !savedRecords.some((r) => r.id === confirmDeleteId)) {
      setConfirmDeleteId(null);
    }
  }, [confirmDeleteId, savedRecords]);

  const handleShareSaved = async (rec: StoredGameRecord) => {
    const pgn = rec.game.pgn?.trim();
    if (!pgn) return;
    const title = `${rec.game.white.name} vs ${rec.game.black.name}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text: pgn });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pgn);
      } else {
        const ta = document.createElement('textarea');
        ta.value = pgn;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(rec.id);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const counts = useMemo(() => {
    let reviewed = 0;
    let played = 0;
    let imported = 0;
    let accSum = 0;
    for (const rec of savedRecords) {
      if (rec.review) {
        reviewed += 1;
        const viewer = rec.game.headers['ViewerColor'];
        const whiteYou = rec.game.white.name.toLowerCase() === 'you';
        const blackYou = rec.game.black.name.toLowerCase() === 'you';
        if (viewer === 'white' || (whiteYou && !blackYou)) {
          accSum += rec.review.whiteAccuracy;
        } else if (viewer === 'black' || (blackYou && !whiteYou)) {
          accSum += rec.review.blackAccuracy;
        } else {
          accSum += (rec.review.whiteAccuracy + rec.review.blackAccuracy) / 2;
        }
      }
      if (isPlayedSource(rec.game.source)) {
        played += 1;
      } else {
        imported += 1;
      }
    }
    return {
      all: savedRecords.length,
      reviewed,
      imported,
      played,
      avgAccuracy: reviewed > 0 ? accSum / reviewed : null,
    };
  }, [savedRecords]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return savedRecords.filter((rec) => {
      if (filter === 'reviewed' && !rec.review) return false;
      if (filter === 'played' && !isPlayedSource(rec.game.source)) return false;
      if (filter === 'imported' && isPlayedSource(rec.game.source)) return false;
      if (!q) return true;
      const hay = [
        rec.game.white.name,
        rec.game.black.name,
        rec.game.opening?.name ?? '',
        rec.game.opening?.eco ?? '',
        formatSourceLabel(rec.game.source),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [savedRecords, filter, query]);

  const filterOptions: { id: HistoryFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'reviewed', label: 'Reviewed', count: counts.reviewed },
    { id: 'imported', label: 'Imported', count: counts.imported },
    { id: 'played', label: 'Played', count: counts.played },
  ];

  return (
    <div className="mx-auto w-full max-w-[880px] overflow-x-clip px-4 py-5 sm:px-8 sm:py-8">
      {/* Header */}
      <div className="mb-5 hidden items-center gap-3.5 md:flex">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-white/10 bg-[#363330] text-[#81b64c]">
          <HistoryIcon size={29} />
        </div>
        <div className="min-w-0">
          <h1 className="text-[24px] font-extrabold tracking-[-0.025em] text-ink sm:text-[26px]">
            Game History
          </h1>
          <p className="text-[13px] text-ink-muted sm:text-[13.5px]">
            Search, filter, and reopen every reviewed, imported, and played game saved offline in your browser.
          </p>
        </div>
      </div>

      {/* Summary Stats */}
      {savedRecords.length > 0 && (
      <div className="mb-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="pb-card rounded-[12px] px-3.5 py-3 sm:px-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
            Total Games
          </div>
          <div className="mt-1 font-mono text-[20px] font-extrabold tabular-nums text-ink sm:text-[22px]">
            {counts.all}
          </div>
        </div>
        <div className="pb-card rounded-[12px] px-3.5 py-3 sm:px-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
            Reviewed
          </div>
          <div className="mt-1 font-mono text-[20px] font-extrabold tabular-nums text-[#a9d874] sm:text-[22px]">
            {counts.reviewed}
          </div>
        </div>
        <div className="pb-card rounded-[12px] px-3.5 py-3 sm:px-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-ink-dim">
            Avg Accuracy
          </div>
          <div className="mt-1 font-mono text-[20px] font-extrabold tabular-nums text-ink sm:text-[22px]">
            {counts.avgAccuracy !== null ? `${counts.avgAccuracy.toFixed(1)}%` : '—'}
          </div>
        </div>
      </div>
      )}

      {savedRecords.length === 0 ? (
        <div className="pb-card flex flex-col items-center rounded-[14px] px-6 py-12 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-[#363330] text-[#81b64c]">
            <HistoryIcon size={36} />
          </div>
          <h2 className="text-[18px] font-extrabold text-ink">
            Your game history is empty
          </h2>
          <p className="mt-1.5 max-w-[44ch] text-[13.5px] leading-relaxed text-ink-muted">
            Import a game from Chess.com, Lichess, or PGN — or finish a match against our bots or in Pass &amp; Play. Every game saves privately offline.
          </p>
          <div className="mt-6 flex w-full max-w-[360px] flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onImportGame}
              className="pb-btn-primary inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-[14px] font-black"
            >
              <Upload size={16} strokeWidth={2.4} />
              <span>Import Game</span>
            </button>
            <button
              type="button"
              onClick={onPlayBots}
              className="pb-btn-secondary inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-[14px] font-bold"
            >
              <PlayGlyphIcon size={18} />
              <span>Play Bots</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Search & Filters */}
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-dim"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by player, opening, or ECO..."
                aria-label="Search game history"
                className="pb-input min-h-[44px] w-full rounded-[10px] pl-10 pr-10 text-[16px] sm:text-[14px]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[8px] text-ink-dim hover:bg-white/[0.06] hover:text-ink sm:right-1.5 sm:h-8 sm:w-8"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter games">
              {filterOptions.map((opt) => {
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(opt.id)}
                    className={`min-h-[44px] rounded-[9px] px-3 py-1.5 text-[12.5px] font-bold transition-colors sm:min-h-[40px] ${
                      active
                        ? 'border border-white/12 bg-[#3f4d33] text-[#d9f0ba]'
                        : 'border border-white/8 bg-[#2a2825] text-ink-muted hover:bg-[#363330] hover:text-ink'
                    }`}
                  >
                    {opt.label}{' '}
                    <span className="ml-0.5 font-mono text-[11px] opacity-80">
                      {opt.count}
                    </span>
                  </button>
                );
              })}
              {hasActiveFilter && filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                  className="inline-flex min-h-[44px] shrink-0 items-center rounded-full px-3 text-[12px] font-bold text-[#a9d874] transition-colors hover:bg-white/[0.05] sm:min-h-[34px]"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          {/* List or Empty Filter */}
          {filtered.length === 0 ? (
            <div className="pb-card flex flex-col items-center rounded-[12px] px-5 py-10 text-center">
              <p className="text-[14px] font-bold text-ink">
                No games match your search or filter
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
                className="pb-btn-secondary mt-3 min-h-[44px] rounded-[9px] px-4 py-2 text-[13px] font-bold sm:min-h-[40px]"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((rec) => {
                const resLabel = formatResult(rec.game.result);
                const resultTone =
                  rec.game.result === '1-0'
                    ? 'bg-[#e9e4da]/15 text-ink'
                    : rec.game.result === '0-1'
                      ? 'bg-[#191816] text-ink-muted ring-1 ring-white/10'
                      : 'bg-[#363330] text-ink-muted';
                const confirming = confirmDeleteId === rec.id;

                return (
                  <div
                    key={rec.id}
                    data-history-card="true"
                    className="pb-card pb-cv-history flex flex-col justify-between gap-3 rounded-[12px] px-4 py-3.5 transition-colors hover:bg-[#312f2b] sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      {/* Players & Result */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-[14px] font-bold text-ink">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#f1ede4]" aria-hidden="true" />
                          <span className="truncate max-w-[140px] sm:max-w-[190px]">
                            {rec.game.white.name}
                          </span>
                          {rec.game.white.rating ? (
                            <span className="font-mono text-[11.5px] font-normal tabular-nums text-ink-dim">
                              ({rec.game.white.rating})
                            </span>
                          ) : null}
                        </span>

                        <span className="text-[12px] font-semibold text-ink-dim">vs</span>

                        <span className="inline-flex min-w-0 items-center gap-1.5 text-[14px] font-bold text-ink">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-white/25 bg-[#3a3835]"
                            aria-hidden="true"
                          />
                          <span className="truncate max-w-[140px] sm:max-w-[190px]">
                            {rec.game.black.name}
                          </span>
                          {rec.game.black.rating ? (
                            <span className="font-mono text-[11.5px] font-normal tabular-nums text-ink-dim">
                              ({rec.game.black.rating})
                            </span>
                          ) : null}
                        </span>

                        <span
                          className={`rounded-[6px] px-2 py-0.5 font-mono text-[11.5px] font-extrabold tabular-nums ${resultTone}`}
                        >
                          {resLabel}
                        </span>
                      </div>

                      {/* Metadata & Accuracy */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-muted">
                        <span className="rounded-[5px] bg-[#363330] px-1.5 py-0.5 text-[11px] font-bold text-ink-muted">
                          {formatSourceLabel(rec.game.source)}
                        </span>
                        {rec.game.opening && (
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <span className="rounded-[4px] bg-[#1e1d1a] px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink-dim">
                              {rec.game.opening.eco}
                            </span>
                            <span className="truncate max-w-[200px] sm:max-w-[260px]">
                              {rec.game.opening.name}
                            </span>
                          </span>
                        )}
                        {rec.game.timeControl?.label && (
                          <span className="font-mono text-[11px] text-ink-dim">
                            {rec.game.timeControl.label}
                          </span>
                        )}
                        <span className="text-ink-dim">{formatTimestamp(rec.savedAt)}</span>
                      </div>

                      {rec.review && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${accuracyTone(
                              rec.review.whiteAccuracy,
                            )}`}
                          >
                            W {rec.review.whiteAccuracy.toFixed(1)}%
                          </span>
                          <span
                            className={`rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${accuracyTone(
                              rec.review.blackAccuracy,
                            )}`}
                          >
                            B {rec.review.blackAccuracy.toFixed(1)}%
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex shrink-0 items-center gap-2">
                      {confirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteSaved(rec.id);
                            }}
                            className="min-h-[44px] rounded-[8px] bg-[#ca3431]/25 px-3 py-1.5 text-[12.5px] font-extrabold text-[#f5b4b2] transition-colors hover:bg-[#ca3431]/40 sm:min-h-[40px]"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="pb-btn-ghost min-h-[44px] rounded-[8px] px-3 py-1.5 text-[12.5px] font-bold sm:min-h-[40px]"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenSaved(rec)}
                            className="pb-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[9px] px-4 py-1.5 text-[13px] font-extrabold sm:min-h-[40px] sm:flex-initial"
                          >
                            Review
                          </button>
                          {rec.game.pgn?.trim() && (
                            <button
                              type="button"
                              onClick={() => void handleShareSaved(rec)}
                              aria-label={copiedId === rec.id ? 'PGN copied' : `Share or copy PGN for ${rec.game.white.name} vs ${rec.game.black.name}`}
                              title={copiedId === rec.id ? 'PGN copied' : 'Share or copy PGN'}
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[9px] transition-colors sm:h-10 sm:w-10 ${
                                copiedId === rec.id
                                  ? 'bg-[#2a3821] text-[#a9d874]'
                                  : 'text-ink-dim hover:bg-white/[0.06] hover:text-ink'
                              }`}
                            >
                              {copiedId === rec.id ? <Check size={16} /> : <Share2 size={16} />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rec.id)}
                            aria-label={`Delete ${rec.game.white.name} vs ${rec.game.black.name}`}
                            title="Delete game"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[9px] text-ink-dim transition-colors hover:bg-[#3d1f1e] hover:text-[#f27977] sm:h-10 sm:w-10"
                          >
                            <Trash2 size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
