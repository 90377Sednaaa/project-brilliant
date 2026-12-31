'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  SAMPLE_GAME_PGN,
  parseFenGame,
  parsePgnGame,
  type Color,
  type GameSummary,
  type ImportedGame,
} from '@project-brilliant/chess-core';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  FileText,
  FileUp,
  Globe,
  Link2,
  Loader2,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchChessComUserGames,
  fetchLichessUserGames,
  importChessComUrl,
  importLichessUrl,
} from '@/lib/api-client';
import type { StoredGameRecord } from '@/lib/storage';
import { ImportIcon } from './NavIcons';

type ImportTab = 'chesscom' | 'lichess' | 'pgn';
type ImportPerspective = 'auto' | Color;

const IMPORT_USERS_KEY = 'pb_import_users_v1';

interface RememberedImportUsers {
  chesscom?: string;
  lichess?: string;
}

function loadRememberedUsers(): RememberedImportUsers {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(IMPORT_USERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as RememberedImportUsers;
    return {
      chesscom: typeof parsed.chesscom === 'string' ? parsed.chesscom.trim() || undefined : undefined,
      lichess: typeof parsed.lichess === 'string' ? parsed.lichess.trim() || undefined : undefined,
    };
  } catch {
    return {};
  }
}

function saveRememberedUser(platform: 'chesscom' | 'lichess', username: string): RememberedImportUsers {
  const clean = username.trim();
  const prev = loadRememberedUsers();
  const next: RememberedImportUsers = { ...prev, [platform]: clean || undefined };
  try {
    localStorage.setItem(IMPORT_USERS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

interface ImportHubProps {
  savedRecords: StoredGameRecord[];
  onLoadGame: (game: ImportedGame, autoReview?: boolean) => void;
  onOpenSaved: (record: StoredGameRecord) => void;
  onDeleteSaved: (id: string) => void;
  onViewHistory?: () => void;
}

function isChessComUrlLike(raw: string): boolean {
  const val = raw.trim();
  return /chess\.com\/game\//i.test(val) || /^\d{6,}$/.test(val);
}

function isLichessUrlLike(raw: string): boolean {
  const val = raw.trim();
  return val.includes('lichess.org/') || /^[a-zA-Z0-9]{8}$/.test(val);
}

export function ImportHub({
  savedRecords,
  onLoadGame,
  onOpenSaved,
  onDeleteSaved,
  onViewHistory,
}: ImportHubProps) {
  const [tab, setTab] = useState<ImportTab>('chesscom');
  const [perspective, setPerspective] = useState<ImportPerspective>('auto');
  const [chessComInput, setChessComInput] = useState('');
  const [lichessInput, setLichessInput] = useState('');
  const [pgnInput, setPgnInput] = useState('');
  const [queriedChessComUser, setQueriedChessComUser] = useState<string>('');
  const [queriedLichessUser, setQueriedLichessUser] = useState<string>('');
  const [rememberedUsers, setRememberedUsers] = useState<RememberedImportUsers>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userGames, setUserGames] = useState<GameSummary[]>([]);
  const [lichessGames, setLichessGames] = useState<GameSummary[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRememberedUsers(loadRememberedUsers());
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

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

  /**
   * Apply either the user's explicit White/Black override or smart Auto detection
   * (URL perspective/username hint -> queried archive username -> remembered username).
   */
  const applyPerspective = (game: ImportedGame, preferredUsername?: string): ImportedGame => {
    if (perspective === 'white' || perspective === 'black') {
      game.headers['ViewerColor'] = perspective;
      return game;
    }
    const existing = (game.headers['ViewerColor'] ?? '').trim().toLowerCase();
    if (existing === 'white' || existing === 'black') return game;

    const w = game.white.name.trim().toLowerCase();
    const b = game.black.name.trim().toLowerCase();
    const candidates = [
      preferredUsername,
      game.source === 'lichess' ? rememberedUsers.lichess : undefined,
      game.source === 'chesscom-url' || game.source === 'chesscom-pubapi' ? rememberedUsers.chesscom : undefined,
      rememberedUsers.chesscom,
      rememberedUsers.lichess,
    ]
      .map((u) => u?.trim().toLowerCase())
      .filter((u): u is string => Boolean(u));

    for (const candidate of candidates) {
      if (w === candidate && b !== candidate) {
        game.headers['ViewerColor'] = 'white';
        return game;
      }
      if (b === candidate && w !== candidate) {
        game.headers['ViewerColor'] = 'black';
        return game;
      }
    }
    return game;
  };

  const runAsync = async (fn: () => Promise<void>) => {
    setError(null);
    setLoading(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleChessComSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = chessComInput.trim();
    if (!val) {
      setError('Enter a Chess.com game URL or username.');
      return;
    }
    void runAsync(async () => {
      if (isChessComUrlLike(val)) {
        const game = await importChessComUrl(val);
        onLoadGame(applyPerspective(game), true);
      } else {
        const games = await fetchChessComUserGames(val);
        setQueriedChessComUser(val);
        setRememberedUsers(saveRememberedUser('chesscom', val));
        setUserGames(games);
        if (games.length === 0) {
          setError(`No recent archived games found for "${val}".`);
        }
      }
    });
  };

  const handleLichessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = lichessInput.trim();
    if (!val) {
      setError('Enter a Lichess game URL, 8-character ID, or username.');
      return;
    }
    void runAsync(async () => {
      if (isLichessUrlLike(val)) {
        const game = await importLichessUrl(val);
        onLoadGame(applyPerspective(game), true);
      } else {
        const games = await fetchLichessUserGames(val);
        setQueriedLichessUser(val);
        setRememberedUsers(saveRememberedUser('lichess', val));
        setLichessGames(games);
        if (games.length === 0) {
          setError(`No recent games found for Lichess user "${val}".`);
        }
      }
    });
  };

  const handlePgnOrFen = (e: React.FormEvent) => {
    e.preventDefault();
    const text = pgnInput.trim();
    if (!text) {
      setError('Paste a PGN game transcript or FEN position first.');
      return;
    }
    setError(null);
    try {
      const cleaned = text.replace(/^["']|["']$/g, '').trim();
      const parts = cleaned.split(/\s+/);
      const isFen =
        !cleaned.includes('[') &&
        !cleaned.includes('\n') &&
        cleaned.split('/').length === 8 &&
        parts.length >= 2 &&
        parts.length <= 6;
      const game = isFen ? parseFenGame(cleaned) : parsePgnGame(text, { source: 'pgn' });
      onLoadGame(applyPerspective(game), !isFen);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse PGN or FEN.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('PGN file is too large (max 2 MB).');
      return;
    }
    const text = await file.text();
    setPgnInput(text);
    setError(null);
    try {
      const game = parsePgnGame(text, { source: 'pgn' });
      onLoadGame(applyPerspective(game), true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse uploaded PGN file.');
    }
  };

  const handlePickSummary = (summary: GameSummary) => {
    try {
      const game = parsePgnGame(summary.pgn, {
        id: summary.id,
        source: summary.source,
        sourceUrl: summary.sourceUrl,
      });
      const preferred =
        summary.source === 'lichess'
          ? queriedLichessUser || lichessInput
          : queriedChessComUser || chessComInput;
      onLoadGame(applyPerspective(game, preferred), true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse game PGN.');
    }
  };

  const handleLoadSample = () => {
    const sample = parsePgnGame(SAMPLE_GAME_PGN, { source: 'sample' });
    sample.headers['ViewerColor'] = perspective === 'auto' ? 'black' : perspective;
    onLoadGame(sample, true);
  };

  const chessComIsUrl = isChessComUrlLike(chessComInput);
  const lichessIsUrl = isLichessUrlLike(lichessInput);
  const recentRecords = savedRecords.slice(0, 3);

  const renderGameSummaryList = (games: GameSummary[]) => (
    <div className="mt-4 max-w-full divide-y divide-white/8 overflow-hidden rounded-[12px] border border-white/8 bg-[#22211f]">
      {games.map((g) => (
        <div
          key={g.id}
          className="flex flex-col justify-between gap-2.5 px-3.5 py-3 transition-colors hover:bg-[#3b3833]/60 sm:flex-row sm:items-center sm:px-4"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13.5px] font-semibold text-ink">
              <span className="truncate max-w-[150px] sm:max-w-[180px]">{g.white.name}</span>
              {g.white.rating ? (
                <span className="font-mono text-[11.5px] font-normal tabular-nums text-ink-dim">
                  ({g.white.rating})
                </span>
              ) : null}
              <span className="text-[12px] text-ink-dim">vs</span>
              <span className="truncate max-w-[150px] sm:max-w-[180px]">{g.black.name}</span>
              {g.black.rating ? (
                <span className="font-mono text-[11.5px] font-normal tabular-nums text-ink-dim">
                  ({g.black.rating})
                </span>
              ) : null}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-muted">
              <span className="font-mono font-bold text-ink">{g.result}</span>
              {g.timeControl && (
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} /> {g.timeControl.label}
                </span>
              )}
              {g.date && <span className="text-ink-dim">{g.date}</span>}
              {g.openingName && <span className="truncate max-w-full">{g.openingName}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handlePickSummary(g)}
            className="pb-btn-primary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-[9px] px-4 py-1.5 text-[13px] font-extrabold sm:min-h-[36px] sm:w-auto"
          >
            Review
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[820px] overflow-x-clip px-4 py-5 sm:px-8 sm:py-8">
      {/* Header */}
      <div className="mb-5 hidden items-center gap-3.5 md:flex">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-white/10 bg-[#363330]">
          <ImportIcon size={24} />
        </div>
        <div className="min-w-0">
          <h1 className="text-[24px] font-extrabold tracking-[-0.025em] text-ink sm:text-[26px]">
            Import Game
          </h1>
          <p className="text-[13px] text-ink-muted sm:text-[13.5px]">
            Paste a game link, look up a username, or load PGN/FEN offline. Free local Stockfish analysis.
          </p>
        </div>
      </div>

      {/* 3-Segment Tab Bar */}
      <div
        role="tablist"
        aria-label="Import source"
        className="relative mb-4 grid grid-cols-3 gap-1 rounded-[12px] border border-white/8 bg-[#1f1e1c] p-1"
      >
        {(() => {
          const items = [
            { id: 'chesscom', label: 'Chess.com', mobileLabel: 'Chess.com', icon: <Link2 size={15} /> },
            { id: 'lichess', label: 'Lichess', mobileLabel: 'Lichess', icon: <Globe size={15} /> },
            { id: 'pgn', label: 'Paste PGN / FEN', mobileLabel: 'PGN / FEN', icon: <FileText size={15} /> },
          ] as const;
          const activeIndex = Math.max(
            0,
            items.findIndex((item) => item.id === tab)
          );
          return (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-1 rounded-[9px] bg-[#3b3833] shadow-[0_2px_0_rgba(0,0,0,0.32),inset_0_0_0_1px_rgba(255,255,255,0.09)] transition-transform duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
                style={{
                  width: 'calc((100% - 16px) / 3)',
                  transform: `translateX(calc(${activeIndex * 100}% + ${activeIndex * 4}px))`,
                }}
              />
              {items.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setTab(item.id);
                      setError(null);
                    }}
                    className={`relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-[13px] font-bold transition-[color,scale] duration-200 active:scale-[0.98] motion-reduce:transition-none sm:gap-2 sm:px-4 ${
                      active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {item.icon}
                    <span className="hidden sm:inline">{item.label}</span>
                    <span className="sm:hidden">{item.mobileLabel}</span>
                  </button>
                );
              })}
            </>
          );
        })()}
      </div>

      {/* Board Perspective Selector */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-[12px] border border-white/8 bg-[#24221f] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-[12.5px] font-bold text-ink">Board perspective</div>
          <p className="text-[11.5px] text-ink-dim">
            {perspective === 'auto'
              ? rememberedUsers.chesscom || rememberedUsers.lichess
                ? `Auto (${[rememberedUsers.chesscom, rememberedUsers.lichess].filter(Boolean).join(', ')})`
                : 'Auto-detects side from link or username'
              : `Always open as ${perspective === 'white' ? 'White' : 'Black'}`}
          </p>
        </div>
        <div
          role="radiogroup"
          aria-label="Imported game perspective"
          className="inline-flex shrink-0 rounded-[9px] border border-white/10 bg-[#1a1917] p-0.5"
        >
          {(
            [
              { id: 'auto', label: 'Auto' },
              { id: 'white', label: 'White' },
              { id: 'black', label: 'Black' },
            ] as const
          ).map((opt) => {
            const active = perspective === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPerspective(opt.id)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[7px] px-3 text-[12px] font-bold transition-colors sm:min-h-[34px] ${
                  active
                    ? 'bg-[#323d28] text-[#d9f0ba] ring-1 ring-inset ring-[#7fbf45]/45'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt.id === 'white' && (
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px] border border-black/30 bg-[#f0eee9]" />
                )}
                {opt.id === 'black' && (
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px] border border-white/25 bg-[#2a2825]" />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start justify-between gap-3 rounded-[10px] border border-[#ca3431]/45 bg-[#3a1f1e] px-3.5 py-2.5 text-[13px] text-[#f5b4b2]"
        >
          <span className="flex items-start gap-2">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-[#ff7769]" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded text-[#f5b4b2]/80 hover:bg-white/10 hover:text-white sm:h-6 sm:w-6"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Main Import Card */}
      {tab === 'chesscom' && (
        <form
          onSubmit={handleChessComSubmit}
          className="rounded-[14px] border border-white/8 bg-[#2a2825] p-4 sm:p-6"
        >

          <label
            htmlFor="pb-chesscom-input"
            className="mb-2.5 block text-[14.5px] font-bold text-ink"
          >
            Import from Chess.com
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="pb-chesscom-input"
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={chessComInput}
              onChange={(e) => setChessComInput(e.target.value)}
              placeholder="https://www.chess.com/game/live/... or username"
              className="pb-input min-h-[44px] flex-1 rounded-[10px] px-3.5 py-2.5 text-[16px] sm:text-[14px]"
            />
            <button
              type="submit"
              disabled={loading}
              className="pb-btn-primary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-[10px] px-5 py-2.5 text-[14px] font-extrabold sm:w-auto"
            >
              {loading && <Loader2 size={16} className="animate-spin" />}
              <span>{chessComIsUrl ? 'Import & Review' : 'Load Games'}</span>
            </button>
          </div>
          <p className="mt-2.5 text-[12px] text-ink-dim">
            Accepts live or daily game URLs (including <code className="font-mono text-ink-muted">?move=1</code>) or any username to browse recent archived games.
          </p>
          {userGames.length > 0 && renderGameSummaryList(userGames)}
        </form>
      )}

      {tab === 'lichess' && (
        <form
          onSubmit={handleLichessSubmit}
          className="rounded-[14px] border border-white/8 bg-[#2a2825] p-4 sm:p-6"
        >

          <label
            htmlFor="pb-lichess-input"
            className="mb-2.5 block text-[14.5px] font-bold text-ink"
          >
            Import from Lichess
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="pb-lichess-input"
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={lichessInput}
              onChange={(e) => setLichessInput(e.target.value)}
              placeholder="https://lichess.org/abcdefgh or username"
              className="pb-input min-h-[44px] flex-1 rounded-[10px] px-3.5 py-2.5 text-[16px] sm:text-[14px]"
            />
            <button
              type="submit"
              disabled={loading}
              className="pb-btn-primary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-[10px] px-5 py-2.5 text-[14px] font-extrabold sm:w-auto"
            >
              {loading && <Loader2 size={16} className="animate-spin" />}
              <span>{lichessIsUrl ? 'Import & Review' : 'Load Games'}</span>
            </button>
          </div>
          <p className="mt-2.5 text-[12px] text-ink-dim">
            Accepts any <code className="font-mono text-ink-muted">lichess.org</code> link, 8-character game ID, or player username.
          </p>
          {lichessGames.length > 0 && renderGameSummaryList(lichessGames)}
        </form>
      )}

      {tab === 'pgn' && (
        <form
          onSubmit={handlePgnOrFen}
          className="rounded-[14px] border border-white/8 bg-[#2a2825] p-4 sm:p-6"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>

              <label
                htmlFor="pb-pgn-textarea"
                className="text-[14.5px] font-bold text-ink"
              >
                Paste PGN or FEN
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard?.readText?.();
                    if (text) setPgnInput(text);
                  } catch {
                    setError('Clipboard access was denied. Tap inside the box and paste manually.');
                  }
                }}
                className="pb-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-bold sm:min-h-[36px]"
              >
                <span>Paste</span>
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="pb-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[12.5px] font-bold sm:min-h-[36px]"
              >
                <FileUp size={15} />
                <span>Upload .pgn</span>
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".pgn,.txt"
              className="hidden"
              onChange={handleFileUpload}
            />
          </div>

          <textarea
            id="pb-pgn-textarea"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            rows={7}
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            placeholder={'1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...\n\nor paste a FEN, e.g. rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'}
            className="pb-input min-h-[168px] w-full rounded-[10px] p-3.5 font-mono text-[16px] leading-relaxed sm:text-[13px]"
          />

          <div className="mt-3.5 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[12px] text-ink-dim">
              100% offline · Supports standard PGN or FEN
            </span>
            <button
              type="submit"
              className="pb-btn-primary min-h-[44px] rounded-[9px] px-5 py-2 text-[13.5px] font-extrabold sm:min-h-[40px]"
            >
              Load Position
            </button>
          </div>
        </form>
      )}

      {/* Quick Try Sample Game Banner */}
      <div className="mt-4 flex flex-col justify-between gap-3 rounded-[12px] border border-white/8 bg-[#2a2825] p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#363330] text-[#81b64c]">
            <Sparkles size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-bold text-ink">
              Want to test Game Review right away?
            </div>
            <div className="text-[12.5px] text-ink-muted">
              Load our built-in offline sample game with one click.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLoadSample}
          className="pb-btn-secondary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-[9px] px-4 py-2 text-[13px] font-bold sm:min-h-[38px] sm:w-auto"
        >
          <span>Try Sample Game</span>
        </button>
      </div>

      {/* Compact Recent Games Preview (Top 3 -> History) */}
      {recentRecords.length > 0 && (
        <section className="mt-6" aria-label="Recent games">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[13.5px] font-extrabold text-ink">Recent Games</h2>
              <span className="rounded-full bg-[#363330] px-2 py-0.5 font-mono text-[11px] font-bold text-ink-dim">
                {savedRecords.length}
              </span>
            </div>
            {onViewHistory && (
              <button
                type="button"
                onClick={onViewHistory}
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-[8px] px-2 text-[12.5px] font-bold text-[#a9d874] transition-colors hover:bg-white/[0.04] hover:text-[#c0e694] sm:min-h-[36px]"
              >
                <span>View all in History</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>

          <div className="space-y-2">
            {recentRecords.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col justify-between gap-2.5 rounded-[10px] border border-white/8 bg-[#2a2825] px-3.5 py-3 transition-colors hover:bg-[#3b3833]/60 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[13.5px] font-semibold text-ink">
                      {rec.game.white.name} vs {rec.game.black.name}
                    </span>
                    <span className="rounded bg-[#363330] px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink-muted">
                      {rec.game.result === '1/2-1/2' ? '½-½' : rec.game.result}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-ink-muted">
                    {rec.game.opening && (
                      <span className="truncate max-w-[240px]">{rec.game.opening.name}</span>
                    )}
                    {rec.review && (
                      <span className="font-mono font-semibold text-[#a9d874] tabular-nums">
                        {rec.review.whiteAccuracy.toFixed(0)}% / {rec.review.blackAccuracy.toFixed(0)}%
                      </span>
                    )}
                    <span className="font-mono text-ink-dim tabular-nums">
                      {new Date(rec.savedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {confirmDeleteId === rec.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteSaved(rec.id);
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[8px] bg-[#b53734] px-3 py-1.5 text-[12.5px] font-extrabold text-white transition-colors hover:bg-[#cc413d] sm:min-h-[34px] sm:flex-initial"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-[8px] px-3 py-1.5 text-[12.5px] font-bold sm:min-h-[34px]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenSaved(rec)}
                        className="pb-btn-secondary inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[8px] px-3.5 py-1.5 text-[12.5px] font-bold sm:min-h-[34px] sm:flex-initial"
                      >
                        Open
                      </button>
                      {rec.game.pgn?.trim() && (
                        <button
                          type="button"
                          onClick={() => void handleShareSaved(rec)}
                          aria-label={copiedId === rec.id ? 'PGN copied' : 'Share or copy PGN'}
                          title={copiedId === rec.id ? 'PGN copied' : 'Share or copy PGN'}
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] transition-colors sm:h-[34px] sm:w-[34px] ${
                            copiedId === rec.id
                              ? 'bg-[#2a3821] text-[#a9d874]'
                              : 'text-ink-dim hover:bg-white/[0.06] hover:text-ink'
                          }`}
                        >
                          {copiedId === rec.id ? <Check size={15} /> : <Share2 size={15} />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rec.id)}
                        aria-label="Delete saved game"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-ink-dim transition-colors hover:bg-[#3d1f1e] hover:text-[#f27977] sm:h-[34px] sm:w-[34px]"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
