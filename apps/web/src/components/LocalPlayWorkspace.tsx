'use client';

import { Capacitor } from '@capacitor/core';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BotTransport,
  GameSession,
  HumanizedStockfishBot,
  LocalTransport,
  computeBotWinStars,
  evalToWinProbability,
  formatScore,
  getBotProfile,
  getCheckColorForFen,
  getLegalDests,
  getPieceAssetUrl,
  getStartingFen,
  matchOpening,
  parsePgnGame,
  pickBotBanter,
  sanToSpokenText,
  winProbForColor,
  type BotAssistMode,
  type BotProfile,
  type BotResult,
  type BotStatsMap,
  type Color,
  type EngineScore,
  type GameSessionSnapshot,
  type ImportedGame,
  type MoveClassification,
  type ParsedMove,
  type PieceRole,
  type PieceSetId,
  type PromotionPiece,
} from '@project-brilliant/chess-core';
import { Clock, FlipVertical2, Loader2, MoreHorizontal } from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import { useMobileBack } from '@/lib/mobile-back';
import {
  StockfishWasmEngine,
  acquireStockfishWorker,
  releaseStockfishWorker,
} from '@/lib/stockfish-engine';
import {
  DEFAULT_PLAY_SETUP,
  loadBotStats,
  loadPlaySetup,
  recordBotGameResult,
  savePlaySetup,
  type PlayMode,
  type UserPreferences,
} from '@/lib/storage';
import { BotAvatar } from './BotAvatar';
import { BotPickerPanel } from './BotPickerPanel';
import { DEFAULT_TIME_CONTROL, TIME_CONTROL_PRESETS, TimeControlIcon, type TimeControlPreset } from './TimeControlIcons';
import { TimeControlPicker } from './TimeControlPicker';
import { BotStars } from './BotStars';
import { BrilliantLogo } from './BrilliantLogo';
import { ChessBoardStage, CHECKMATE_SEQUENCE_TOTAL_MS, findKingSquare, type BoardKingBadge } from './ChessBoardStage';
import { resolvePieceAnimationPreset } from '@/lib/piece-animations';
import { ClassificationBadge } from './ClassificationBadge';
import { CoachAvatar } from './CoachAvatar';
import { osTts, resolveCoachGender } from '@/lib/tts-engine';
import { CoachSpeechBubble } from './CoachSpeechBubble';
import { DesktopBoardShell } from './DesktopBoardShell';
import { EvalBar, HorizontalEvalBar } from './EvalBar';
import {
  GameOverOverlay,
  GameOverReopenChip,
  ResignConfirmDialog,
  type GameOverStats,
  type GameOverSummary,
} from './GameOverOverlay';
import { MobileBottomSheet } from './MobileBottomSheet';
import {
  BackIcon,
  BotGlyphIcon,
  CloseIcon,
  FlipBoardIcon,
  GameReviewIcon,
  HintIcon,
  NextIcon,
  PassPlayIcon,
  PlayFriendIcon,
  PlayIcon,
  PrevIcon,
  RematchIcon,
  ResignIcon,
  SettingsIcon,
  UndoIcon,
} from './NavIcons';
import { PlayerBar, formatClock } from './PlayerBar';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';
import { PlayFriendWorkspace } from './PlayFriendWorkspace';
import { PromotionPicker } from './PromotionPicker';

interface LocalPlayWorkspaceProps {
  prefs: UserPreferences;
  onAnalyzeGame: (game: ImportedGame) => void;
  onGameFinished?: (game: ImportedGame) => void;
  onExit: () => void;
  onOpenSettings: () => void;
  /** The app shell already draws the mobile top bar; hide the picker's own header. */
  hideMobileHeader?: boolean;
  /** Reports whether the mobile workspace is showing an immersive match (hides app chrome). */
  onImmersiveChange?: (immersive: boolean) => void;
  /** Optional deep-link trigger from the desktop hover flyout menu. */
  requestedPlayMode?: { mode: PlayMode; nonce: number } | null;
  /** Optional room code read from a shareable `#play?room=XXXXXX` link. */
  initialRoomCode?: string | null;
  onClearInitialRoomCode?: () => void;
}

interface PendingPromotion {
  orig: string;
  dest: string;
  color: Color;
  isPremove?: boolean;
}

interface PgnMeta {
  event: string;
  whiteName: string;
  whiteElo?: number;
  blackName: string;
  blackElo?: number;
  /** Side the user played, so Game Review opens from their perspective. */
  viewerColor?: Color;
  timeControl?: TimeControlPreset;
  /** Custom starting FEN when playing from a non-standard position. */
  initialFen?: string;
}

interface PausedBotGame {
  botId: string;
  humanColor: Color;
  fen: string;
  lastMove?: [string, string];
  moves: string[];
  whiteClock: number;
  blackClock: number;
  hintsUsed: number;
  undosUsed: number;
  initialFen?: string;
  timeControl: TimeControlPreset;
}

type BotStage = 'select' | 'playing';

const NEUTRAL_SCORE: EngineScore = { type: 'cp', value: 0 };

/** Keep the final position unobstructed for a beat before the result card appears. */
const RESULT_CARD_DELAY_MS = 900;

const ROLE_TO_CODE: Record<Exclude<PieceRole, 'king'>, string> = {
  pawn: 'P',
  knight: 'N',
  bishop: 'B',
  rook: 'R',
  queen: 'Q',
};

const MOBILE_ACTION_CLASS =
  'pb-press flex h-11 flex-col items-center justify-center gap-0.5 rounded-[10px] py-1 text-[11px] font-bold leading-none text-ink-muted active:bg-white/[0.06] disabled:opacity-40';

const MOBILE_SHEET_ROW_CLASS =
  'pb-sheet-item pb-m3-state flex w-full items-center gap-3 rounded-[14px] bg-[#302e2b] px-4 py-3.5 text-left text-[14.5px] font-bold text-ink hover:bg-[#3a3733] disabled:opacity-40';

/** Flat square action button used in the desktop play panel (flag / undo / hint). */
const PLAY_ACTION_CLASS =
  'inline-flex h-11 items-center justify-center rounded-[9px] bg-[#3a3835] text-ink transition-colors hover:bg-[#46433f] active:bg-[#33312e] disabled:opacity-40 disabled:hover:bg-[#3a3835]';

/** Small ghost icon button used in the desktop play panel utility row. */
const PLAY_UTILITY_CLASS =
  'flex h-8 w-8 items-center justify-center rounded-[7px] text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-ink-muted';

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return isMobile;
}

function isPawnPromotionMove(fen: string, orig: string, dest: string): Color | null {
  const destRank = dest[1];
  if (destRank !== '1' && destRank !== '8') return null;
  const file = orig.charCodeAt(0) - 97;
  const rank = Number(orig[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  const boardPart = fen.split(' ')[0] ?? '';
  const ranks = boardPart.split('/');
  const rowStr = ranks[7 - rank];
  if (!rowStr) return null;
  let col = 0;
  for (const ch of rowStr) {
    if (ch >= '1' && ch <= '8') {
      col += Number(ch);
    } else {
      if (col === file) {
        if (ch === 'P') return 'white';
        if (ch === 'p') return 'black';
        return null;
      }
      col++;
    }
  }
  return null;
}

function buildPgn(snap: GameSessionSnapshot, meta: PgnMeta): string {
  const tokens: string[] = [];
  for (let i = 0; i < snap.moves.length; i++) {
    const m = snap.moves[i]!;
    if (i % 2 === 0) tokens.push(`${Math.floor(i / 2) + 1}.`);
    tokens.push(m.san);
  }
  const result =
    snap.status === 'checkmate' || snap.status === 'resigned' || snap.status === 'timeout'
      ? snap.winner === 'white'
        ? '1-0'
        : '0-1'
      : snap.status === 'stalemate' || snap.status === 'draw'
        ? '1/2-1/2'
        : '*';
  const headers = [
    `[Event "${meta.event}"]`,
    '[Site "Project Brilliant"]',
    `[White "${meta.whiteName}"]`,
    `[Black "${meta.blackName}"]`,
  ];
  if (meta.whiteElo !== undefined) headers.push(`[WhiteElo "${meta.whiteElo}"]`);
  if (meta.blackElo !== undefined) headers.push(`[BlackElo "${meta.blackElo}"]`);
  if (meta.viewerColor) headers.push(`[ViewerColor "${meta.viewerColor}"]`);
  if (meta.initialFen) {
    headers.push('[SetUp "1"]', `[FEN "${meta.initialFen}"]`);
  }
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  const tcVal = !meta.timeControl
    ? '600'
    : meta.timeControl.unlimited
      ? '-'
      : meta.timeControl.incrementSec > 0
        ? `${meta.timeControl.initialSec}+${meta.timeControl.incrementSec}`
        : `${meta.timeControl.initialSec}`;
  headers.push(`[Date "${dateStr}"]`, `[TimeControl "${tcVal}"]`, `[Result "${result}"]`);
  return `${headers.join('\n')}\n\n${tokens.join(' ')} ${result}`;
}

function getCoachTip(snap: GameSessionSnapshot, score: EngineScore | null): string {
  if (snap.status === 'checkmate') {
    return `Checkmate — ${snap.winner === 'white' ? 'White' : 'Black'} wins! Tap Analyze in Game Review to see how it happened.`;
  }
  if (snap.status === 'resigned') {
    return `${snap.winner === 'white' ? 'White' : 'Black'} wins by resignation. Start a new game when you're ready.`;
  }
  if (snap.status === 'stalemate' || snap.status === 'draw') {
    return "It's a draw.";
  }
  if (snap.moves.length === 0) {
    return "Make your first move — I'll evaluate every position as you play.";
  }
  if (!score) {
    return 'Evaluating the position…';
  }
  if (score.type === 'mate') {
    return 'There is a forced mate on the board — find the finishing blow!';
  }
  if (Math.abs(score.value) <= 30) {
    return 'The position is roughly balanced. Improve your worst-placed piece.';
  }
  if (score.value > 0) {
    return `White is ahead by about ${formatScore(score)}. Keep the pressure on.`;
  }
  return `Black is ahead by about ${formatScore({ type: 'cp', value: Math.abs(score.value) })}. Look for counterplay.`;
}

function scoreToCpApprox(score: EngineScore): number {
  if (score.type === 'mate') {
    if (score.value === 0) return 0;
    return score.value > 0 ? 1500 : -1500;
  }
  return score.value;
}

const EMPTY_DESTS: Map<string, string[]> = new Map();

const PIECE_POINTS: Record<string, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
};

function buildGameOverSummary(
  snap: GameSessionSnapshot,
  isBotPlaying: boolean,
  humanColor: Color,
  botName: string
): GameOverSummary | null {
  if (
    snap.status === 'active' ||
    snap.status === 'waiting' ||
    snap.status === 'aborted'
  ) {
    return null;
  }
  if (snap.status === 'stalemate' || snap.status === 'draw') {
    const drawReasonLabel =
      snap.status === 'stalemate'
        ? 'By Stalemate'
        : snap.drawReason === 'repetition'
          ? 'By Threefold Repetition'
          : snap.drawReason === 'fifty-move'
            ? 'By 50-Move Rule'
            : snap.drawReason === 'insufficient-material'
              ? 'By Insufficient Material'
              : snap.drawReason === 'agreement'
                ? 'By Agreement'
                : 'By Draw';
    return {
      title: 'Draw',
      reason: drawReasonLabel,
      tip: 'A draw! Solid defense — review the game to see where you could have pushed for the win.',
      tone: 'draw',
    };
  }
  const resigned = snap.status === 'resigned';
  const timedOut = snap.status === 'timeout';
  const reason = timedOut ? 'On Time' : resigned ? 'By Resignation' : 'By Checkmate';
  if (isBotPlaying) {
    const humanWon = snap.winner === humanColor;
    if (humanWon) {
      return {
        title: 'You Won!',
        reason,
        tip: timedOut
          ? `${botName} ran out of time. Nice time management — review the game to check key moments.`
          : resigned
            ? `${botName} resigned. Great pressure — review the game to see your best moves.`
            : `Checkmate! You beat ${botName}. Review the game to relive your best moves.`,
        tone: 'win',
      };
    }
    return {
      title: resigned ? 'You Resigned' : timedOut ? 'Time Expired' : 'You Lost',
      reason,
      tip: timedOut
        ? `Your clock ran out against ${botName}. Try a longer time control or review to spot faster plans.`
        : `Tough one against ${botName}. Review the game to spot where things slipped, then come back stronger.`,
      tone: 'loss',
    };
  }
  const winnerName = snap.winner === 'white' ? 'White' : 'Black';
  return {
    title: `${winnerName} Won!`,
    reason,
    tip: 'Game over — review the moves to find the turning point and sharpen your play.',
    tone: 'win',
  };
}

function winProbabilityForMover(score: EngineScore, color: Color): number {
  return winProbForColor(evalToWinProbability(score), color);
}

function classifyMoveForSummary(
  move: ParsedMove,
  nextMove: ParsedMove | undefined,
  evalBefore: EngineScore | undefined,
  evalAfter: EngineScore | undefined,
  isBook: boolean
): MoveClassification {
  if (move.isCheckmate) return 'best';

  // Prefer the live depth-14 eval samples when both positions were evaluated.
  if (evalBefore && evalAfter) {
    const moverBefore = winProbabilityForMover(evalBefore, move.color);
    const moverAfter = winProbabilityForMover(evalAfter, move.color);
    const loss = moverBefore - moverAfter;
    if (loss <= 1.2) return 'best';
    if (loss <= 3.2) return 'excellent';
    if (loss <= 6.5) return 'good';
    if (loss <= 11) return 'inaccuracy';
    if (loss <= 19) return 'mistake';
    return 'blunder';
  }

  // Heuristic fallback when an evaluation sample is missing (fast play, premoves, Challenge mode).
  if (isBook) return 'best';
  if (move.promotion === 'q') return 'best';
  if (nextMove && nextMove.color !== move.color && nextMove.isCapture) {
    const lostValue = PIECE_POINTS[nextMove.capturedPiece ?? 'pawn'] ?? 0;
    const gainedValue = move.isCapture ? (PIECE_POINTS[move.capturedPiece ?? 'pawn'] ?? 0) : 0;
    const netLoss = lostValue - gainedValue;
    if (netLoss >= 5) return 'blunder';
    if (netLoss >= 3) return 'mistake';
  }
  if (move.isCapture || move.isCastle || move.isPromotion) return 'excellent';
  return 'good';
}

/** Lightweight move-summary estimate for the game-over card pills (full analysis runs on Game Review). */
function estimateGameStats(
  parsedMoves: ParsedMove[],
  isBotPlaying: boolean,
  humanColor: Color,
  bookPly: number,
  evalByPly: Map<number, EngineScore>
): GameOverStats | null {
  const counted = isBotPlaying
    ? parsedMoves.filter((m) => m.color === humanColor)
    : parsedMoves;
  if (counted.length === 0) return null;

  const nextByPly = new Map<number, ParsedMove>();
  for (let i = 0; i < parsedMoves.length - 1; i++) {
    const current = parsedMoves[i];
    const next = parsedMoves[i + 1];
    if (current && next) nextByPly.set(current.ply, next);
  }

  const counts: GameOverStats = {};
  for (const move of counted) {
    const classification = classifyMoveForSummary(
      move,
      nextByPly.get(move.ply),
      evalByPly.get(move.ply - 1),
      evalByPly.get(move.ply),
      move.ply <= bookPly
    );
    counts[classification] = (counts[classification] ?? 0) + 1;
  }
  return counts;
}

interface CapturedStripProps {
  pieces: Array<Exclude<PieceRole, 'king'>>;
  capturedColor: 'w' | 'b';
  pieceSetId: PieceSetId;
  advantage: number;
}

/** Small captured-material strip for one side (piece images + "+N" material advantage). */
function CapturedStrip({ pieces, capturedColor, pieceSetId, advantage }: CapturedStripProps) {
  if (pieces.length === 0 && advantage <= 0) return null;
  return (
    <div className="flex min-w-0 flex-nowrap items-center gap-1 overflow-hidden">
      {pieces.length > 0 && (
        <span className="flex shrink-0 items-center">
          {pieces.slice(0, 14).map((role, idx) => (
            <img
              key={`${role}-${idx}`}
              src={getPieceAssetUrl(pieceSetId, `${capturedColor}${ROLE_TO_CODE[role]}`)}
              alt=""
              aria-hidden="true"
              className="-ml-1.5 h-5 w-5 shrink-0 first:ml-0"
            />
          ))}
        </span>
      )}
      {advantage > 0 && (
        <span className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-[#a9d874]">
          +{advantage}
        </span>
      )}
    </div>
  );
}

const EMPTY_SNAPSHOT: GameSessionSnapshot = {
  id: 'play-idle',
  variant: 'standard',
  fen: getStartingFen(),
  turn: 'white',
  status: 'active',
  moves: [],
};

export function LocalPlayWorkspace({
  prefs,
  onAnalyzeGame,
  onGameFinished,
  onExit,
  onOpenSettings,
  hideMobileHeader = false,
  onImmersiveChange,
  requestedPlayMode = null,
  initialRoomCode = null,
  onClearInitialRoomCode,
}: LocalPlayWorkspaceProps) {
  const coachGender = resolveCoachGender(prefs);
  const isMobile = useIsMobile();
  const reducedMotion = usePrefersReducedMotion();

  // Play setup & persistent bot stats (hydrated client-side to avoid SSR mismatch).
  const [hydrated, setHydrated] = useState(false);
  const [playMode, setPlayMode] = useState<PlayMode>(DEFAULT_PLAY_SETUP.mode);
  const [friendImmersive, setFriendImmersive] = useState(false);
  const [botStage, setBotStage] = useState<BotStage>('select');
  const [selectedBotId, setSelectedBotId] = useState<string>(DEFAULT_PLAY_SETUP.botId);
  const [playAs, setPlayAs] = useState<'white' | 'random' | 'black'>(DEFAULT_PLAY_SETUP.playAs);
  const [assistMode, setAssistMode] = useState<BotAssistMode>(DEFAULT_PLAY_SETUP.assistMode);
  const [botChatEnabled, setBotChatEnabled] = useState<boolean>(DEFAULT_PLAY_SETUP.botChatEnabled !== false);
  const [showEvalBarOpt, setShowEvalBarOpt] = useState<boolean>(DEFAULT_PLAY_SETUP.showEvalBar !== false);
  const [allowHints, setAllowHints] = useState<boolean>(DEFAULT_PLAY_SETUP.allowHints !== false);
  const [allowUndo, setAllowUndo] = useState<boolean>(DEFAULT_PLAY_SETUP.allowUndo !== false);
  const [customFen, setCustomFen] = useState<string>('');
  const [activeInitialFen, setActiveInitialFen] = useState<string | undefined>(undefined);
  const [pausedBotGame, setPausedBotGame] = useState<PausedBotGame | null>(null);
  const [botStats, setBotStats] = useState<BotStatsMap>({});
  const [humanColor, setHumanColor] = useState<Color>('white');

  const selectedBot: BotProfile = useMemo(() => getBotProfile(selectedBotId), [selectedBotId]);
  const botColor: Color = humanColor === 'white' ? 'black' : 'white';
  const isBotPlaying = playMode === 'bots' && botStage === 'playing';
  const isBotSelect = playMode === 'bots' && botStage === 'select';
  const isChallengeMode = isBotPlaying && !showEvalBarOpt && !allowHints && !allowUndo;
  const showEvalBar = !isBotSelect && (isBotPlaying ? showEvalBarOpt : !isChallengeMode);

  // On phones, the bot picker and Play-a-Friend lobby sit inside the app shell
  // (header + tab bar); an active match, room wait, or Pass & Play goes immersive.
  const mobileImmersive = isMobile && (playMode === 'friend' ? friendImmersive : !isBotSelect);
  useEffect(() => {
    onImmersiveChange?.(mobileImmersive);
  }, [mobileImmersive, onImmersiveChange]);
  useEffect(
    () => () => {
      onImmersiveChange?.(false);
    },
    [onImmersiveChange]
  );

  const sessionRef = useRef<GameSession | null>(null);
  const [snap, setSnap] = useState<GameSessionSnapshot>(EMPTY_SNAPSHOT);
  const [orientation, setOrientation] = useState<Color>('white');
  const [tabletopMirrored, setTabletopMirrored] = useState<boolean>(true);
  const isTabletopActive = playMode === 'local' && tabletopMirrored;
  const [timeControl, setTimeControl] = useState<TimeControlPreset>(DEFAULT_TIME_CONTROL);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [whiteClock, setWhiteClock] = useState(DEFAULT_TIME_CONTROL.initialSec);
  const [blackClock, setBlackClock] = useState(DEFAULT_TIME_CONTROL.initialSec);

  // Bot runtime state
  const [botThinking, setBotThinking] = useState(false);
  const [showThinking, setShowThinking] = useState(false);
  const [botError, setBotError] = useState<string | null>(null);
  const [botMessage, setBotMessage] = useState<string>(() => selectedBot.banter.greeting[0] ?? selectedBot.tagline);
  const botEngineRef = useRef<StockfishWasmEngine | null>(null);
  const recordedGameIdRef = useRef<string | null>(null);
  const prevMoveCountRef = useRef<number>(0);
  const prevEvalByPlyRef = useRef<Map<number, EngineScore>>(new Map());
  const swungPlyRef = useRef<number>(-1);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [undosUsed, setUndosUsed] = useState(0);
  const hintCountedFenRef = useRef<string | null>(null);

  // Real-time Stockfish evaluation of the position on the board (skipped in Challenge / picker).
  const [evalScore, setEvalScore] = useState<EngineScore | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const evalEngineRef = useRef<StockfishWasmEngine | null>(null);
  const evalAbortRef = useRef<AbortController | null>(null);

  // History browsing, options sheet, hint arrow, undo guard, promotion picker.
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [hintArrow, setHintArrow] = useState<{ orig: string; dest: string } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);
  const [premove, setPremove] = useState<{ orig: string; dest: string } | null>(null);
  const [premoveResetKey, setPremoveResetKey] = useState(0);
  const [resultDismissed, setResultDismissed] = useState(false);
  const [resultAnimPlayed, setResultAnimPlayed] = useState(false);
  const [resignOpen, setResignOpen] = useState(false);
  /** True once the end-of-game board has been shown long enough for the result card. */
  const [resultReady, setResultReady] = useState(false);

  const hintEngineRef = useRef<StockfishWasmEngine | null>(null);
  const hintAbortRef = useRef<AbortController | null>(null);
  const hintTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lowTimePlayedRef = useRef<{ white: boolean; black: boolean }>({ white: false, black: false });
  const flaggedGameIdRef = useRef<string | null>(null);
  const undoingRef = useRef(false);
  const moveBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  // Hydrate persisted Play setup and Bot stats once on client mount.
  useEffect(() => {
    const saved = loadPlaySetup();
    setPlayMode(saved.mode);
    setSelectedBotId(getBotProfile(saved.botId).id);
    setPlayAs(saved.playAs);
    setOrientation(saved.playAs === 'black' ? 'black' : 'white');
    setAssistMode(saved.assistMode);
    setBotChatEnabled(saved.botChatEnabled !== false);
    setShowEvalBarOpt(saved.showEvalBar !== false);
    setAllowHints(saved.allowHints !== false);
    setAllowUndo(saved.allowUndo !== false);
    setTabletopMirrored(saved.tabletopMirrored !== false);
    const savedTc = TIME_CONTROL_PRESETS.find((t) => t.id === saved.timeControlId) ?? DEFAULT_TIME_CONTROL;
    setTimeControl(savedTc);
    setWhiteClock(savedTc.initialSec);
    setBlackClock(savedTc.initialSec);
    setBotStats(loadBotStats());
    setHydrated(true);
  }, []);

  // Persist setup changes after hydration.
  useEffect(() => {
    if (!hydrated) return;
    savePlaySetup({
      mode: playMode,
      botId: selectedBotId,
      playAs,
      assistMode,
      timeControlId: timeControl.id,
      tabletopMirrored,
      botChatEnabled,
      showEvalBar: showEvalBarOpt,
      allowHints,
      allowUndo,
    });
  }, [
    hydrated,
    playMode,
    selectedBotId,
    playAs,
    assistMode,
    timeControl.id,
    tabletopMirrored,
    botChatEnabled,
    showEvalBarOpt,
    allowHints,
    allowUndo,
  ]);

  // Delay the subtle "Thinking…" indicator so instant book moves don't flicker.
  useEffect(() => {
    if (!botThinking) {
      setShowThinking(false);
      return;
    }
    const timer = setTimeout(() => setShowThinking(true), 300);
    return () => clearTimeout(timer);
  }, [botThinking]);

  const disposeBotEngine = () => {
    releaseStockfishWorker(botEngineRef.current);
    botEngineRef.current = null;
  };

  const disposeEvalEngine = () => {
    evalAbortRef.current?.abort();
    evalAbortRef.current = null;
    releaseStockfishWorker(evalEngineRef.current);
    evalEngineRef.current = null;
    setEvalScore(null);
    setEvalLoading(false);
  };

  const disposeHintEngine = () => {
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
    if (hintTimeoutRef.current) {
      clearTimeout(hintTimeoutRef.current);
      hintTimeoutRef.current = null;
    }
    releaseStockfishWorker(hintEngineRef.current);
    hintEngineRef.current = null;
    setHintArrow(null);
    setHintLoading(false);
  };

  const clearPremove = () => {
    setPremove(null);
    setPremoveResetKey((n) => n + 1);
  };

  const resetMatchUi = () => {
    setWhiteClock(timeControl.initialSec);
    setBlackClock(timeControl.initialSec);
    setViewPly(null);
    setHintArrow(null);
    setOptionsOpen(false);
    setPendingPromotion(null);
    setBotError(null);
    setBotThinking(false);
    setShowThinking(false);
    setEvalScore(null);
    setResultDismissed(false);
    setResultAnimPlayed(false);
    setResignOpen(false);
    setPremove(null);
    setPremoveResetKey((n) => n + 1);
    lowTimePlayedRef.current = { white: false, black: false };
    flaggedGameIdRef.current = null;
    prevEvalByPlyRef.current = new Map();
    swungPlyRef.current = -1;
  };

  const startLocalGame = (initialMoves?: string[]) => {
    sessionRef.current?.dispose();
    disposeBotEngine();
    resetMatchUi();
    recordedGameIdRef.current = null;
    prevMoveCountRef.current = initialMoves?.length ?? 0;

    const s = new GameSession(`local-${Date.now()}`, new LocalTransport(), {
      initialMoves,
    });
    sessionRef.current = s;
    s.subscribe(setSnap);
    void s.start();
  };

  const startBotGame = (options?: {
    bot?: BotProfile;
    chosenHumanColor?: Color;
    initialMoves?: string[];
    initialFen?: string;
    whiteClockSec?: number;
    blackClockSec?: number;
    hintsCount?: number;
    undosCount?: number;
    timeControlOverride?: TimeControlPreset;
    reuseBotEngine?: boolean;
    keepGameId?: boolean;
  }) => {
    const bot = options?.bot ?? selectedBot;
    const resolvedColor: Color =
      options?.chosenHumanColor ??
      (playAs === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : playAs);
    const resolvedBotColor: Color = resolvedColor === 'white' ? 'black' : 'white';
    const initialMoves = options?.initialMoves;
    const effectiveFen = (options?.initialFen ?? (customFen.trim() || undefined)) || undefined;
    const effectiveTc = options?.timeControlOverride ?? timeControl;

    sessionRef.current?.dispose();
    if (!options?.reuseBotEngine) {
      disposeBotEngine();
      botEngineRef.current = acquireStockfishWorker();
    } else if (!botEngineRef.current) {
      botEngineRef.current = acquireStockfishWorker();
    }

    resetMatchUi();
    setPausedBotGame(null);
    setActiveInitialFen(effectiveFen);
    if (options?.timeControlOverride) setTimeControl(options.timeControlOverride);
    if (options?.whiteClockSec !== undefined) setWhiteClock(options.whiteClockSec);
    else setWhiteClock(effectiveTc.initialSec);
    if (options?.blackClockSec !== undefined) setBlackClock(options.blackClockSec);
    else setBlackClock(effectiveTc.initialSec);
    setHumanColor(resolvedColor);
    setOrientation(resolvedColor);
    if (!options?.keepGameId) {
      recordedGameIdRef.current = null;
      setHintsUsed(options?.hintsCount ?? 0);
      setUndosUsed(options?.undosCount ?? 0);
      hintCountedFenRef.current = null;
      setBotMessage(pickBotBanter(bot, 'greeting'));
    }
    prevMoveCountRef.current = initialMoves?.length ?? 0;

    const botEngine = new HumanizedStockfishBot(bot, botEngineRef.current);
    const transport = new BotTransport({
      botColor: resolvedBotColor,
      botEngine,
      initialFen: effectiveFen,
      initialMoves,
      onThinkingChange: setBotThinking,
      onError: (err) => setBotError(err.message),
    });

    const gameId =
      options?.keepGameId && sessionRef.current?.id
        ? sessionRef.current.id
        : `bot-${bot.id}-${Date.now()}`;

    const s = new GameSession(gameId, transport, { initialFen: effectiveFen, initialMoves });
    sessionRef.current = s;
    s.subscribe(setSnap);
    setBotStage('playing');
    void s.start();
  };

  // Start Local Pass & Play automatically when hydrated in local mode.
  useEffect(() => {
    if (!hydrated) return;
    if (playMode === 'local') {
      setBotStage('select');
      startLocalGame();
    } else if (botStage === 'select') {
      sessionRef.current?.dispose();
      sessionRef.current = null;
      disposeBotEngine();
      setSnap(EMPTY_SNAPSHOT);
      setBotThinking(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, playMode]);

  // Clean up all workers & sessions on unmount.
  useEffect(() => {
    return () => {
      sessionRef.current?.dispose();
      disposeBotEngine();
      disposeEvalEngine();
      disposeHintEngine();
    };
  }, []);

  const handleSelectTimeControl = useCallback(
    (preset: TimeControlPreset) => {
      setTimeControl(preset);
      if (isBotSelect || snap.moves.length === 0) {
        setWhiteClock(preset.initialSec);
        setBlackClock(preset.initialSec);
        lowTimePlayedRef.current = { white: false, black: false };
        flaggedGameIdRef.current = null;
      }
    },
    [isBotSelect, snap.moves.length]
  );

  // Clocks tick during active games (after move 1), skipped for Unlimited mode.
  // Use 1s cadence above 20.5s (tenths are only displayed below 20s) and 100ms
  // precision in time trouble so the workspace isn't re-rendered 10x/sec unnecessarily.
  const activeClockSec = snap.turn === 'white' ? whiteClock : blackClock;
  const activeClockRef = useRef(activeClockSec);
  activeClockRef.current = activeClockSec;

  useEffect(() => {
    if (isBotSelect || timeControl.unlimited || snap.status !== 'active' || snap.moves.length === 0) return;
    let timer = 0;
    let lastTick = performance.now();
    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      const cur = activeClockRef.current;
      if (cur <= 0) {
        if (flaggedGameIdRef.current !== snap.id) {
          flaggedGameIdRef.current = snap.id;
          void sessionRef.current?.flag(snap.turn);
        }
        return;
      }
      const delay = cur <= 20.5 ? 100 : Math.min(1000, Math.max(100, (cur - 20) * 1000));
      timer = window.setTimeout(() => {
        if (cancelled) return;
        const now = performance.now();
        const elapsed = Math.max(0, (now - lastTick) / 1000);
        lastTick = now;
        const side = snap.turn;
        const next = Math.max(0, Math.round((activeClockRef.current - elapsed) * 10) / 10);
        activeClockRef.current = next;
        const setClock = side === 'white' ? setWhiteClock : setBlackClock;
        setClock(next);
        if (next > 0 && next <= 10 && !lowTimePlayedRef.current[side]) {
          lowTimePlayedRef.current[side] = true;
          void audioEngine.play('LowTime');
        }
        if (next <= 0) {
          if (flaggedGameIdRef.current !== snap.id) {
            flaggedGameIdRef.current = snap.id;
            void sessionRef.current?.flag(side);
          }
          return;
        }
        scheduleNext();
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isBotSelect, timeControl.unlimited, snap.id, snap.status, snap.turn, snap.moves.length]);

  // Play acoustic sounds & trigger reactive bot banter on every new move (human or bot).
  useEffect(() => {
    const count = snap.moves.length;
    if (count > prevMoveCountRef.current) {
      const mv = snap.moves[count - 1];
      if (mv) {
        audioEngine.playMove({
          isCapture: mv.san.includes('x'),
          isCheck: mv.san.includes('+'),
          isCheckmate: mv.san.includes('#'),
          isCastle: mv.san.startsWith('O-O'),
          isPromotion: mv.san.includes('='),
        });
        if (prefs.ttsAnnounceMoves) {
          void osTts
            .speak(sanToSpokenText(mv.san), {
              voiceId: prefs.ttsTier === 'os' ? prefs.ttsVoiceId : undefined,
              rate: prefs.ttsRate,
            })
            .catch(() => undefined);
        }
        if (!timeControl.unlimited && timeControl.incrementSec > 0) {
          if (mv.color === 'white') {
            setWhiteClock((c) => Math.round((c + timeControl.incrementSec) * 10) / 10);
          } else {
            setBlackClock((c) => Math.round((c + timeControl.incrementSec) * 10) / 10);
          }
        }

        if (isBotPlaying && snap.status === 'active') {
          const openingMatch = matchOpening(snap.moves.map((m) => m.san));
          if (openingMatch && count <= openingMatch.ply && count <= 8) {
            setBotMessage(pickBotBanter(selectedBot, 'opening'));
          } else if (mv.san.includes('+')) {
            setBotMessage(pickBotBanter(selectedBot, 'check'));
          } else if (mv.san.includes('x')) {
            setBotMessage(pickBotBanter(selectedBot, 'capture'));
          } else if (count % 3 === 0) {
            setBotMessage(pickBotBanter(selectedBot, 'quiet'));
          }
        }
      }
      prevMoveCountRef.current = count;
    } else if (count < prevMoveCountRef.current) {
      prevMoveCountRef.current = count;
    }
  }, [snap.moves, snap.status, isBotPlaying, selectedBot, timeControl.unlimited, timeControl.incrementSec]);

  // Record W/D/L stats for bot matches and auto-save completed games to History.
  useEffect(() => {
    if (
      snap.status !== 'checkmate' &&
      snap.status !== 'resigned' &&
      snap.status !== 'timeout' &&
      snap.status !== 'stalemate' &&
      snap.status !== 'draw'
    ) {
      return;
    }
    if (snap.moves.length === 0) return;
    if (recordedGameIdRef.current === snap.id) return;
    recordedGameIdRef.current = snap.id;

    if (snap.status === 'timeout') {
      void audioEngine.play(
        isBotPlaying && snap.winner !== humanColor ? 'Defeat' : 'Victory'
      );
    }

    if (isBotPlaying) {
      let result: BotResult;
      if (snap.status === 'stalemate' || snap.status === 'draw') {
        result = 'draw';
        setBotMessage(pickBotBanter(selectedBot, 'draw'));
      } else if (snap.winner === humanColor) {
        result = 'win';
        setBotMessage(pickBotBanter(selectedBot, 'playerWin'));
      } else {
        result = 'loss';
        setBotMessage(pickBotBanter(selectedBot, 'botWin'));
      }
      const earnedStars = result === 'win' ? computeBotWinStars(hintsUsed, undosUsed) : undefined;
      setBotStats(recordBotGameResult(selectedBot.id, result, assistMode, earnedStars));
    }

    if (onGameFinished) {
      const source = playMode === 'bots' ? 'bot' : 'local';
      const meta: PgnMeta =
        playMode === 'bots'
          ? {
              event: `vs ${selectedBot.name} (${selectedBot.rating})`,
              whiteName: humanColor === 'white' ? 'You' : selectedBot.name,
              whiteElo: humanColor === 'white' ? undefined : selectedBot.rating,
              blackName: humanColor === 'black' ? 'You' : selectedBot.name,
              blackElo: humanColor === 'black' ? undefined : selectedBot.rating,
              viewerColor: humanColor,
              timeControl,
            }
          : {
              event: 'Local Pass & Play',
              whiteName: 'White Player',
              blackName: 'Black Player',
              timeControl,
            };
      try {
        const finishedGame = parsePgnGame(buildPgn(snap, meta), { id: snap.id, source });
        onGameFinished(finishedGame);
      } catch {
        // ignore malformed PGN on incomplete state
      }
    }
  }, [isBotPlaying, playMode, snap, selectedBot, humanColor, assistMode, hintsUsed, undosUsed, timeControl, onGameFinished]);

  // Stream Stockfish depth-14 lines into the Evaluation Bar (disabled in picker & Challenge mode).
  useEffect(() => {
    if (!showEvalBar) {
      disposeEvalEngine();
      return;
    }

    evalAbortRef.current?.abort();

    if (snap.status === 'checkmate') {
      setEvalScore({ type: 'mate', value: snap.winner === 'white' ? 1 : -1 });
      setEvalLoading(false);
      return;
    }
    if (snap.status === 'stalemate' || snap.status === 'draw') {
      setEvalScore(NEUTRAL_SCORE);
      setEvalLoading(false);
      return;
    }
    if (snap.status !== 'active') {
      setEvalLoading(false);
      return;
    }

    const ctrl = new AbortController();
    evalAbortRef.current = ctrl;
    setEvalLoading(true);
    const ply = snap.moves.length;
    let lastEvalProgressAt = 0;

    const compactOrNative = isMobile || Capacitor.isNativePlatform();
    const evalDelayMs = compactOrNative ? 260 : 0;
    const evalDepth = compactOrNative ? 10 : 14;
    const evalNodes = compactOrNative ? 60_000 : undefined;
    const progressThrottleMs = compactOrNative ? 200 : 120;

    const timer = window.setTimeout(() => {
      if (ctrl.signal.aborted) return;
      void (async () => {
        try {
          if (!evalEngineRef.current) {
            evalEngineRef.current = acquireStockfishWorker();
          }
          const res = await evalEngineRef.current.analyze({
            fen: snap.fen,
            depth: evalDepth,
            nodes: evalNodes,
            multiPv: 1,
            signal: ctrl.signal,
            onProgress: (line) => {
              if (ctrl.signal.aborted || line.multipv !== 1) return;
              // Skip ultra-shallow guesses and throttle bursts so the bar glides smoothly
              // toward stable depth lines instead of darting on every UCI info line.
              if (line.depth < 3 && line.score.type !== 'mate') return;
              const now = performance.now();
              if (now - lastEvalProgressAt < progressThrottleMs && line.score.type !== 'mate') return;
              lastEvalProgressAt = now;
              setEvalScore(line.score);
            },
          });
          if (ctrl.signal.aborted) return;
          const top = res.lines[0];
          if (top) {
            setEvalScore(top.score);
            prevEvalByPlyRef.current.set(ply, top.score);
            // Detect dramatic eval swings for reactive banter in Friendly bot games.
            if (isBotPlaying && ply > 0 && swungPlyRef.current !== ply) {
              const prevScore = prevEvalByPlyRef.current.get(ply - 1);
              const lastMove = snap.moves[ply - 1];
              if (prevScore && lastMove) {
                const sign = lastMove.color === 'white' ? 1 : -1;
                const deltaForMover = (scoreToCpApprox(top.score) - scoreToCpApprox(prevScore)) * sign;
                if (lastMove.color === botColor && deltaForMover <= -220) {
                  swungPlyRef.current = ply;
                  setBotMessage(pickBotBanter(selectedBot, 'blunder'));
                } else if (lastMove.color === humanColor && deltaForMover >= 220) {
                  swungPlyRef.current = ply;
                  setBotMessage(pickBotBanter(selectedBot, 'brilliant'));
                }
              }
            }
          }
          setEvalLoading(false);
        } catch (err) {
          if (ctrl.signal.aborted) return;
          if (err instanceof Error && err.message.toLowerCase().includes('cancel')) return;
          setEvalLoading(false);
        }
      })();
    }, evalDelayMs);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [showEvalBar, snap.fen, snap.status, snap.winner, snap.moves.length, isBotPlaying, botColor, humanColor, selectedBot]);

  const previewFen = isBotSelect
    ? pausedBotGame?.fen || customFen.trim() || EMPTY_SNAPSHOT.fen
    : snap.fen;
  const previewLastMove: [string, string] | undefined =
    isBotSelect && pausedBotGame ? pausedBotGame.lastMove : undefined;
  const dests = useMemo(() => getLegalDests(previewFen), [previewFen]);
  const lastMoveObj = snap.moves[snap.moves.length - 1];
  const lastMovePair: [string, string] | undefined = lastMoveObj
    ? [lastMoveObj.uci.slice(0, 2), lastMoveObj.uci.slice(2, 4)]
    : undefined;

  // Viewed position for mobile history browsing (null = live).
  const viewedPly = viewPly === null ? snap.moves.length : Math.min(viewPly, snap.moves.length);
  const viewedMove = viewedPly > 0 ? snap.moves[viewedPly - 1] : undefined;
  const viewedFen = viewedMove ? viewedMove.fen : activeInitialFen ?? getStartingFen();
  const viewedLastMove: [string, string] | undefined = viewedMove
    ? [viewedMove.uci.slice(0, 2), viewedMove.uci.slice(2, 4)]
    : undefined;
  const viewedTurn: Color = viewedFen.split(' ')[1] === 'b' ? 'black' : 'white';
  // History browsing is read-only, so only the live position has move destinations.
  const viewedDests = viewPly === null ? dests : EMPTY_DESTS;

  const pgnMeta: PgnMeta = useMemo(() => {
    if (playMode === 'bots') {
      const botIsWhite = botColor === 'white';
      return {
        event: 'Play vs. Bot',
        whiteName: botIsWhite ? selectedBot.name : 'You',
        whiteElo: botIsWhite ? selectedBot.rating : undefined,
        blackName: botIsWhite ? 'You' : selectedBot.name,
        blackElo: botIsWhite ? undefined : selectedBot.rating,
        viewerColor: humanColor,
        initialFen: activeInitialFen,
      };
    }
    return {
      event: 'Local Pass & Play',
      whiteName: 'White',
      blackName: 'Black',
    };
  }, [playMode, botColor, selectedBot, humanColor, activeInitialFen]);

  // Parsed PGN powers the captured-material strip.
  const parsedMoves = useMemo<ParsedMove[]>(() => {
    if (snap.moves.length === 0) return [];
    try {
      return parsePgnGame(buildPgn(snap, pgnMeta), {
        source: playMode === 'bots' ? 'bot' : 'local',
      }).moves;
    } catch {
      return [];
    }
  }, [snap.moves, snap.status, snap.winner, pgnMeta, playMode]);
  const materialMove = viewedPly > 0 ? parsedMoves[viewedPly - 1] : undefined;

  // Any position change clears the hint arrow and cancels a pending hint search.
  useEffect(() => {
    setHintArrow(null);
    if (hintTimeoutRef.current) {
      clearTimeout(hintTimeoutRef.current);
      hintTimeoutRef.current = null;
    }
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
    setHintLoading(false);
  }, [snap.fen]);

  // Premoves only apply to the live position; stepping into history discards them.
  useEffect(() => {
    if (viewPly === null) return;
    setPremove(null);
    setPremoveResetKey((n) => n + 1);
  }, [viewPly]);

  // Clear queued premoves as soon as the game reaches a terminal state.
  useEffect(() => {
    if (snap.status === 'active' || snap.status === 'waiting') return;
    setPremove(null);
    setPremoveResetKey((n) => n + 1);
  }, [snap.status, snap.id]);

  // Keep the highlighted move visible in the mobile move strip.
  useEffect(() => {
    if (!isMobile || isBotSelect) return;
    const el = moveBtnRefs.current[viewedPly - 1];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }
  }, [viewedPly, snap.moves.length, isMobile, isBotSelect]);

  // Keep the newest move visible in the desktop move list.
  useEffect(() => {
    const el = moveListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [snap.moves.length]);

  const submitBoardMove = async (
    orig: string,
    dest: string,
    promotion?: PromotionPiece,
    isPremove = false
  ) => {
    const s = sessionRef.current;
    if (!s) return;
    // A premove is played only after the bot's move has landed, so bypass the
    // "human turn + bot idle" guard that blocks ordinary board moves.
    if (
      !isPremove &&
      isBotPlaying &&
      (botThinking || s.getSnapshot().turn !== humanColor)
    ) {
      return;
    }

    const uci = `${orig}${dest}${promotion ?? ''}`;
    const ok = await s.submitMove(uci);
    if (ok) {
      setViewPly(null);
      setHintArrow(null);
    } else if (!promotion) {
      setBoardSyncNonce((n) => n + 1);
    }
  };

  const handleMoveRef = useRef<(orig: string, dest: string, meta?: { premove: boolean }) => void>(() => {});
  const stableHandleMove = useCallback(
    (orig: string, dest: string, meta?: { premove: boolean }) => {
      handleMoveRef.current(orig, dest, meta);
    },
    []
  );

  const handleMove = (orig: string, dest: string, meta?: { premove: boolean }) => {
    if (isBotSelect) {
      if (playAs !== 'white' || customFen.trim()) return;
      const legalTargets = dests.get(orig);
      if (!legalTargets || !legalTargets.includes(dest)) {
        setBoardSyncNonce((n) => n + 1);
        return;
      }
      const promoColor = isPawnPromotionMove(EMPTY_SNAPSHOT.fen, orig, dest);
      if (promoColor) {
        setPendingPromotion({ orig, dest, color: promoColor });
        return;
      }
      audioEngine.playMove({
        isCapture: false,
        isCheck: false,
        isCheckmate: false,
        isCastle: false,
        isPromotion: false,
      });
      startBotGame({
        bot: selectedBot,
        chosenHumanColor: 'white',
        initialMoves: [`${orig}${dest}`],
      });
      return;
    }

    const s = sessionRef.current;
    if (!s) return;
    const isPremove = !!meta?.premove;
    const currentSnap = s.getSnapshot();
    if (
      !isPremove &&
      isBotPlaying &&
      (botThinking || currentSnap.turn !== humanColor)
    ) {
      return;
    }

    const promoColor = isPawnPromotionMove(currentSnap.fen, orig, dest);
    if (promoColor) {
      setPendingPromotion({ orig, dest, color: promoColor, isPremove });
      return;
    }
    void submitBoardMove(orig, dest, undefined, isPremove);
  };
  handleMoveRef.current = handleMove;

  const handleSendToReview = () => {
    if (snap.moves.length === 0) return;
    clearPremove();
    const source = playMode === 'bots' ? 'bot' : 'local';
    onAnalyzeGame(parsePgnGame(buildPgn(snap, { ...pgnMeta, timeControl }), { id: snap.id, source }));
  };

  const handleReopenResult = () => {
    setViewPly(null);
    setResultDismissed(false);
  };

  const handlePrevMove = () => {
    if (viewPly === null) {
      setViewPly(Math.max(0, snap.moves.length - 1));
    } else {
      setViewPly(Math.max(0, viewPly - 1));
    }
  };

  const handleNextMove = () => {
    if (viewPly === null) return;
    if (viewPly + 1 >= snap.moves.length) {
      setViewPly(null);
    } else {
      setViewPly(viewPly + 1);
    }
  };

  const handleUndo = async () => {
    if (undoingRef.current || (isBotPlaying && !allowUndo) || snap.status !== 'active') return;
    const moves = snap.moves;
    if (moves.length === 0) return;
    const humanHasMoved = isBotPlaying
      ? moves.some((_, idx) => (idx % 2 === 0 ? 'white' : 'black') === humanColor)
      : true;
    if (isBotPlaying && !humanHasMoved) return;
    undoingRef.current = true;
    setUndoing(true);
    setViewPly(null);
    setHintArrow(null);
    setOptionsOpen(false);
    setPendingPromotion(null);
    try {
      if (isBotPlaying) {
        setUndosUsed((n) => n + 1);
        hintCountedFenRef.current = null;
        const keepCount =
          snap.turn === humanColor && moves.length >= 2
            ? moves.length - 2
            : Math.max(0, moves.length - 1);
        const keptUcis = moves.slice(0, keepCount).map((m) => m.uci);
        startBotGame({
          bot: selectedBot,
          chosenHumanColor: humanColor,
          initialMoves: keptUcis,
          reuseBotEngine: true,
          keepGameId: true,
        });
      } else {
        const keptUcis = moves.slice(0, -1).map((m) => m.uci);
        startLocalGame(keptUcis);
      }
    } finally {
      undoingRef.current = false;
      setUndoing(false);
    }
  };

  const handleHint = async () => {
    if ((isBotPlaying && !allowHints) || isBotSelect) return;
    if (snap.status !== 'active' || viewPly !== null) return;
    if (isBotPlaying && (botThinking || snap.turn !== humanColor)) return;
    hintAbortRef.current?.abort();
    if (hintTimeoutRef.current) {
      clearTimeout(hintTimeoutRef.current);
      hintTimeoutRef.current = null;
    }
    const ctrl = new AbortController();
    hintAbortRef.current = ctrl;
    setHintArrow(null);
    setHintLoading(true);
    const requestedFen = snap.fen;
    try {
      if (!hintEngineRef.current) {
        hintEngineRef.current = acquireStockfishWorker();
      }
      const res = await hintEngineRef.current.analyze({
        fen: requestedFen,
        depth: 12,
        multiPv: 1,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      const uci = res.lines[0]?.pv?.[0];
      if (!uci) return;
      if (sessionRef.current?.getSnapshot().fen !== requestedFen) return;
      if (isBotPlaying && hintCountedFenRef.current !== requestedFen) {
        hintCountedFenRef.current = requestedFen;
        setHintsUsed((n) => n + 1);
      }
      setHintArrow({ orig: uci.slice(0, 2), dest: uci.slice(2, 4) });
      hintTimeoutRef.current = setTimeout(() => {
        setHintArrow(null);
        hintTimeoutRef.current = null;
      }, 3000);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      if (err instanceof Error && err.message.toLowerCase().includes('cancel')) return;
    } finally {
      if (hintAbortRef.current === ctrl) {
        hintAbortRef.current = null;
        setHintLoading(false);
      }
    }
  };

  const handleResign = () => {
    setOptionsOpen(false);
    setResignOpen(true);
  };

  const confirmResign = () => {
    setResignOpen(false);
    clearPremove();
    setViewPly(null);
    if (isBotPlaying) {
      void sessionRef.current?.resign(humanColor);
    } else {
      void sessionRef.current?.resign();
    }
  };

  const handleChangePlayMode = (nextMode: PlayMode) => {
    if (nextMode === playMode) return;
    clearPremove();
    setOptionsOpen(false);
    setPlayMode(nextMode);
    if (nextMode === 'bots' || nextMode === 'friend') {
      setBotStage('select');
      sessionRef.current?.dispose();
      sessionRef.current = null;
      disposeBotEngine();
      setSnap(EMPTY_SNAPSHOT);
      setOrientation(playAs === 'black' ? 'black' : 'white');
    }
  };

  const appliedPlayModeNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!hydrated || !requestedPlayMode) return;
    if (appliedPlayModeNonceRef.current === requestedPlayMode.nonce) return;
    appliedPlayModeNonceRef.current = requestedPlayMode.nonce;
    if (requestedPlayMode.mode !== playMode) {
      handleChangePlayMode(requestedPlayMode.mode);
    } else if (requestedPlayMode.mode === 'bots' && botStage === 'playing') {
      handleChangeBot();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, requestedPlayMode]);

  const handleChangeBot = () => {
    if (isBotPlaying && snap.status === 'active' && snap.moves.length > 0) {
      const lm = snap.moves[snap.moves.length - 1];
      setPausedBotGame({
        botId: selectedBot.id,
        humanColor,
        fen: snap.fen,
        lastMove: lm ? [lm.uci.slice(0, 2), lm.uci.slice(2, 4)] : undefined,
        moves: snap.moves.map((m) => m.uci),
        whiteClock,
        blackClock,
        hintsUsed,
        undosUsed,
        initialFen: activeInitialFen,
        timeControl,
      });
    } else {
      setPausedBotGame(null);
    }
    sessionRef.current?.dispose();
    sessionRef.current = null;
    disposeBotEngine();
    setBotStage('select');
    resetMatchUi();
    setSnap(EMPTY_SNAPSHOT);
    setOrientation(playAs === 'black' ? 'black' : 'white');
  };

  const handleContinuePausedGame = () => {
    if (!pausedBotGame) return;
    const bot = getBotProfile(pausedBotGame.botId);
    setSelectedBotId(bot.id);
    startBotGame({
      bot,
      chosenHumanColor: pausedBotGame.humanColor,
      initialMoves: pausedBotGame.moves,
      initialFen: pausedBotGame.initialFen,
      whiteClockSec: pausedBotGame.whiteClock,
      blackClockSec: pausedBotGame.blackClock,
      hintsCount: pausedBotGame.hintsUsed,
      undosCount: pausedBotGame.undosUsed,
      timeControlOverride: pausedBotGame.timeControl,
    });
  };

  const handleChangePlayAs = (nextColor: 'white' | 'random' | 'black') => {
    setPlayAs(nextColor);
    if (isBotSelect) {
      setOrientation(nextColor === 'black' ? 'black' : 'white');
    }
  };

  const handleMobileAssistModeChange = (nextMode: BotAssistMode) => {
    setAssistMode(nextMode);
    const enabled = nextMode === 'friendly';
    setShowEvalBarOpt(enabled);
    setAllowHints(enabled);
    setAllowUndo(enabled);
  };

  const handleRematch = () => {
    if (playMode === 'bots') {
      startBotGame({ bot: selectedBot, chosenHumanColor: humanColor, reuseBotEngine: true });
    } else {
      startLocalGame();
    }
  };

  const liveStars = computeBotWinStars(hintsUsed, undosUsed);
  const assistParts: string[] = [];
  if (hintsUsed > 0) assistParts.push(`${hintsUsed} ${hintsUsed === 1 ? 'hint' : 'hints'}`);
  if (undosUsed > 0) assistParts.push(`${undosUsed} ${undosUsed === 1 ? 'undo' : 'undos'}`);
  const assistSummary = assistParts.join(' · ');

  const topColor: Color = orientation === 'white' ? 'black' : 'white';
  const bottomColor: Color = orientation;

  const canInstantStart = isBotSelect && playAs === 'white' && !customFen.trim() && !pausedBotGame;
  const isBoardInteractive = (!isBotSelect && snap.status === 'active') || canInstantStart;
  const boardMovableColor: Color | 'both' = canInstantStart
    ? 'white'
    : isBotPlaying
      ? humanColor
      : snap.turn;
  // While the bot is thinking the board stays interactive for premoves, but normal
  // move destinations stay empty until it is the human's turn and the bot is idle.
  const humanTurnReady = !isBotPlaying || (snap.turn === humanColor && !botThinking);
  const boardDests = canInstantStart
    ? dests
    : !isBotSelect && humanTurnReady
      ? dests
      : EMPTY_DESTS;

  const topPlayerInfo = useMemo(() => {
    if (playMode === 'bots') {
      if (isBotSelect) {
        return { name: selectedBot.name, rating: selectedBot.rating, isBot: true };
      }
      return topColor === botColor
        ? { name: selectedBot.name, rating: selectedBot.rating, isBot: true }
        : { name: 'You', isBot: false };
    }
    return { name: topColor === 'white' ? 'White Player' : 'Black Player', isBot: false };
  }, [playMode, isBotSelect, selectedBot, topColor, botColor]);

  const bottomPlayerInfo = useMemo(() => {
    if (playMode === 'bots') {
      if (isBotSelect) return { name: 'You', isBot: false };
      return bottomColor === botColor
        ? { name: selectedBot.name, rating: selectedBot.rating, isBot: true }
        : { name: 'You', isBot: false };
    }
    return { name: bottomColor === 'white' ? 'White Player' : 'Black Player', isBot: false };
  }, [playMode, isBotSelect, selectedBot, bottomColor, botColor]);

  const speechText = useMemo(() => {
    if (playMode === 'bots') {
      if (botError) return `Engine error: ${botError}`;
      if (showThinking && snap.status === 'active') return 'Thinking…';
      return botMessage;
    }
    return getCoachTip(snap, evalScore);
  }, [playMode, botError, showThinking, snap, botMessage, evalScore]);

  const hintArrows = hintArrow
    ? [{ orig: hintArrow.orig, dest: hintArrow.dest, brush: 'best' as const }]
    : [];

  // Desktop panel: opening name + move list with book badges for known theory.
  const opening = useMemo(() => matchOpening(snap.moves.map((m) => m.san)), [snap.moves]);
  const openingLabel =
    opening?.name ?? (snap.moves.length === 0 ? 'Waiting for the first move' : 'Opening not in book');
  const moveRows = useMemo(() => {
    const rows: Array<{
      no: number;
      white?: { san: string; isLast: boolean; isBook: boolean };
      black?: { san: string; isLast: boolean; isBook: boolean };
    }> = [];
    snap.moves.forEach((m, i) => {
      const rowIndex = Math.floor(i / 2);
      if (!rows[rowIndex]) rows[rowIndex] = { no: rowIndex + 1 };
      const cell = {
        san: m.san,
        isLast: i === snap.moves.length - 1,
        isBook: i === snap.moves.length - 1 && opening !== null && i < opening.ply,
      };
      if (i % 2 === 0) rows[rowIndex]!.white = cell;
      else rows[rowIndex]!.black = cell;
    });
    return rows;
  }, [snap.moves, opening]);

  // Material captured so far (live position) for the desktop player bars.
  const liveMaterial = parsedMoves[snap.moves.length - 1];
  const liveMaterialDiff = liveMaterial?.materialDiff ?? 0;
  const topCapturedLive = liveMaterial
    ? topColor === 'white'
      ? liveMaterial.capturedByWhite
      : liveMaterial.capturedByBlack
    : [];
  const bottomCapturedLive = liveMaterial
    ? bottomColor === 'white'
      ? liveMaterial.capturedByWhite
      : liveMaterial.capturedByBlack
    : [];
  const topAdvantageLive =
    topColor === 'white' ? Math.max(0, liveMaterialDiff) : Math.max(0, -liveMaterialDiff);
  const bottomAdvantageLive =
    bottomColor === 'white' ? Math.max(0, liveMaterialDiff) : Math.max(0, -liveMaterialDiff);

  const gameOverSummary = buildGameOverSummary(snap, isBotPlaying, humanColor, selectedBot.name);
  const gameOverKey = gameOverSummary
    ? `${snap.id}:${gameOverSummary.title}:${gameOverSummary.reason}`
    : null;

  // Delay the result card so the player can see how the game actually ended
  // (the checkmated king, the final position) before the modal covers the board.
  useEffect(() => {
    if (!gameOverKey) {
      setResultReady(false);
      setResultAnimPlayed(false);
      return;
    }
    setResultReady(false);
    setResultAnimPlayed(false);
    const isMateEnd = snap.status === 'checkmate';
    const delay = reducedMotion
      ? 0
      : isMateEnd
        ? CHECKMATE_SEQUENCE_TOTAL_MS
        : RESULT_CARD_DELAY_MS;
    const timer = window.setTimeout(() => setResultReady(true), delay);
    return () => window.clearTimeout(timer);
  }, [gameOverKey, snap.status, reducedMotion]);

  const gameOverStats = gameOverSummary
    ? estimateGameStats(
        parsedMoves,
        isBotPlaying,
        humanColor,
        opening?.ply ?? 0,
        prevEvalByPlyRef.current
      )
    : null;

  const kingBadges = useMemo<BoardKingBadge[]>(() => {
    if (
      snap.status !== 'checkmate' &&
      snap.status !== 'resigned' &&
      snap.status !== 'timeout' &&
      snap.status !== 'stalemate' &&
      snap.status !== 'draw'
    ) {
      return [];
    }
    const fen = viewPly !== null ? viewedFen : snap.fen;
    if (viewPly !== null && viewPly < snap.moves.length) return [];
    const wSq = findKingSquare(fen, 'white');
    const bSq = findKingSquare(fen, 'black');
    const badges: BoardKingBadge[] = [];
    if (snap.status === 'stalemate' || snap.status === 'draw') {
      if (wSq) badges.push({ square: wSq, kind: 'draw' });
      if (bSq) badges.push({ square: bSq, kind: 'draw' });
    } else if (snap.winner) {
      const loser: Color = snap.winner === 'white' ? 'black' : 'white';
      const winSq = findKingSquare(fen, snap.winner);
      const loseSq = findKingSquare(fen, loser);
      if (winSq) badges.push({ square: winSq, kind: 'win' });
      if (loseSq) badges.push({ square: loseSq, kind: 'loss' });
    }
    return badges;
  }, [snap.status, snap.winner, snap.fen, snap.moves.length, viewPly, viewedFen]);

  const animCfg = resolvePieceAnimationPreset(prefs);
  const moveAnimMs = animCfg.enabled ? animCfg.preset.durationMs : 0;
  const showGameOverCard =
    gameOverSummary !== null && resultReady && !resultDismissed && viewPly === null;
  const showGameOverReopen =
    gameOverSummary !== null && (resultDismissed || viewPly !== null) && (resultReady || viewPly !== null);
  const resultLabel = gameOverSummary
    ? `${gameOverSummary.title} · ${gameOverSummary.reason}`
    : null;

  const handleSharePgn = async (): Promise<boolean> => {
    const pgn = buildPgn(snap, pgnMeta);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'Project Brilliant game', text: pgn });
        return true;
      } catch (err) {
        // User cancelled the native share sheet — treat as handled, not a failure.
        if (err instanceof DOMException && err.name === 'AbortError') return true;
      }
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pgn);
        return true;
      }
    } catch {
      // fall through to legacy copy
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = pgn;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };

  const canHint =
    (!isBotPlaying || allowHints) &&
    !hintLoading &&
    viewPly === null &&
    snap.status === 'active' &&
    (!isBotPlaying || (!botThinking && snap.turn === humanColor));
  const canUndo = (!isBotPlaying || allowUndo) && snap.moves.length > 0 && !undoing;

  const avatarNode = (isBot: boolean, size: number) =>
    isBot ? <BotAvatar bot={selectedBot} size={size} className="rounded-none" /> : undefined;

  const premoveChip =
    premove && viewPly === null ? (
      <button
        type="button"
        onClick={clearPremove}
        aria-label={`Cancel premove ${premove.orig} to ${premove.dest}`}
        className="absolute left-1/2 top-1.5 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#27c6bb]/45 px-2.5 py-1 text-[11px] font-extrabold text-ink shadow-[0_4px_12px_rgba(0,0,0,0.35)] active:bg-[#2a2825]"
        style={{ backgroundColor: 'rgba(31, 30, 28, 0.94)' }}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#27c6bb]" aria-hidden="true" />
        <span>
          Premove{' '}
          <span className="font-mono text-[11.5px]">
            {premove.orig}→{premove.dest}
          </span>
        </span>
        <CloseIcon size={14} className="opacity-60" />
      </button>
    ) : null;

  const resultAvatar = isBotPlaying ? (
    <BotAvatar bot={selectedBot} size={64} className="rounded-[12px]" />
  ) : (
    <CoachAvatar gender={coachGender} size={64} />
  );

  const timeControlModal = (
    <TimeControlPicker
      open={timePickerOpen}
      selected={timeControl}
      onSelect={handleSelectTimeControl}
      onClose={() => setTimePickerOpen(false)}
    />
  );

  const gameOverOverlay =
    showGameOverCard && gameOverSummary ? (
      <GameOverOverlay
        summary={gameOverSummary}
        stats={gameOverStats}
        showStars={isBotPlaying && snap.winner === humanColor}
        stars={liveStars}
        isBotMatch={isBotPlaying}
        canReview={snap.moves.length > 0}
        onReview={handleSendToReview}
        onRematch={handleRematch}
        onChangeBot={isBotPlaying ? handleChangeBot : undefined}
        onPlayBots={playMode === 'local' ? () => handleChangePlayMode('bots') : undefined}
        onDismiss={() => {
          setResultAnimPlayed(true);
          setResultDismissed(true);
        }}
        onShare={snap.moves.length > 0 ? () => handleSharePgn() : undefined}
        avatar={resultAvatar}
        coachGender={coachGender}
        skipEvalAnimation={resultAnimPlayed}
        onEvalAnimationDone={() => setResultAnimPlayed(true)}
      />
    ) : null;

  const gameOverReopenChip = showGameOverReopen ? (
    <GameOverReopenChip onOpen={handleReopenResult} />
  ) : null;

  const resignDialog = resignOpen ? (
    <ResignConfirmDialog
      isBotMatch={isBotPlaying}
      opponentName={selectedBot.name}
      avatar={resultAvatar}
      onConfirm={confirmResign}
      onCancel={() => setResignOpen(false)}
    />
  ) : null;

  // Native back: close in-game modals/pickers first, then pause an active bot
  // match back to the bot picker. Setup / pass-and-play / friend mode fall
  // through to the app-level history traversal.
  useMobileBack(() => {
    if (pendingPromotion) {
      setPendingPromotion(null);
      setBoardSyncNonce((n) => n + 1);
      return true;
    }
    if (resignOpen) {
      setResignOpen(false);
      return true;
    }
    if (timePickerOpen) {
      setTimePickerOpen(false);
      return true;
    }
    if (optionsOpen) {
      setOptionsOpen(false);
      return true;
    }
    if (showGameOverCard) {
      setResultAnimPlayed(true);
      setResultDismissed(true);
      return true;
    }
    if (isBotPlaying) {
      handleChangeBot();
      return true;
    }
    return false;
  });

  // ──────────────────────────────────────────────────────────────────
  //  MOBILE (<768px)
  // ──────────────────────────────────────────────────────────────────
  if (playMode === 'friend') {
    return (
      <PlayFriendWorkspace
        prefs={prefs}
        initialRoomCode={initialRoomCode}
        onClearInitialRoomCode={onClearInitialRoomCode}
        onSwitchPlayMode={handleChangePlayMode}
        onAnalyzeGame={onAnalyzeGame}
        onGameFinished={onGameFinished}
        onOpenSettings={onOpenSettings}
        onImmersiveChange={setFriendImmersive}
        hideMobileHeader={hideMobileHeader}
      />
    );
  }

  if (isMobile) {
    if (isBotSelect) {
      return (
        <div key="mobile-bot-picker" className="pb-view-enter flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#262421] md:hidden">
          {!hideMobileHeader && (
          <header className="flex min-h-[48px] shrink-0 items-center justify-between border-b border-white/8 bg-[#22211f] px-2.5 pt-[env(safe-area-inset-top)]">
            <button
              type="button"
              onClick={onExit}
              aria-label="Back to Review"
              className="flex h-11 w-11 items-center justify-center rounded-[10px] text-ink active:bg-white/[0.06]"
            >
              <BackIcon size={26} />
            </button>
            <span className="inline-flex items-center gap-1.5">
              <BrilliantLogo size={22} compact />
              <span className="text-[15px] font-extrabold tracking-[-0.015em] text-ink">Play Bots</span>
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="flex h-11 w-11 items-center justify-center rounded-[10px] text-ink-muted active:bg-white/[0.06]"
            >
              <SettingsIcon size={21} />
            </button>
          </header>
          )}
          <BotPickerPanel
            variant="mobile"
            playMode={playMode}
            onChangePlayMode={handleChangePlayMode}
            selectedBot={selectedBot}
            onSelectBot={setSelectedBotId}
            playAs={playAs}
            onChangePlayAs={handleChangePlayAs}
            assistMode={assistMode}
            onChangeAssistMode={handleMobileAssistModeChange}
            onSyncAssistMode={setAssistMode}
            botStats={botStats}
            timeControl={timeControl}
            onSelectTimeControl={handleSelectTimeControl}
            onOpenTimePicker={() => setTimePickerOpen(true)}
            onStartMatch={() => startBotGame()}
            botChatEnabled={botChatEnabled}
            onChangeBotChatEnabled={setBotChatEnabled}
            showEvalBar={showEvalBarOpt}
            onChangeShowEvalBar={setShowEvalBarOpt}
            allowHints={allowHints}
            onChangeAllowHints={setAllowHints}
            allowUndo={allowUndo}
            onChangeAllowUndo={setAllowUndo}
            customFen={customFen}
            onChangeCustomFen={setCustomFen}
            pieceSetId={prefs.pieceSetId}
            hasPausedGame={!!pausedBotGame}
            pausedBotName={pausedBotGame ? getBotProfile(pausedBotGame.botId).name : undefined}
            onContinueGame={handleContinuePausedGame}
            onDiscardPausedGame={() => setPausedBotGame(null)}
          />
          {timeControlModal}
        </div>
      );
    }

    const materialDiff = materialMove?.materialDiff ?? 0;
    const topCaptured = materialMove
      ? topColor === 'white'
        ? materialMove.capturedByWhite
        : materialMove.capturedByBlack
      : [];
    const bottomCaptured = materialMove
      ? bottomColor === 'white'
        ? materialMove.capturedByWhite
        : materialMove.capturedByBlack
      : [];
    const topAdvantage =
      topColor === 'white' ? Math.max(0, materialDiff) : Math.max(0, -materialDiff);
    const bottomAdvantage =
      bottomColor === 'white' ? Math.max(0, materialDiff) : Math.max(0, -materialDiff);

    const topClockSec = timeControl.unlimited
      ? undefined
      : topColor === 'white'
        ? whiteClock
        : blackClock;
    const bottomClockSec = timeControl.unlimited
      ? undefined
      : bottomColor === 'white'
        ? whiteClock
        : blackClock;
    const topClockActive = snap.status === 'active' && snap.turn === topColor;
    const bottomClockActive = snap.status === 'active' && snap.turn === bottomColor;

    return (
      <div key="mobile-active-match" className="pb-view-enter flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-transparent md:hidden">
        <h1 className="sr-only">{isBotPlaying ? `Play vs ${selectedBot.name}` : 'Pass & Play'}</h1>
        {resignDialog}
        {/* Mobile top bar */}
        <header className="flex min-h-[48px] shrink-0 items-center justify-between border-b border-white/8 bg-[#22211f] px-2 pt-[env(safe-area-inset-top)]">
          <button
            type="button"
            onClick={isBotPlaying ? handleChangeBot : onExit}
            aria-label={isBotPlaying ? 'Change bot' : 'Back to Review'}
            title={isBotPlaying ? 'Change bot' : 'Back to Review'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-ink active:bg-white/[0.06]"
          >
            <BackIcon size={26} />
          </button>
          {isBotPlaying ? (
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="hidden shrink-0 min-[390px]:inline-flex">
                <BrilliantLogo size={20} compact />
              </span>
              <span className="truncate text-[14px] font-extrabold text-ink">{selectedBot.name}</span>
              <span className="shrink-0 rounded-[4px] bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-ink-muted">
                {selectedBot.rating}
              </span>
              <span className="hidden shrink-0 min-[390px]:inline-flex">
                <BotStars stars={liveStars} size={12} />
              </span>
              {topClockSec !== undefined && (
                <span
                  aria-label={`${selectedBot.name} clock ${formatClock(topClockSec)}`}
                  className={`ml-0.5 inline-flex shrink-0 items-center gap-1 rounded-[5px] border px-1.5 py-1 font-mono text-[11px] font-bold leading-none tabular-nums ${
                    topClockSec <= 10 && topClockActive
                      ? 'pb-clock-critical border-[#e05252]/65 bg-[#5c1d1c] text-[#ffd6d5]'
                      : topClockSec <= 30 && topClockActive
                        ? 'border-[#d69e2e]/55 bg-[#4a3714] text-[#fce7a6]'
                        : topClockActive
                          ? 'border-[#6f6a62] bg-[#3a3632] text-ink'
                          : 'border-white/10 bg-[#24221f] text-ink-muted'
                  }`}
                >
                  <Clock size={11} aria-hidden="true" />
                  {formatClock(topClockSec)}
                </span>
              )}
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <BrilliantLogo size={22} compact />
              <span className="truncate text-[14.5px] font-extrabold tracking-[-0.015em] text-ink">
                Pass &amp; Play
              </span>
              <button
                type="button"
                onClick={() => setTabletopMirrored((v) => !v)}
                aria-pressed={tabletopMirrored}
                aria-label="Toggle Face-to-Face tabletop mode"
                className={`relative inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11px] font-bold transition-colors before:absolute before:-inset-y-1 before:-inset-x-1 before:content-[''] ${
                  tabletopMirrored
                    ? 'bg-[#3f4d33] text-[#d9f0ba]'
                    : 'bg-white/[0.07] text-ink-muted'
                }`}
              >
                <FlipVertical2 size={12} />
                <span>Tabletop</span>
              </button>
            </div>
          )}
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              aria-label="Flip board"
              title="Flip board"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-ink-muted active:bg-white/[0.06]"
            >
              <FlipBoardIcon size={20} />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-ink-muted active:bg-white/[0.06]"
            >
              <SettingsIcon size={21} />
            </button>
          </div>
        </header>

        {/* Centered play area: coach/bot bubble, board, material, move strip */}
        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden">
          {/* Top strip: mirrored PlayerBar in Face-to-Face Pass & Play, otherwise coach/bot bubble. */}
          {isTabletopActive ? (
            <div className="flex h-[40px] shrink-0 items-center px-3">
              <PlayerBar
                compact
                mirrored
                player={{ name: topPlayerInfo.name, rating: topPlayerInfo.rating }}
                color={topColor}
                pieceSetId={prefs.pieceSetId}
                capturedPieces={topCaptured}
                materialAdvantage={topAdvantage}
                clockSec={timeControl.unlimited ? undefined : topColor === 'white' ? whiteClock : blackClock}
                isActive={snap.status === 'active' && snap.turn === topColor}
                isWinner={snap.winner === topColor}
              />
            </div>
          ) : (
            <div className="flex h-[64px] shrink-0 items-center gap-2.5 px-3 py-1.5">
              {isBotPlaying ? (
                <BotAvatar bot={selectedBot} size={46} className="rounded-[10px]" />
              ) : (
                <CoachAvatar gender={coachGender} size={42} />
              )}
              <CoachSpeechBubble className="min-w-0 flex-1">
                <p key={speechText} className="pb-bubble-in line-clamp-2 text-[13px] font-semibold leading-snug">{speechText}</p>
              </CoachSpeechBubble>
            </div>
          )}

          {/* Stockfish evaluation — slim embedded bar hugging the top edge of the board, mirroring the mobile Analysis screen (hidden in Challenge mode) */}
          {showEvalBar && (
            <div className="w-full shrink-0 px-3 pb-1.5">
              <HorizontalEvalBar
                score={evalScore ?? NEUTRAL_SCORE}
                orientation={orientation}
                isAnalyzing={evalLoading}
                hasEval={evalScore !== null}
                variant="embedded"
              />
            </div>
          )}

          <div className="pb-play-stage w-full">
            <div className="relative mx-auto aspect-square w-full max-w-[min(100%,calc(100dvh-280px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]">
              <ChessBoardStage
                fen={viewedFen}
                orientation={orientation}
                boardThemeId={prefs.boardThemeId}
                useCustomBoardColors={prefs.useCustomBoardColors}
                customLightHex={prefs.customLightHex}
                customDarkHex={prefs.customDarkHex}
                pieceSetId={prefs.pieceSetId}
                lastMove={viewedLastMove}
                arrowHue={prefs.arrowHue}
                arrowOpacity={prefs.arrowOpacity}
                highlightOpacity={prefs.highlightOpacity}
                checkColor={isBotSelect ? false : getCheckColorForFen(viewedFen)}
                interactive={viewPly === null && isBoardInteractive}
                movableColor={isBotPlaying ? humanColor : viewedTurn}
                dests={viewedDests}
                onMove={stableHandleMove}
                kingBadges={kingBadges}
                isCheckmate={snap.status === 'checkmate'}
                animationDurationMs={moveAnimMs}
                animationStyle={animCfg.preset.id}
                animationFeel={animCfg.feel}
                expressiveAnimations={animCfg.enabled && animCfg.preset.expressive}
                premovable={isBotPlaying && viewPly === null && snap.status === 'active'}
                premoveResetKey={premoveResetKey}
                onPremoveChange={setPremove}
                arrows={hintArrows}
                syncKey={boardSyncNonce}
                tabletopMirrored={isTabletopActive}
              />
              {gameOverReopenChip}
              {gameOverOverlay}
              {pendingPromotion && (
                <PromotionPicker
                  color={pendingPromotion.color}
                  pieceSetId={prefs.pieceSetId}
                  square={pendingPromotion.dest}
                  orientation={orientation}
                  onPick={(piece) => {
                    const p = pendingPromotion;
                    setPendingPromotion(null);
                    void submitBoardMove(p.orig, p.dest, piece, p.isPremove);
                  }}
                  onCancel={() => {
                    setPendingPromotion(null);
                    clearPremove();
                    setBoardSyncNonce((n) => n + 1);
                  }}
                />
              )}
            </div>
          </div>

          {/* Fixed-height captured material / result strip prevents vertical board shift */}
          <div className="flex h-[30px] shrink-0 items-center justify-between gap-2 overflow-hidden px-3">
            {resultLabel ? (
              <div className="flex w-full min-w-0 items-center justify-between gap-2 rounded-[7px] border border-white/10 bg-[#262421] px-2.5 py-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[12px] font-extrabold text-ink">{resultLabel}</span>
                  {isBotPlaying && snap.winner === humanColor && <BotStars stars={liveStars} size={12} />}
                </div>
                <button
                  type="button"
                  onClick={handleSendToReview}
                  className="shrink-0 rounded-[5px] bg-[#7fbf45] px-2 py-0.5 text-[11px] font-extrabold text-[#142009]"
                >
                  Review
                </button>
              </div>
            ) : (
              isTabletopActive ? (
                <PlayerBar
                  compact
                  player={{ name: bottomPlayerInfo.name, rating: bottomPlayerInfo.rating }}
                  color={bottomColor}
                  pieceSetId={prefs.pieceSetId}
                  capturedPieces={bottomCaptured}
                  materialAdvantage={bottomAdvantage}
                  clockSec={timeControl.unlimited ? undefined : bottomColor === 'white' ? whiteClock : blackClock}
                  isActive={snap.status === 'active' && snap.turn === bottomColor}
                  isWinner={snap.winner === bottomColor}
                />
              ) : (
                <>
                  <div className="flex min-w-0 shrink items-center justify-start overflow-hidden">
                    <CapturedStrip
                      pieces={topCaptured}
                      capturedColor={topColor === 'white' ? 'b' : 'w'}
                      pieceSetId={prefs.pieceSetId}
                      advantage={topAdvantage}
                    />
                  </div>
                  <div className="flex min-w-0 shrink items-center justify-end gap-1.5 overflow-hidden">
                    <CapturedStrip
                      pieces={bottomCaptured}
                      capturedColor={bottomColor === 'white' ? 'b' : 'w'}
                      pieceSetId={prefs.pieceSetId}
                      advantage={bottomAdvantage}
                    />
                    {bottomClockSec !== undefined && (
                      <span
                        aria-label={`${isBotPlaying ? 'Your' : 'Bottom player'} clock ${formatClock(bottomClockSec)}`}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-[5px] border px-1.5 py-1 font-mono text-[11px] font-bold leading-none tabular-nums ${
                          bottomClockSec <= 10 && bottomClockActive
                            ? 'pb-clock-critical border-[#e05252]/65 bg-[#5c1d1c] text-[#ffd6d5]'
                            : bottomClockSec <= 30 && bottomClockActive
                              ? 'border-[#d69e2e]/55 bg-[#4a3714] text-[#fce7a6]'
                              : bottomClockActive
                                ? 'border-[#6f6a62] bg-[#3a3632] text-ink'
                                : 'border-white/10 bg-[#24221f] text-ink-muted'
                        }`}
                      >
                        <Clock size={11} aria-hidden="true" />
                        {formatClock(bottomClockSec)}
                      </span>
                    )}
                  </div>
                </>
              )
            )}
          </div>

          {/* Move navigation strip */}
          <div className="flex h-12 shrink-0 items-center gap-1 border-y border-white/8 bg-[#1f1e1c] px-1.5">
            <button
              type="button"
              onClick={handlePrevMove}
              disabled={viewedPly <= 0}
              aria-label="Previous move"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] active:bg-white/[0.06] disabled:opacity-30"
            >
              <PrevIcon size={21} />
            </button>
            <div className="pb-strip-fade flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {snap.moves.length === 0 ? (
                <span className="px-1 text-[12px] font-medium text-ink-dim">No moves yet</span>
              ) : (
                snap.moves.map((m, i) => {
                  const isWhiteMove = i % 2 === 0;
                  const active = i + 1 === viewedPly;
                  return (
                    <React.Fragment key={`${m.uci}-${i}`}>
                      {(isWhiteMove || i === 0) && (
                        <span className="shrink-0 pl-1 pr-0.5 font-mono text-[12px] font-semibold text-ink-dim">
                          {isWhiteMove ? `${Math.floor(i / 2) + 1}.` : `${Math.floor(i / 2) + 1}...`}
                        </span>
                      )}
                      <button
                        type="button"
                        ref={(el) => {
                          moveBtnRefs.current[i] = el;
                        }}
                        onClick={() => setViewPly(i + 1 >= snap.moves.length ? null : i + 1)}
                        aria-label={`View move ${Math.floor(i / 2) + 1}${isWhiteMove ? '' : '...'} ${m.san}`}
                        aria-current={active ? 'true' : undefined}
                        className={`pb-press inline-flex min-h-[44px] shrink-0 items-center rounded-[7px] px-2.5 text-[13px] font-bold transition-colors ${
                          active
                            ? 'pb-active-ply bg-[#3f4d33] text-white'
                            : 'text-[#dedad1] active:bg-white/[0.06]'
                        }`}
                      >
                        {m.san}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
            {viewPly !== null && (
              <button
                type="button"
                onClick={() => setViewPly(null)}
                aria-label="Back to live"
                className="pb-chip-pop pb-press relative inline-flex min-h-[36px] shrink-0 items-center rounded-full bg-[#3f4d33] px-3 text-[11px] font-bold leading-none text-white before:absolute before:-inset-y-1 before:-inset-x-1 before:content-[''] active:bg-[#4a5a3c]"
              >
                Live
              </button>
            )}
            <button
              type="button"
              onClick={handleNextMove}
              disabled={viewPly === null}
              aria-label="Next move"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] active:bg-white/[0.06] disabled:opacity-30"
            >
              <NextIcon size={21} />
            </button>
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="grid shrink-0 grid-cols-4 items-center gap-1 border-t border-white/8 bg-[#22211f] px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5">
          <button
            type="button"
            onClick={() => setOptionsOpen(true)}
            className={MOBILE_ACTION_CLASS}
          >
            <MoreHorizontal size={21} />
            <span>Options</span>
          </button>
          <button
            type="button"
            disabled={snap.status !== 'active'}
            onClick={handleResign}
            className={MOBILE_ACTION_CLASS}
          >
            <ResignIcon size={24} />
            <span>Resign</span>
          </button>
          <button
            type="button"
            disabled={!canHint}
            onClick={() => void handleHint()}
            className={`${MOBILE_ACTION_CLASS} ${hintLoading ? 'text-[#a9d874]' : ''}`}
          >
            {hintLoading ? <Loader2 size={21} className="animate-spin" /> : <HintIcon size={24} />}
            <span>Hint</span>
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => void handleUndo()}
            className={MOBILE_ACTION_CLASS}
          >
            <UndoIcon size={24} />
            <span>Undo</span>
          </button>
        </div>

        {/* Options bottom sheet */}
        <MobileBottomSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} title="Options">
          <div className="space-y-2 px-4 pt-3 pb-2">
            <button
              type="button"
              onClick={() => {
                setOptionsOpen(false);
                setTimePickerOpen(true);
              }}
              className={MOBILE_SHEET_ROW_CLASS}
            >
              <TimeControlIcon category={timeControl.category} unlimited={timeControl.unlimited} size={20} />
              <span>Time Control ({timeControl.label})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOrientation((o) => (o === 'white' ? 'black' : 'white'));
                setOptionsOpen(false);
              }}
              className={MOBILE_SHEET_ROW_CLASS}
            >
              <FlipBoardIcon size={20} />
              <span>Flip board</span>
            </button>
            <button
              type="button"
              onClick={handleRematch}
              className={MOBILE_SHEET_ROW_CLASS}
            >
              <RematchIcon size={21} />
              <span>{isBotPlaying ? 'Rematch' : 'New game'}</span>
            </button>
            {isBotPlaying ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    handleChangeBot();
                  }}
                  className={MOBILE_SHEET_ROW_CLASS}
                >
                  <BotGlyphIcon size={21} />
                  <span>Change Bot</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    handleChangePlayMode('friend');
                  }}
                  className={MOBILE_SHEET_ROW_CLASS}
                >
                  <PlayFriendIcon size={20} />
                  <span>Play a Friend</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    handleChangePlayMode('local');
                  }}
                  className={MOBILE_SHEET_ROW_CLASS}
                >
                  <PassPlayIcon size={20} />
                  <span>Pass &amp; Play</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    handleChangePlayMode('bots');
                  }}
                  className={MOBILE_SHEET_ROW_CLASS}
                >
                  <BotGlyphIcon size={21} />
                  <span>Play vs. Bots</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    handleChangePlayMode('friend');
                  }}
                  className={MOBILE_SHEET_ROW_CLASS}
                >
                  <PlayFriendIcon size={20} />
                  <span>Play a Friend</span>
                </button>
              </>
            )}
            {gameOverSummary === null && (
              <button
                type="button"
                disabled={snap.moves.length === 0}
                onClick={() => {
                  setOptionsOpen(false);
                  handleSendToReview();
                }}
                className={MOBILE_SHEET_ROW_CLASS}
              >
                <GameReviewIcon size={21} />
                <span>Analyze in Game Review</span>
              </button>
            )}
          </div>
        </MobileBottomSheet>
        {timeControlModal}
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────
  //  DESKTOP / TABLET (≥768px)
  // ──────────────────────────────────────────────────────────────────
  return (
    <DesktopBoardShell
      className="hidden md:flex"
      modals={
        <>
          {resignDialog}
          {timeControlModal}
        </>
      }
      topBar={
        <PlayerBar
          player={{ name: topPlayerInfo.name, rating: topPlayerInfo.rating }}
          color={topColor}
          pieceSetId={prefs.pieceSetId}
          capturedPieces={isBotSelect ? [] : topCapturedLive}
          materialAdvantage={isBotSelect ? 0 : topAdvantageLive}
          clockSec={isBotSelect || timeControl.unlimited ? undefined : topColor === 'white' ? whiteClock : blackClock}
          isActive={!isBotSelect && snap.status === 'active' && snap.turn === topColor}
          isWinner={!isBotSelect && snap.winner === topColor}
          avatar={avatarNode(topPlayerInfo.isBot, 40)}
          mirrored={isTabletopActive}
        />
      }
      evalBar={
        showEvalBar ? (
          <EvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            orientation={orientation}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
          />
        ) : undefined
      }
      mobileTabletEvalBar={
        showEvalBar ? (
          <HorizontalEvalBar
            score={evalScore ?? NEUTRAL_SCORE}
            isAnalyzing={evalLoading}
            hasEval={evalScore !== null}
          />
        ) : undefined
      }
      board={
        <>
          <ChessBoardStage
            fen={previewFen}
            orientation={orientation}
            boardThemeId={prefs.boardThemeId}
            useCustomBoardColors={prefs.useCustomBoardColors}
            customLightHex={prefs.customLightHex}
            customDarkHex={prefs.customDarkHex}
            pieceSetId={prefs.pieceSetId}
            lastMove={isBotSelect ? previewLastMove : lastMovePair}
            arrowHue={prefs.arrowHue}
            arrowOpacity={prefs.arrowOpacity}
            highlightOpacity={prefs.highlightOpacity}
            checkColor={isBotSelect ? false : getCheckColorForFen(previewFen)}
            interactive={isBoardInteractive}
            movableColor={boardMovableColor}
            dests={boardDests}
            onMove={stableHandleMove}
            kingBadges={isBotSelect ? [] : kingBadges}
            isCheckmate={snap.status === 'checkmate'}
            animationDurationMs={moveAnimMs}
            animationStyle={animCfg.preset.id}
            animationFeel={animCfg.feel}
            expressiveAnimations={animCfg.enabled && animCfg.preset.expressive}
            premovable={isBotPlaying && snap.status === 'active'}
            premoveResetKey={premoveResetKey}
            onPremoveChange={setPremove}
            arrows={isBotSelect ? [] : hintArrows}
            syncKey={boardSyncNonce}
            tabletopMirrored={isTabletopActive}
          />
          {premoveChip}
          {gameOverReopenChip}
          {gameOverOverlay}
          {pendingPromotion && (
            <PromotionPicker
              color={pendingPromotion.color}
              pieceSetId={prefs.pieceSetId}
              square={pendingPromotion.dest}
              orientation={orientation}
              onPick={(piece) => {
                const p = pendingPromotion;
                setPendingPromotion(null);
                void submitBoardMove(p.orig, p.dest, piece, p.isPremove);
              }}
              onCancel={() => {
                setPendingPromotion(null);
                clearPremove();
                setBoardSyncNonce((n) => n + 1);
              }}
            />
          )}
        </>
      }
      bottomBar={
        <PlayerBar
          player={{ name: bottomPlayerInfo.name, rating: bottomPlayerInfo.rating }}
          color={bottomColor}
          pieceSetId={prefs.pieceSetId}
          capturedPieces={isBotSelect ? [] : bottomCapturedLive}
          materialAdvantage={isBotSelect ? 0 : bottomAdvantageLive}
          clockSec={isBotSelect || timeControl.unlimited ? undefined : bottomColor === 'white' ? whiteClock : blackClock}
          isActive={!isBotSelect && snap.status === 'active' && snap.turn === bottomColor}
          isWinner={!isBotSelect && snap.winner === bottomColor}
          avatar={avatarNode(bottomPlayerInfo.isBot, 40)}
        />
      }
      sidebar={
        <>
        <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-white/8 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <PlayIcon size={28} className="shrink-0 text-ink-muted" />
            <h1 className="truncate text-[15px] font-extrabold tracking-[-0.01em] text-ink">
              {isBotSelect
                ? 'Play Bots'
                : isBotPlaying
                  ? `${selectedBot.name} (${selectedBot.rating})`
                  : 'Pass & Play'}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isBotSelect ? (
              <button
                type="button"
                onClick={() => handleChangePlayMode('local')}
                title="Switch to Pass & Play"
                className="inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-white/[0.06] px-2.5 py-1 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-white/[0.1] hover:text-ink"
              >
                <PassPlayIcon size={16} />
                <span>Pass &amp; Play</span>
              </button>
            ) : isBotPlaying ? (
              <button
                type="button"
                onClick={handleChangeBot}
                className="shrink-0 rounded-[7px] bg-white/[0.06] px-2.5 py-1 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-white/[0.1] hover:text-ink"
              >
                Change Bot
              </button>
            ) : playMode === 'local' ? (
              <>
                <button
                  type="button"
                  onClick={() => setTabletopMirrored((v) => !v)}
                  aria-pressed={tabletopMirrored}
                  aria-label="Face-to-Face tabletop mode"
                  title={tabletopMirrored ? 'Face-to-Face: ON (click to disable)' : 'Face-to-Face: OFF (click to mirror opponent)'}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-[7px] px-2.5 py-1 text-[11.5px] font-bold transition-colors ${
                    tabletopMirrored
                      ? 'bg-[#3f4d33] text-[#d9f0ba] hover:bg-[#495a3b]'
                      : 'bg-white/[0.06] text-ink-muted hover:bg-white/[0.1] hover:text-ink'
                  }`}
                >
                  <FlipVertical2 size={14} />
                  <span>Tabletop</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleChangePlayMode('bots')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-white/[0.06] px-2.5 py-1 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-white/[0.1] hover:text-ink"
                >
                  <BotGlyphIcon size={16} />
                  <span>Play Bots</span>
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              aria-label="Flip board"
              title="Flip board"
              className={PLAY_UTILITY_CLASS}
            >
              <FlipBoardIcon size={18} />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              title="Settings"
              className={PLAY_UTILITY_CLASS}
            >
              <SettingsIcon size={19} />
            </button>
          </div>
        </header>

        {isBotSelect ? (
          <BotPickerPanel
            playMode={playMode}
            onChangePlayMode={handleChangePlayMode}
            selectedBot={selectedBot}
            onSelectBot={setSelectedBotId}
            playAs={playAs}
            onChangePlayAs={handleChangePlayAs}
            assistMode={assistMode}
            onChangeAssistMode={setAssistMode}
            botStats={botStats}
            timeControl={timeControl}
            onSelectTimeControl={handleSelectTimeControl}
            onOpenTimePicker={() => setTimePickerOpen(true)}
            onStartMatch={() => startBotGame()}
            botChatEnabled={botChatEnabled}
            onChangeBotChatEnabled={setBotChatEnabled}
            showEvalBar={showEvalBarOpt}
            onChangeShowEvalBar={setShowEvalBarOpt}
            allowHints={allowHints}
            onChangeAllowHints={setAllowHints}
            allowUndo={allowUndo}
            onChangeAllowUndo={setAllowUndo}
            customFen={customFen}
            onChangeCustomFen={setCustomFen}
            pieceSetId={prefs.pieceSetId}
            hasPausedGame={!!pausedBotGame}
            pausedBotName={pausedBotGame ? getBotProfile(pausedBotGame.botId).name : undefined}
            onContinueGame={handleContinuePausedGame}
            onDiscardPausedGame={() => setPausedBotGame(null)}
          />
        ) : (
          <>
            {/* Coach / Bot banter bubble */}
            {(!isBotPlaying || botChatEnabled) && (
            <div className="flex min-h-[104px] shrink-0 items-start gap-3 px-4 py-3.5">
              {isBotPlaying ? (
                <BotAvatar bot={selectedBot} size={44} className="rounded-[10px]" />
              ) : (
                <CoachAvatar gender={coachGender} size={48} />
              )}
              <CoachSpeechBubble className="min-w-0 flex-1">
                {playMode === 'bots' && showThinking && snap.status === 'active' && !botError ? (
                  <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold leading-snug">
                    <span>Thinking</span>
                    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                      <span className="pb-typing-dot h-1.5 w-1.5 rounded-full bg-[#23211e]" style={{ animationDelay: '0ms' }} />
                      <span className="pb-typing-dot h-1.5 w-1.5 rounded-full bg-[#23211e]" style={{ animationDelay: '160ms' }} />
                      <span className="pb-typing-dot h-1.5 w-1.5 rounded-full bg-[#23211e]" style={{ animationDelay: '320ms' }} />
                    </span>
                  </p>
                ) : (
                  <p key={speechText} className="pb-bubble-swap text-[13px] font-semibold leading-snug">
                    {speechText}
                  </p>
                )}
              </CoachSpeechBubble>
            </div>
            )}

            {/* Mode & time-control strip during active Bot or Pass & Play match */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/8 px-4 py-1.5 text-[11px] font-bold text-ink-dim">
              <span className="truncate">
                {isBotPlaying
                  ? `${assistMode === 'challenge' ? 'Challenge Mode' : 'Friendly Mode'}${assistSummary ? ` · ${assistSummary}` : ''}`
                  : isTabletopActive
                    ? 'Face-to-Face Tabletop · Mirrored'
                    : 'Standard Pass & Play'}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimePickerOpen(true)}
                  title={`Time control: ${timeControl.label}`}
                  className="inline-flex items-center gap-1 rounded-[5px] bg-white/[0.06] px-2 py-0.5 text-[11px] font-bold text-ink hover:bg-white/[0.1]"
                >
                  <TimeControlIcon category={timeControl.category} unlimited={timeControl.unlimited} size={14} />
                  <span>{timeControl.label}</span>
                </button>
                {isBotPlaying && (
                  <>
                    <BotStars stars={liveStars} size={13} />
                    <span className="capitalize">{humanColor}</span>
                  </>
                )}
              </div>
            </div>

            {/* Opening name + move list */}
            <div className="flex min-h-0 flex-1 flex-col border-t border-white/8">
              <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2.5">
                <p className="truncate text-[12px] font-semibold text-ink-muted">{openingLabel}</p>
                {opening && (
                  <span className="shrink-0 rounded-[4px] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink-muted">
                    {opening.eco}
                  </span>
                )}
              </div>
              <div
                ref={moveListRef}
                className="max-h-[300px] min-h-0 flex-1 overflow-y-auto pb-2 lg:max-h-none"
              >
                {moveRows.length === 0 ? (
                  <p className="px-4 py-10 text-center text-[12.5px] text-ink-muted">
                    {isBotPlaying && humanColor === 'black'
                      ? `${selectedBot.name} is making the first move…`
                      : 'Make a move on the board to begin.'}
                  </p>
                ) : (
                  moveRows.map((row) => (
                    <div
                      key={row.no}
                      className="grid grid-cols-[30px_minmax(0,1fr)_minmax(0,1fr)] items-center px-4 py-0.5 text-[13px] font-bold text-[#e9e6df]"
                    >
                      <span className="font-mono text-[11.5px] font-semibold tabular-nums text-ink-dim">
                        {row.no}.
                      </span>
                      {[row.white, row.black].map((cell, idx) =>
                        cell ? (
                          <span
                            key={idx}
                            className={`flex min-w-0 items-center gap-1.5 rounded-[5px] px-1.5 py-1 ${
                              cell.isLast ? 'bg-white/[0.07]' : ''
                            }`}
                          >
                            {cell.isBook && <ClassificationBadge classification="book" size="sm" />}
                            <span className="truncate">{cell.san}</span>
                          </span>
                        ) : (
                          <span key={idx} />
                        )
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Footer actions */}
            <div className="shrink-0 border-t border-white/8 px-4 pb-3 pt-3">
              {resultLabel && (
                <div className="mb-2.5 flex flex-col items-center gap-1 rounded-[8px] bg-white/[0.05] px-3 py-2 text-center text-[12.5px] font-bold text-ink">
                  <span>{resultLabel}</span>
                  {isBotPlaying && snap.winner === humanColor && <BotStars stars={liveStars} size={14} />}
                </div>
              )}
              <button
                type="button"
                disabled={snap.moves.length === 0}
                onClick={handleSendToReview}
                className="pb-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-[15px] font-extrabold disabled:opacity-45"
              >
                <GameReviewIcon size={18} />
                <span>Analyze in Game Review</span>
              </button>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  aria-label="Resign"
                  title="Resign"
                  disabled={snap.status !== 'active'}
                  onClick={handleResign}
                  className={PLAY_ACTION_CLASS}
                >
                  <ResignIcon size={21} />
                </button>
                <button
                  type="button"
                  aria-label="Undo move"
                  title={isChallengeMode ? 'Disabled in Challenge mode' : 'Undo move'}
                  disabled={!canUndo}
                  onClick={() => void handleUndo()}
                  className={PLAY_ACTION_CLASS}
                >
                  <UndoIcon size={21} />
                </button>
                <button
                  type="button"
                  aria-label="Hint"
                  title={isChallengeMode ? 'Disabled in Challenge mode' : 'Hint'}
                  disabled={!canHint}
                  onClick={() => void handleHint()}
                  className={`${PLAY_ACTION_CLASS} ${hintLoading ? 'text-[#a9d874]' : ''}`}
                >
                  {hintLoading ? <Loader2 size={18} className="animate-spin" /> : <HintIcon size={21} />}
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Flip board"
                    title="Flip board"
                    onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                    className={PLAY_UTILITY_CLASS}
                  >
                    <FlipBoardIcon size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={isBotPlaying ? 'Rematch' : 'New game'}
                    title={isBotPlaying ? 'Rematch' : 'New game'}
                    onClick={handleRematch}
                    className={PLAY_UTILITY_CLASS}
                  >
                    <RematchIcon size={18} />
                  </button>
                  <button
                    type="button"
                    aria-label={isBotPlaying ? 'Pass & Play' : 'Play Bots'}
                    title={isBotPlaying ? 'Switch to Pass & Play' : 'Switch to Play Bots'}
                    onClick={() => handleChangePlayMode(isBotPlaying ? 'local' : 'bots')}
                    className={PLAY_UTILITY_CLASS}
                  >
                    {isBotPlaying ? <PassPlayIcon size={18} /> : <BotGlyphIcon size={18} />}
                  </button>
                  <button
                    type="button"
                    aria-label="Open settings"
                    title="Open settings"
                    onClick={onOpenSettings}
                    className={PLAY_UTILITY_CLASS}
                  >
                    <SettingsIcon size={16} />
                  </button>
                </div>
                {isBotPlaying && (
                  <button
                    type="button"
                    onClick={handleChangeBot}
                    className="rounded-[6px] px-2 py-1 text-[11.5px] font-bold text-ink-muted transition-colors hover:bg-white/[0.06] hover:text-ink"
                  >
                    Bots
                  </button>
                )}
              </div>
            </div>
          </>
        )}
        </>
      }
    />
  );
}
