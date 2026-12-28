'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyMoveToFen,
  getCheckColorForFen,
  getLegalDests,
  getPieceAssetUrl,
  getStartingFen,
  matchOpening,
  parsePgnGame,
  type Color,
  type ImportedGame,
  type PieceSetId,
  type PromotionPiece,
} from '@project-brilliant/chess-core';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Handshake,
  Link2,
  Loader2,
  LogOut,
  Share2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { audioEngine } from '@/lib/audio-engine';
import { useMobileBack } from '@/lib/mobile-back';
import {
  FriendRoomClient,
  buildRoomShareUrl,
  clearRoomCodeFromUrl,
  normalizeRoomCode,
  type FriendWireMessage,
} from '@/lib/friend-room';
import {
  loadPlayerUsername,
  savePlayerUsername,
  type PlayMode,
  type UserPreferences,
} from '@/lib/storage';
import { resolveCoachGender } from '@/lib/tts-engine';
import {
  ChessBoardStage,
} from './ChessBoardStage';
import { resolvePieceAnimationPreset } from '@/lib/piece-animations';
import { DesktopBoardShell } from './DesktopBoardShell';
import {
  GameOverOverlay,
  GameOverReopenChip,
  ResignConfirmDialog,
  type GameOverSummary,
} from './GameOverOverlay';
import {
  FlipBoardIcon,
  GameReviewIcon,
  PlayFriendIcon,
  RematchIcon,
  ResignIcon,
  SettingsIcon,
} from './NavIcons';
import { PlayerBar } from './PlayerBar';
import { PromotionPicker } from './PromotionPicker';
import { TIME_CONTROL_PRESETS, type TimeControlPreset } from './TimeControlIcons';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';

type RoomPhase = 'idle' | 'hosting' | 'joining' | 'playing' | 'finished';
type LobbyTab = 'create' | 'join';

interface FriendPly {
  san: string;
  uci: string;
  from: string;
  to: string;
  fenAfter: string;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: boolean;
  isPromotion: boolean;
}

const FRIEND_TIME_CONTROLS: readonly TimeControlPreset[] = [
  TIME_CONTROL_PRESETS.find((t) => t.id === 'bullet-1-0')!,
  TIME_CONTROL_PRESETS.find((t) => t.id === 'blitz-3-2')!,
  TIME_CONTROL_PRESETS.find((t) => t.id === 'blitz-5-0')!,
  TIME_CONTROL_PRESETS.find((t) => t.id === 'rapid-10-0')!,
  TIME_CONTROL_PRESETS.find((t) => t.id === 'rapid-15-10')!,
  TIME_CONTROL_PRESETS.find((t) => t.id === 'classical-unlimited')!,
].filter(Boolean);

function pickColorTileIcon(variant: 'white' | 'random' | 'black', pieceSetId: PieceSetId) {
  if (variant === 'random') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-[13px] font-black leading-none ring-1 ring-white/15"
        style={{ background: 'linear-gradient(135deg, #f3f0e9 50%, #1c1b19 50%)' }}
      >
        <span
          className="text-[#1a1816]"
          style={{ textShadow: '0 1px 0 rgba(255,255,255,0.9), 0 -1px 0 rgba(255,255,255,0.65)' }}
        >
          ?
        </span>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex h-6 w-6 items-center justify-center rounded-[6px] p-0.5 ${
        variant === 'white' ? 'bg-[#f4f1ea]' : 'bg-[#181715] ring-1 ring-white/15'
      }`}
    >
      <img
        src={getPieceAssetUrl(pieceSetId, variant === 'white' ? 'wK' : 'bK')}
        alt=""
        draggable={false}
        className="h-full w-full object-contain"
      />
    </span>
  );
}

function buildPgnFromPlies(
  plies: FriendPly[],
  whiteName: string,
  blackName: string,
  result: string,
  timeControlLabel: string
): string {
  const parts: string[] = [];
  for (let i = 0; i < plies.length; i++) {
    if (i % 2 === 0) parts.push(`${Math.floor(i / 2) + 1}. ${plies[i]!.san}`);
    else parts.push(plies[i]!.san);
  }
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  return [
    '[Event "Play with a Friend"]',
    '[Site "Project Brilliant"]',
    `[Date "${dateStr}"]`,
    `[White "${whiteName.replace(/"/g, '')}"]`,
    `[Black "${blackName.replace(/"/g, '')}"]`,
    `[TimeControl "${timeControlLabel}"]`,
    `[Result "${result}"]`,
    '',
    `${parts.join(' ')} ${result}`.trim(),
  ].join('\n');
}

export interface PlayFriendWorkspaceProps {
  prefs: UserPreferences;
  initialRoomCode?: string | null;
  onClearInitialRoomCode?: () => void;
  onSwitchPlayMode: (mode: PlayMode) => void;
  onAnalyzeGame: (game: ImportedGame) => void;
  onGameFinished?: (game: ImportedGame) => void;
  onOpenSettings: () => void;
}

export function PlayFriendWorkspace({
  prefs,
  initialRoomCode,
  onClearInitialRoomCode,
  onSwitchPlayMode,
  onAnalyzeGame,
  onGameFinished,
  onOpenSettings,
}: PlayFriendWorkspaceProps) {
  const startFen = useMemo(() => getStartingFen(), []);
  const prefersReducedMotion = usePrefersReducedMotion();
  const coachGender = resolveCoachGender(prefs);

  const [username, setUsername] = useState('');
  const [lobbyTab, setLobbyTab] = useState<LobbyTab>(() => (initialRoomCode ? 'join' : 'create'));
  const [hostColorChoice, setHostColorChoice] = useState<'white' | 'random' | 'black'>('random');
  const [selectedTimeControl, setSelectedTimeControl] = useState<TimeControlPreset>(
    () => FRIEND_TIME_CONTROLS.find((t) => t.id === 'rapid-10-0') ?? FRIEND_TIME_CONTROLS[0]!
  );
  const [joinCodeInput, setJoinCodeInput] = useState(() => (initialRoomCode ? normalizeRoomCode(initialRoomCode) : ''));

  const [phase, setPhase] = useState<RoomPhase>('idle');
  const [roomCode, setRoomCode] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [connected, setConnected] = useState(false);

  // Match state
  const [myColor, setMyColor] = useState<Color>('white');
  const [orientation, setOrientation] = useState<Color>('white');
  const [whiteName, setWhiteName] = useState('White');
  const [blackName, setBlackName] = useState('Black');
  const [activeTc, setActiveTc] = useState<TimeControlPreset>(selectedTimeControl);
  const [plies, setPlies] = useState<FriendPly[]>([]);
  const [currentFen, setCurrentFen] = useState(startFen);
  const [whiteMs, setWhiteMs] = useState<number>(600_000);
  const [blackMs, setBlackMs] = useState<number>(600_000);
  const [lastMove, setLastMove] = useState<[string, string] | undefined>(undefined);
  const [pendingPromo, setPendingPromo] = useState<{ orig: string; dest: string; color: Color } | null>(null);
  const [boardSyncNonce, setBoardSyncNonce] = useState(0);

  // Interactive match actions
  const [drawOfferedBy, setDrawOfferedBy] = useState<'me' | 'opponent' | null>(null);
  const [rematchRequestedBy, setRematchRequestedBy] = useState<'me' | 'opponent' | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [gameOver, setGameOver] = useState<{ summary: GameOverSummary; result: string; pgn: string } | null>(null);
  const [overlayDismissed, setOverlayDismissed] = useState(false);

  const clientRef = useRef<FriendRoomClient | null>(null);
  const phaseRef = useRef<RoomPhase>('idle');
  const myColorRef = useRef<Color>('white');
  const whiteNameRef = useRef('White');
  const blackNameRef = useRef('Black');
  const usernameRef = useRef('');
  const pliesRef = useRef<FriendPly[]>([]);
  const fenRef = useRef(startFen);
  const whiteMsRef = useRef(600_000);
  const blackMsRef = useRef(600_000);
  const tcRef = useRef<TimeControlPreset>(selectedTimeControl);
  const hostChoiceRef = useRef<'white' | 'random' | 'black'>(hostColorChoice);
  const savedFinishedRef = useRef(false);

  phaseRef.current = phase;
  myColorRef.current = myColor;
  whiteNameRef.current = whiteName;
  blackNameRef.current = blackName;
  usernameRef.current = username;
  pliesRef.current = plies;
  fenRef.current = currentFen;
  whiteMsRef.current = whiteMs;
  blackMsRef.current = blackMs;
  tcRef.current = activeTc;
  hostChoiceRef.current = hostColorChoice;

  useEffect(() => {
    const saved = loadPlayerUsername();
    setUsername(saved);
  }, []);

  useEffect(() => {
    if (initialRoomCode) {
      const clean = normalizeRoomCode(initialRoomCode);
      setJoinCodeInput(clean);
      setLobbyTab('join');
    }
  }, [initialRoomCode]);

  useEffect(() => {
    return () => {
      clientRef.current?.destroy();
      clientRef.current = null;
    };
  }, []);

  const displayName = username.trim() || 'Guest';

  const finalizeGame = useCallback(
    (summary: GameOverSummary, result: string, finalPlies?: FriendPly[]) => {
      if (savedFinishedRef.current) return;
      savedFinishedRef.current = true;
      const usedPlies = finalPlies ?? pliesRef.current;
      const pgn = buildPgnFromPlies(
        usedPlies,
        whiteNameRef.current,
        blackNameRef.current,
        result,
        tcRef.current.label
      );
      setGameOver({ summary, result, pgn });
      setOverlayDismissed(false);
      setDrawOfferedBy(null);
      setPhase('finished');

      if (usedPlies.length > 0 && onGameFinished) {
        try {
          const parsed = parsePgnGame(pgn, { source: 'local' });
          parsed.headers['ViewerColor'] = myColorRef.current;
          onGameFinished(parsed);
        } catch {
          // ignore malformed PGN save
        }
      }
    },
    [onGameFinished]
  );

  const beginMatch = useCallback(
    (params: {
      myAssignedColor: Color;
      wName: string;
      bName: string;
      tc: TimeControlPreset;
      fen?: string;
    }) => {
      const initFen = params.fen || getStartingFen();
      const startMs = params.tc.initialSec * 1000;
      savedFinishedRef.current = false;
      setMyColor(params.myAssignedColor);
      setOrientation(params.myAssignedColor);
      setWhiteName(params.wName);
      setBlackName(params.bName);
      setActiveTc(params.tc);
      setPlies([]);
      setCurrentFen(initFen);
      setWhiteMs(startMs);
      setBlackMs(startMs);
      setLastMove(undefined);
      setPendingPromo(null);
      setDrawOfferedBy(null);
      setRematchRequestedBy(null);
      setGameOver(null);
      setOverlayDismissed(false);
      setErrorMsg(null);
      setPhase('playing');
      setStatusMessage(`Matched! You play ${params.myAssignedColor}.`);
    },
    []
  );

  const handleIncomingMessage = useCallback(
    (msg: FriendWireMessage) => {
      const client = clientRef.current;
      switch (msg.type) {
        case 'hello': {
          if (client?.role === 'host' && (phaseRef.current === 'hosting' || phaseRef.current === 'waiting' as RoomPhase)) {
            const guestName = msg.username.trim() || 'Guest';
            const myName = usernameRef.current.trim() || 'Host';
            const resolvedHostColor: Color =
              hostChoiceRef.current === 'random'
                ? Math.random() < 0.5
                  ? 'white'
                  : 'black'
                : hostChoiceRef.current;
            const wName = resolvedHostColor === 'white' ? myName : guestName;
            const bName = resolvedHostColor === 'black' ? myName : guestName;
            const tc = tcRef.current;
            client.send({
              type: 'start',
              hostColor: resolvedHostColor,
              timeControlId: tc.id,
              whiteName: wName,
              blackName: bName,
              fen: getStartingFen(),
            });
            beginMatch({ myAssignedColor: resolvedHostColor, wName, bName, tc });
          }
          break;
        }
        case 'start': {
          const guestColor: Color = msg.hostColor === 'white' ? 'black' : 'white';
          const tc = TIME_CONTROL_PRESETS.find((t) => t.id === msg.timeControlId) ?? selectedTimeControl;
          beginMatch({
            myAssignedColor: guestColor,
            wName: msg.whiteName,
            bName: msg.blackName,
            tc,
            fen: msg.fen,
          });
          clearRoomCodeFromUrl();
          onClearInitialRoomCode?.();
          break;
        }
        case 'move': {
          const current = fenRef.current;
          const res = applyMoveToFen(current, msg.from, msg.to, msg.promotion);
          if (!res) return;
          const nextPly: FriendPly = {
            san: res.san,
            uci: res.uci,
            from: msg.from,
            to: msg.to,
            fenAfter: res.fen,
            isCapture: res.isCapture,
            isCheck: res.isCheck,
            isCheckmate: res.isCheckmate,
            isCastle: res.san.startsWith('O-O'),
            isPromotion: Boolean(msg.promotion) || res.san.includes('='),
          };
          const nextPlies = [...pliesRef.current, nextPly];
          setPlies(nextPlies);
          setCurrentFen(res.fen);
          setLastMove([msg.from, msg.to]);
          setWhiteMs(msg.whiteMs);
          setBlackMs(msg.blackMs);
          setDrawOfferedBy(null);
          audioEngine.playMove({
            isCapture: nextPly.isCapture,
            isCheck: nextPly.isCheck,
            isCheckmate: nextPly.isCheckmate,
            isCastle: nextPly.isCastle,
            isPromotion: nextPly.isPromotion,
          });

          if (res.isCheckmate) {
            const winner: Color = nextPlies.length % 2 === 1 ? 'white' : 'black';
            const iWon = winner === myColorRef.current;
            finalizeGame(
              {
                title: iWon ? 'You Won!' : 'Checkmate',
                reason: iWon ? 'Checkmate!' : 'Your opponent delivered checkmate.',
                tip: 'Review the game with Stockfish to spot the key turning points.',
                tone: iWon ? 'win' : 'loss',
              },
              winner === 'white' ? '1-0' : '0-1',
              nextPlies
            );
          } else if (getLegalDests(res.fen).size === 0) {
            finalizeGame(
              {
                title: 'Draw',
                reason: 'Stalemate.',
                tip: 'A hard-fought draw! Rematch anytime to break the tie.',
                tone: 'draw',
              },
              '1/2-1/2',
              nextPlies
            );
          }
          break;
        }
        case 'draw-offer':
          setDrawOfferedBy('opponent');
          break;
        case 'draw-accept':
          finalizeGame(
            {
              title: 'Draw',
              reason: 'Draw agreed by both players.',
              tip: 'Good sportsmanship — analyze the game or jump into a rematch.',
              tone: 'draw',
            },
            '1/2-1/2'
          );
          break;
        case 'draw-decline':
          setDrawOfferedBy(null);
          setStatusMessage('Draw offer declined.');
          break;
        case 'resign': {
          const oppName = myColorRef.current === 'white' ? blackNameRef.current : whiteNameRef.current;
          finalizeGame(
            {
              title: 'You Won!',
              reason: `${oppName} resigned.`,
              tip: 'Want to go again? Tap Rematch to swap colors.',
              tone: 'win',
            },
            myColorRef.current === 'white' ? '1-0' : '0-1'
          );
          break;
        }
        case 'timeout': {
          const iWon = msg.loser !== myColorRef.current;
          finalizeGame(
            {
              title: iWon ? 'You Won!' : 'Out of Time',
              reason: iWon ? 'Your opponent ran out of time.' : 'Your clock reached 0:00.',
              tip: 'Clock management is half the battle in timed chess!',
              tone: iWon ? 'win' : 'loss',
            },
            msg.loser === 'white' ? '0-1' : '1-0'
          );
          break;
        }
        case 'rematch-request':
          setRematchRequestedBy('opponent');
          break;
        case 'rematch-accept': {
          const myNextColor: Color =
            clientRef.current?.role === 'host'
              ? msg.hostColor
              : msg.hostColor === 'white'
                ? 'black'
                : 'white';
          beginMatch({
            myAssignedColor: myNextColor,
            wName: msg.whiteName,
            bName: msg.blackName,
            tc: tcRef.current,
          });
          break;
        }
      }
    },
    [beginMatch, finalizeGame, onClearInitialRoomCode, selectedTimeControl]
  );

  const handleHostRoom = async () => {
    setErrorMsg(null);
    const cleanName = savePlayerUsername(username) || 'Host';
    setUsername(savePlayerUsername(username));
    tcRef.current = selectedTimeControl;
    setActiveTc(selectedTimeControl);
    setPhase('hosting');
    setStatusMessage('Creating room…');

    clientRef.current?.destroy();
    const client = new FriendRoomClient('host', {
      onStatus: (status, detail) => {
        if (status === 'waiting' && detail) {
          setRoomCode(detail);
          setStatusMessage('Waiting for your friend to join…');
        } else if (status === 'connected') {
          setConnected(true);
          setStatusMessage('Friend connected! Starting game…');
        } else if (status === 'disconnected') {
          setConnected(false);
          setStatusMessage(detail ?? 'Friend disconnected.');
          if (phaseRef.current === 'playing') {
            setErrorMsg('Your friend disconnected from the game.');
          }
        } else if (status === 'error') {
          setConnected(false);
          setErrorMsg(detail ?? 'Connection error.');
          if (phaseRef.current === 'hosting') setPhase('idle');
        }
      },
      onMessage: handleIncomingMessage,
    });
    clientRef.current = client;

    try {
      await client.hostRoom();
    } catch {
      // handled via onStatus
    }
  };

  const handleJoinRoom = async () => {
    setErrorMsg(null);
    const cleanCode = normalizeRoomCode(joinCodeInput);
    if (cleanCode.length < 4) {
      setErrorMsg('Enter a valid room code or invite link.');
      return;
    }
    const cleanName = savePlayerUsername(username) || 'Guest';
    setUsername(savePlayerUsername(username));
    setPhase('joining');
    setRoomCode(cleanCode);
    setStatusMessage(`Connecting to ${cleanCode}…`);

    clientRef.current?.destroy();
    const client = new FriendRoomClient('guest', {
      onStatus: (status, detail) => {
        if (status === 'connected') {
          setConnected(true);
          setStatusMessage('Connected! Waiting for host to start…');
          client.send({ type: 'hello', username: cleanName });
        } else if (status === 'disconnected') {
          setConnected(false);
          setStatusMessage(detail ?? 'Host disconnected.');
          if (phaseRef.current === 'playing') {
            setErrorMsg('Your friend disconnected from the game.');
          }
        } else if (status === 'error') {
          setConnected(false);
          setErrorMsg(detail ?? 'Could not join room.');
          setPhase('idle');
        }
      },
      onMessage: handleIncomingMessage,
    });
    clientRef.current = client;

    try {
      await client.joinRoom(cleanCode);
    } catch {
      // handled via onStatus
    }
  };

  const handleLeaveRoom = () => {
    clientRef.current?.destroy();
    clientRef.current = null;
    setConnected(false);
    setPhase('idle');
    setRoomCode('');
    setStatusMessage('');
    setErrorMsg(null);
    setGameOver(null);
    setOverlayDismissed(false);
    setDrawOfferedBy(null);
    setRematchRequestedBy(null);
    setPlies([]);
    setCurrentFen(startFen);
    setLastMove(undefined);
    clearRoomCodeFromUrl();
    onClearInitialRoomCode?.();
  };

  // Native back: cancel promotion / confirm dialogs / result card first, then
  // leave an active room back to the lobby. In the lobby it falls through.
  useMobileBack(() => {
    if (pendingPromo) {
      setPendingPromo(null);
      setBoardSyncNonce((n) => n + 1);
      return true;
    }
    if (confirmResign) {
      setConfirmResign(false);
      return true;
    }
    if (gameOver && !overlayDismissed) {
      setOverlayDismissed(true);
      return true;
    }
    if (phase !== 'idle') {
      handleLeaveRoom();
      return true;
    }
    return false;
  });

  // Live local clock countdown during active timed games
  const activeTurn: Color = currentFen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
  useEffect(() => {
    if (phase !== 'playing' || !activeTc.initialSec || plies.length === 0) return;
    let lastTick = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = now - lastTick;
      lastTick = now;
      if (activeTurn === 'white') {
        setWhiteMs((prev) => {
          const next = Math.max(0, prev - dt);
          if (next === 0 && myColorRef.current === 'white') {
            clientRef.current?.send({ type: 'timeout', loser: 'white' });
            finalizeGame(
              {
                title: 'Out of Time',
                reason: 'Your clock reached 0:00.',
                tip: 'Try a slower increment like 3+2 or 10+5 next game.',
                tone: 'loss',
              },
              '0-1'
            );
          }
          return next;
        });
      } else {
        setBlackMs((prev) => {
          const next = Math.max(0, prev - dt);
          if (next === 0 && myColorRef.current === 'black') {
            clientRef.current?.send({ type: 'timeout', loser: 'black' });
            finalizeGame(
              {
                title: 'Out of Time',
                reason: 'Your clock reached 0:00.',
                tip: 'Try a slower increment like 3+2 or 10+5 next game.',
                tone: 'loss',
              },
              '1-0'
            );
          }
          return next;
        });
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [phase, activeTc.initialSec, activeTurn, plies.length, finalizeGame]);

  const executeMove = useCallback(
    (orig: string, dest: string, promotion?: PromotionPiece) => {
      if (phaseRef.current !== 'playing') {
        setBoardSyncNonce((n) => n + 1);
        return;
      }
      const turn: Color = fenRef.current.split(/\s+/)[1] === 'b' ? 'black' : 'white';
      if (turn !== myColorRef.current) {
        setBoardSyncNonce((n) => n + 1);
        return;
      }
      if (!promotion) {
        const promoProbe = applyMoveToFen(fenRef.current, orig, dest, 'q');
        if (promoProbe && !applyMoveToFen(fenRef.current, orig, dest)) {
          setPendingPromo({ orig, dest, color: turn });
          return;
        }
      }
      const res = applyMoveToFen(fenRef.current, orig, dest, promotion);
      if (!res) {
        setBoardSyncNonce((n) => n + 1);
        return;
      }

      const incMs = tcRef.current.incrementSec * 1000;
      const nextWhiteMs = turn === 'white' && tcRef.current.initialSec ? whiteMsRef.current + incMs : whiteMsRef.current;
      const nextBlackMs = turn === 'black' && tcRef.current.initialSec ? blackMsRef.current + incMs : blackMsRef.current;
      if (turn === 'white') setWhiteMs(nextWhiteMs);
      else setBlackMs(nextBlackMs);

      const nextPly: FriendPly = {
        san: res.san,
        uci: res.uci,
        from: orig,
        to: dest,
        fenAfter: res.fen,
        isCapture: res.isCapture,
        isCheck: res.isCheck,
        isCheckmate: res.isCheckmate,
        isCastle: res.san.startsWith('O-O'),
        isPromotion: Boolean(promotion) || res.san.includes('='),
      };
      const nextPlies = [...pliesRef.current, nextPly];
      setPlies(nextPlies);
      setCurrentFen(res.fen);
      setLastMove([orig, dest]);
      setDrawOfferedBy(null);

      audioEngine.playMove({
        isCapture: nextPly.isCapture,
        isCheck: nextPly.isCheck,
        isCheckmate: nextPly.isCheckmate,
        isCastle: nextPly.isCastle,
        isPromotion: nextPly.isPromotion,
      });

      clientRef.current?.send({
        type: 'move',
        from: orig,
        to: dest,
        promotion,
        uci: res.uci,
        san: res.san,
        whiteMs: nextWhiteMs,
        blackMs: nextBlackMs,
        ply: nextPlies.length,
      });

      if (res.isCheckmate) {
        finalizeGame(
          {
            title: 'You Won!',
            reason: 'Checkmate!',
            tip: 'Clean finish! Open Game Review to see your best moves.',
            tone: 'win',
          },
          turn === 'white' ? '1-0' : '0-1',
          nextPlies
        );
      } else if (getLegalDests(res.fen).size === 0) {
        finalizeGame(
          {
            title: 'Draw',
            reason: 'Stalemate.',
            tip: 'A close game! Rematch to swap colors.',
            tone: 'draw',
          },
          '1/2-1/2',
          nextPlies
        );
      }
    },
    [finalizeGame]
  );

  const [canNativeShare, setCanNativeShare] = useState(false);
  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  const handleCopy = async (kind: 'code' | 'link') => {
    const text = kind === 'code' ? roomCode : buildRoomShareUrl(roomCode);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType((cur) => (cur === kind ? null : cur)), 2000);
    } catch {
      setErrorMsg('Clipboard unavailable — select and copy manually.');
    }
  };

  const handleShare = async () => {
    if (!roomCode) return;
    const url = buildRoomShareUrl(roomCode);
    if (!canNativeShare) {
      await handleCopy('link');
      return;
    }
    try {
      await navigator.share({
        title: 'Play Chess — Project Brilliant',
        text: `Join my chess game! Room code: ${roomCode}`,
        url,
      });
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError') return;
      await handleCopy('link');
    }
  };

  const handleResignConfirm = () => {
    setConfirmResign(false);
    clientRef.current?.send({ type: 'resign' });
    finalizeGame(
      {
        title: 'Game Over',
        reason: 'You resigned.',
        tip: 'Shake it off — review key moments or send a rematch!',
        tone: 'loss',
      },
      myColor === 'white' ? '0-1' : '1-0'
    );
  };

  const handleRematch = () => {
    if (rematchRequestedBy === 'opponent') {
      const nextHostColor: Color = myColor === 'white' ? 'black' : 'white';
      const wName = nextHostColor === 'white' ? (clientRef.current?.role === 'host' ? displayName : (myColor === 'white' ? whiteName : blackName)) : (clientRef.current?.role === 'host' ? (myColor === 'white' ? blackName : whiteName) : displayName);
      const bName = nextHostColor === 'white' ? (wName === whiteName ? blackName : whiteName) : (wName === whiteName ? blackName : whiteName);
      const swappedW = blackName;
      const swappedB = whiteName;
      const myNext: Color = myColor === 'white' ? 'black' : 'white';
      const hostColorToSend: Color = clientRef.current?.role === 'host' ? myNext : myColor;
      clientRef.current?.send({
        type: 'rematch-accept',
        hostColor: hostColorToSend,
        whiteName: swappedW,
        blackName: swappedB,
      });
      void wName;
      void bName;
      beginMatch({ myAssignedColor: myNext, wName: swappedW, bName: swappedB, tc: activeTc });
      return;
    }
    setRematchRequestedBy('me');
    clientRef.current?.send({ type: 'rematch-request' });
    setStatusMessage('Rematch offer sent…');
  };

  const handleReviewFinished = () => {
    if (!gameOver?.pgn) return;
    const parsed = parsePgnGame(gameOver.pgn, { source: 'local' });
    parsed.headers['ViewerColor'] = myColor;
    onAnalyzeGame(parsed);
  };

  const openingMatch = useMemo(() => matchOpening(plies.map((p) => p.san)), [plies]);
  const checkColor = useMemo(() => getCheckColorForFen(currentFen) ?? false, [currentFen]);
  const dests = useMemo(() => getLegalDests(currentFen), [currentFen]);

  const topColor: Color = orientation === 'white' ? 'black' : 'white';
  const bottomColor: Color = orientation;
  const topPlayerName = topColor === 'white' ? whiteName : blackName;
  const bottomPlayerName = bottomColor === 'white' ? whiteName : blackName;
  const topClockSec = activeTc.initialSec ? (topColor === 'white' ? whiteMs : blackMs) / 1000 : undefined;
  const bottomClockSec = activeTc.initialSec ? (bottomColor === 'white' ? whiteMs : blackMs) / 1000 : undefined;

  const isInMatch = phase === 'playing' || phase === 'finished';
  const shareUrl = roomCode ? buildRoomShareUrl(roomCode) : '';

  const movePairs = useMemo(() => {
    const out: Array<{ moveNum: number; white?: string; black?: string }> = [];
    for (let i = 0; i < plies.length; i += 2) {
      out.push({
        moveNum: Math.floor(i / 2) + 1,
        white: plies[i]?.san,
        black: plies[i + 1]?.san,
      });
    }
    return out;
  }, [plies]);

  const boardNode = (
    <div className="relative mx-auto aspect-square w-full max-w-[min(100vw,calc(100dvh-220px))] md:max-w-none">
      <ChessBoardStage
        fen={currentFen}
        orientation={orientation}
        boardThemeId={prefs.boardThemeId}
        useCustomBoardColors={prefs.useCustomBoardColors}
        customLightHex={prefs.customLightHex}
        customDarkHex={prefs.customDarkHex}
        pieceSetId={prefs.pieceSetId}
        lastMove={lastMove}
        checkColor={checkColor}
        interactive={phase === 'playing' && activeTurn === myColor}
        movableColor={phase === 'playing' ? myColor : undefined}
        dests={dests}
        animationDurationMs={(() => {
          if (prefersReducedMotion) return 0;
          const cfg = resolvePieceAnimationPreset(prefs);
          return cfg.enabled ? cfg.preset.durationMs : 0;
        })()}
        animationStyle={resolvePieceAnimationPreset(prefs).preset.id}
        animationFeel={resolvePieceAnimationPreset(prefs).feel}
        expressiveAnimations={(() => {
          const cfg = resolvePieceAnimationPreset(prefs);
          return !prefersReducedMotion && cfg.enabled && cfg.preset.expressive;
        })()}
        syncKey={boardSyncNonce}
        onMove={(orig, dest) => executeMove(orig, dest)}
      />
      {pendingPromo && (
        <PromotionPicker
          color={pendingPromo.color}
          pieceSetId={prefs.pieceSetId}
          square={pendingPromo.dest}
          orientation={orientation}
          onPick={(role) => {
            const p = pendingPromo;
            setPendingPromo(null);
            executeMove(p.orig, p.dest, role);
          }}
          onCancel={() => setPendingPromo(null)}
        />
      )}
      {gameOver && !overlayDismissed && (
        <GameOverOverlay
          summary={gameOver.summary}
          stats={null}
          isBotMatch={false}
          canReview={plies.length > 0}
          friendRequestedRematch={rematchRequestedBy === 'opponent'}
          onReview={handleReviewFinished}
          onRematch={handleRematch}
          onPlayBots={() => {
            handleLeaveRoom();
            onSwitchPlayMode('bots');
          }}
          onDismiss={() => setOverlayDismissed(true)}
          coachGender={coachGender}
        />
      )}
      {gameOver && overlayDismissed && (
        <GameOverReopenChip onOpen={() => setOverlayDismissed(false)} />
      )}
    </div>
  );

  const sidebarContent = isInMatch ? (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header (desktop only; mobile uses compact status/leave row inside move strip below) */}
      <div className="hidden shrink-0 items-center justify-between gap-2 border-b border-white/8 px-4 py-3 md:flex">
        <div className="flex min-w-0 items-center gap-2.5">
          <PlayFriendIcon size={24} />
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-extrabold tracking-[-0.015em] text-ink">
              Play a Friend
            </h2>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-dim">
              {connected ? (
                <>
                  <Wifi size={11} className="text-[#81b64c]" aria-hidden="true" />
                  <span className="font-mono font-bold text-[#a9d874]">{roomCode}</span>
                  <span>· {activeTc.label}</span>
                </>
              ) : (
                <>
                  <WifiOff size={11} className="text-[#e05a54]" aria-hidden="true" />
                  <span>Disconnected</span>
                </>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLeaveRoom}
          title="Leave room"
          aria-label="Leave room"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-white/[0.08] hover:text-ink"
        >
          <LogOut size={15} />
        </button>
      </div>

      {/* Banners (draw / rematch / error) */}
      <div className="shrink-0 space-y-2 px-4 pt-3 empty:hidden" role="status" aria-live="polite">
        {errorMsg && (
          <div className="flex items-start gap-2 rounded-[9px] border border-[#e05a54]/30 bg-[#321e1d] px-3 py-2 text-[12px] font-medium text-[#f4b3b0]">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {drawOfferedBy === 'opponent' && phase === 'playing' && (
          <div className="flex items-center justify-between gap-2 rounded-[9px] border border-[#e5a349]/30 bg-[#2d2417] px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#f7d294]">
              <Handshake size={14} />
              Draw offered
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  clientRef.current?.send({ type: 'draw-accept' });
                  finalizeGame(
                    {
                      title: 'Draw',
                      reason: 'Draw agreed by both players.',
                      tip: 'Rematch anytime to play again with swapped colors.',
                      tone: 'draw',
                    },
                    '1/2-1/2'
                  );
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-[#4f7f24] px-3 text-[12px] font-extrabold text-white hover:bg-[#5c912d] md:min-h-0 md:rounded-[6px] md:px-2.5 md:py-1 md:text-[11.5px]"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawOfferedBy(null);
                  clientRef.current?.send({ type: 'draw-decline' });
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-white/[0.08] px-3 text-[12px] font-bold text-ink-muted hover:bg-white/[0.14] hover:text-ink md:min-h-0 md:rounded-[6px] md:px-2.5 md:py-1 md:text-[11.5px]"
              >
                Decline
              </button>
            </div>
          </div>
        )}
        {rematchRequestedBy === 'opponent' && phase === 'finished' && (
          <div className="flex items-center justify-between gap-2 rounded-[9px] border border-[#81b64c]/35 bg-[#26321f] px-3 py-2">
            <span className="text-[12px] font-bold text-[#d4ecbb]">Friend wants a rematch</span>
            <button
              type="button"
              onClick={handleRematch}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-[#4f7f24] px-3.5 text-[12px] font-extrabold text-white hover:bg-[#5c912d] md:min-h-0 md:rounded-[6px] md:px-3 md:py-1 md:text-[11.5px]"
            >
              Accept
            </button>
          </div>
        )}
      </div>

      {/* Turn / opening summary + Move list */}
      <div className="pb-scroll min-h-0 flex-1 overflow-y-auto px-4 py-2 md:py-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim">
              {openingMatch ? `${openingMatch.eco} · ${openingMatch.name}` : 'Moves'}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-bold text-ink-dim md:hidden">
              {connected ? (
                <>
                  <Wifi size={10} className="text-[#81b64c]" aria-hidden="true" />
                  <span className="text-[#a9d874]">{roomCode}</span>
                </>
              ) : (
                <>
                  <WifiOff size={10} className="text-[#e05a54]" aria-hidden="true" />
                  <span className="sr-only">Disconnected</span>
                </>
              )}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-[11.5px] font-bold text-ink-muted">
              {phase === 'finished'
                ? gameOver?.result ?? 'Done'
                : activeTurn === myColor
                  ? 'Your turn'
                  : 'Waiting…'}
            </span>
            <button
              type="button"
              onClick={handleLeaveRoom}
              title="Leave room"
              aria-label="Leave room"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-white/[0.08] hover:text-ink md:hidden"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>

        {movePairs.length === 0 ? (
          <div className="rounded-[10px] border border-white/[0.06] bg-[#1b1a18] px-3 py-5 text-center text-[12px] text-ink-dim">
            {myColor === 'white'
              ? 'Make the opening move on the board.'
              : `${whiteName} plays first — waiting for move 1.`}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.05] overflow-hidden rounded-[10px] border border-white/[0.06] bg-[#1b1a18]">
            {movePairs.map((pair) => (
              <div
                key={pair.moveNum}
                className="grid grid-cols-[36px_1fr_1fr] items-center px-3 py-1.5 font-mono text-[12px]"
              >
                <span className="text-[11px] font-bold tabular-nums text-ink-dim">
                  {pair.moveNum}.
                </span>
                <span className="font-bold text-ink">{pair.white ?? ''}</span>
                <span className="font-bold text-ink-muted">{pair.black ?? ''}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Match footer actions */}
      <div className="shrink-0 space-y-2 border-t border-white/8 bg-[#22211f] px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pb-5">
        {phase === 'playing' ? (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-bold md:h-10 md:min-h-0"
            >
              <FlipBoardIcon size={15} />
              <span>Flip</span>
            </button>
            <button
              type="button"
              disabled={drawOfferedBy === 'me' || !connected}
              onClick={() => {
                setDrawOfferedBy('me');
                clientRef.current?.send({ type: 'draw-offer' });
              }}
              className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-bold disabled:opacity-45 md:h-10 md:min-h-0"
            >
              <Handshake size={14} />
              <span>{drawOfferedBy === 'me' ? 'Offered' : 'Draw'}</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmResign(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[9px] bg-[#362221] text-[12px] font-bold text-[#f2a8a4] transition-colors hover:bg-[#472a29] md:h-10 md:min-h-0"
            >
              <ResignIcon size={14} />
              <span>Resign</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleRematch}
              disabled={rematchRequestedBy === 'me'}
              className="pb-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] text-[14px] font-black disabled:opacity-60"
            >
              <RematchIcon size={16} />
              <span>
                {rematchRequestedBy === 'me'
                  ? 'Waiting for Friend…'
                  : rematchRequestedBy === 'opponent'
                    ? 'Accept Rematch'
                    : 'Rematch'}
              </span>
            </button>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold md:h-10 md:min-h-0"
              >
                <FlipBoardIcon size={15} />
                <span>Flip</span>
              </button>
              <button
                type="button"
                onClick={handleReviewFinished}
                disabled={plies.length === 0}
                className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold disabled:opacity-40 md:h-10 md:min-h-0"
              >
                <GameReviewIcon size={15} />
                <span>Review</span>
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[9px] text-[12px] font-bold md:h-10 md:min-h-0"
              >
                <Users size={14} />
                <span>New Room</span>
              </button>
            </div>
            {overlayDismissed && (
              <button
                type="button"
                onClick={() => {
                  handleLeaveRoom();
                  onSwitchPlayMode('bots');
                }}
                className="pb-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-bold md:h-10 md:min-h-0"
              >
                <ArrowLeft size={14} />
                <span>Back to Bots</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  ) : (
    /* ── Lobby / Waiting Sidebar ── */
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/8 px-3 py-2.5 md:px-4 md:py-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              handleLeaveRoom();
              onSwitchPlayMode('bots');
            }}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-[8px] px-2 text-[12px] font-bold text-ink-muted transition-colors hover:bg-white/[0.07] hover:text-ink md:h-8 md:min-h-0"
          >
            <ArrowLeft size={14} />
            <span>Bots</span>
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <PlayFriendIcon size={22} />
            <h1 className="truncate text-[16px] font-extrabold tracking-[-0.02em] text-ink">
              Play a Friend
            </h1>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-white/[0.07] hover:text-ink md:h-8 md:w-8"
        >
          <SettingsIcon size={18} />
        </button>
      </div>

      {/* Body */}
      <div className="pb-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {phase === 'hosting' && !roomCode ? (
          <div className="space-y-4">
            <div
              role="status"
              aria-live="polite"
              className="rounded-[12px] border border-white/[0.08] bg-[#1f1e1c] p-5 text-center"
            >
              <Loader2 size={24} className="mx-auto animate-spin text-[#81b64c]" aria-hidden="true" />
              <div className="mt-2.5 text-[14px] font-extrabold text-ink">Creating room…</div>
              <p className="mt-1 text-[12px] text-ink-muted">
                Generating your private invite code
              </p>
            </div>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="pb-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-bold"
            >
              <X size={15} />
              <span>Cancel</span>
            </button>
          </div>
        ) : phase === 'hosting' && roomCode ? (
          <div className="space-y-4">
            <div className="rounded-[12px] border border-white/[0.08] bg-[#1f1e1c] p-4 text-center">
              <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-ink-dim">
                Room Code
              </div>
              <div className="mt-1.5 select-all font-mono text-[32px] font-black tracking-[0.22em] text-ink tabular-nums">
                {roomCode}
              </div>

              <div className={`mt-3 grid gap-2 ${canNativeShare ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => void handleCopy('code')}
                  className="pb-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-bold md:h-10 md:min-h-0"
                >
                  {copiedType === 'code' ? (
                    <>
                      <Check size={14} className="text-[#a9d874]" />
                      <span className="text-[#a9d874]">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} />
                      <span>Code</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy('link')}
                  className={`${canNativeShare ? 'pb-btn-secondary' : 'pb-btn-primary'} inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-extrabold md:h-10 md:min-h-0`}
                >
                  {copiedType === 'link' ? (
                    <>
                      <Check size={14} />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Link2 size={14} />
                      <span>Link</span>
                    </>
                  )}
                </button>
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className="pb-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-extrabold md:h-10 md:min-h-0"
                  >
                    <Share2 size={14} />
                    <span>Share</span>
                  </button>
                )}
              </div>
            </div>

            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-2 rounded-[10px] border border-white/[0.06] bg-[#1b1a18] px-3 py-3 text-[12.5px] font-semibold text-ink-muted"
            >
              <Loader2 size={15} className="animate-spin text-[#a9d874]" />
              <span>{statusMessage || 'Waiting for your friend to join…'}</span>
            </div>

            <div className="flex items-center justify-between rounded-[10px] border border-white/[0.06] bg-[#1b1a18] px-3 py-2.5 text-[12px]">
              <span className="text-ink-dim">Playing as</span>
              <span className="font-bold text-ink">
                {displayName} · <span className="capitalize">{hostColorChoice}</span> · {selectedTimeControl.label}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLeaveRoom}
              className="pb-btn-secondary inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[9px] text-[12.5px] font-bold md:h-10 md:min-h-0"
            >
              <X size={14} />
              <span>Cancel Room</span>
            </button>
          </div>
        ) : (
          <>
            {/* Username input */}
            <div>
              <label
                htmlFor="pb-friend-username"
                className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim"
              >
                Your Username
              </label>
              <input
                id="pb-friend-username"
                type="text"
                value={username}
                maxLength={20}
                onChange={(e) => {
                  setUsername(e.target.value);
                  savePlayerUsername(e.target.value);
                }}
                placeholder="Guest"
                autoComplete="nickname"
                className="h-11 w-full rounded-[9px] border border-white/[0.09] bg-[#1b1a18] px-3 text-[16px] font-bold text-ink placeholder:font-medium placeholder:text-ink-dim transition-colors focus:border-white/25 focus:outline-none sm:h-10 sm:text-[13.5px]"
              />
            </div>

            {/* Sliding Create / Join tab rail */}
            <div
              role="tablist"
              aria-label="Friend game action"
              className="relative grid grid-cols-2 gap-1 rounded-[10px] bg-[#1b1a18] p-1"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-1 rounded-[7px] bg-[#3b3833] shadow-[0_1px_2px_rgba(0,0,0,0.32),inset_0_0_0_1px_rgba(255,255,255,0.08)] transition-transform duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
                style={{
                  width: 'calc((100% - 12px) / 2)',
                  transform: `translateX(calc(${lobbyTab === 'join' ? 100 : 0}% + ${lobbyTab === 'join' ? 4 : 0}px))`,
                }}
              />
              {(['create', 'join'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={lobbyTab === t}
                  onClick={() => {
                    setLobbyTab(t);
                    setErrorMsg(null);
                  }}
                  className={`relative z-10 min-h-[44px] rounded-[7px] text-[12.5px] font-extrabold transition-[color,scale] duration-200 active:scale-[0.98] md:h-9 md:min-h-0 ${
                    lobbyTab === t ? 'text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {t === 'create' ? 'Create Room' : 'Join Room'}
                </button>
              ))}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[9px] border border-[#e05a54]/30 bg-[#321e1d] px-3 py-2 text-[12px] font-medium text-[#f4b3b0]"
              >
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {lobbyTab === 'create' ? (
              <div className="space-y-4">
                {/* Play as color tiles */}
                <div>
                  <span className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim">
                    Play As
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['white', 'random', 'black'] as const).map((choice) => {
                      const active = hostColorChoice === choice;
                      return (
                        <button
                          key={choice}
                          type="button"
                          onClick={() => setHostColorChoice(choice)}
                          aria-pressed={active}
                          className={`flex h-12 items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-extrabold capitalize transition-[background-color,box-shadow,color,scale] duration-200 active:scale-[0.97] ${
                            active
                              ? 'bg-[#3b3833] text-ink shadow-[inset_0_0_0_1.5px_rgba(129,182,76,0.85)]'
                              : 'bg-[#1b1a18] text-ink-muted hover:bg-[#2a2825] hover:text-ink'
                          }`}
                        >
                          {pickColorTileIcon(choice, prefs.pieceSetId)}
                          <span>{choice}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time control grid */}
                <div>
                  <span className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim">
                    Time Control
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {FRIEND_TIME_CONTROLS.map((tc) => {
                      const active = selectedTimeControl.id === tc.id;
                      return (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => setSelectedTimeControl(tc)}
                          aria-pressed={active}
                          className={`min-h-[44px] rounded-[8px] font-mono text-[11.5px] font-bold transition-[background-color,color,box-shadow,scale] duration-200 active:scale-[0.97] md:h-9 md:min-h-0 ${
                            active
                              ? 'bg-[#2b3722] text-[#d9f1bd] shadow-[inset_0_0_0_1px_rgba(129,182,76,0.55)]'
                              : 'bg-[#1b1a18] text-ink-muted hover:bg-[#2a2825] hover:text-ink'
                          }`}
                        >
                          {tc.unlimited ? 'No Timer' : tc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="pb-friend-join-code"
                  className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.06em] text-ink-dim"
                >
                  Room Code or Invite Link
                </label>
                <input
                  id="pb-friend-join-code"
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => {
                    setJoinCodeInput(e.target.value);
                    setErrorMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleJoinRoom();
                  }}
                  placeholder="BR7K2P or paste link"
                  autoCapitalize="characters"
                  className="h-11 w-full rounded-[9px] border border-white/[0.09] bg-[#1b1a18] px-3 font-mono text-[16px] font-bold tracking-[0.08em] text-ink placeholder:font-sans placeholder:text-[13px] placeholder:font-medium placeholder:tracking-normal placeholder:text-ink-dim transition-colors focus:border-white/25 focus:outline-none sm:text-[14px]"
                />
                <p className="mt-1.5 text-[11.5px] text-ink-dim">
                  Paste the 6-character code or full invite link from your friend.
                </p>
              </div>
            )}

            <p className="text-center text-[11px] text-ink-dim">
              Direct peer-to-peer connection · no account needed
            </p>
          </>
        )}
      </div>

      {/* Footer CTA */}
      {phase !== 'hosting' && (
        <div className="shrink-0 border-t border-white/8 bg-[#22211f] px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pb-6">
          {lobbyTab === 'create' ? (
            <button
              type="button"
              onClick={() => void handleHostRoom()}
              disabled={phase === 'joining'}
              className="pb-btn-primary inline-flex h-[48px] w-full items-center justify-center gap-2 rounded-[10px] text-[15px] font-black disabled:opacity-60"
            >
              <span>Create Room</span>
            </button>
          ) : phase === 'joining' ? (
            <div className="flex items-center gap-2">
              <div className="flex h-[48px] flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#2e3824] text-[14px] font-extrabold text-[#d4ecbb]">
                <Loader2 size={17} className="animate-spin" />
                <span>Connecting…</span>
              </div>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="pb-btn-secondary inline-flex h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] px-4 text-[13.5px] font-bold"
              >
                <X size={15} />
                <span>Cancel</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleJoinRoom()}
              disabled={normalizeRoomCode(joinCodeInput).length < 4}
              className="pb-btn-primary inline-flex h-[48px] w-full items-center justify-center gap-2 rounded-[10px] text-[15px] font-black disabled:opacity-50"
            >
              <span>Join Game</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      <DesktopBoardShell
        className="hidden md:flex"
        topBar={
          <PlayerBar
            player={{ name: isInMatch ? topPlayerName : 'Friend' }}
            color={topColor}
            pieceSetId={prefs.pieceSetId}
            clockSec={isInMatch ? topClockSec : undefined}
            isActive={phase === 'playing' && activeTurn === topColor}
          />
        }
        board={boardNode}
        bottomBar={
          <PlayerBar
            player={{ name: isInMatch ? bottomPlayerName : displayName }}
            color={bottomColor}
            pieceSetId={prefs.pieceSetId}
            clockSec={isInMatch ? bottomClockSec : undefined}
            isActive={phase === 'playing' && activeTurn === bottomColor}
          />
        }
        sidebar={sidebarContent}
      />

      {/* Mobile (<768px) layout */}
      <div className="flex min-h-0 flex-1 flex-col bg-stage pt-[env(safe-area-inset-top)] md:hidden">
        {isInMatch ? (
          <>
            <div className="shrink-0 px-2 pt-1.5">
              <PlayerBar
                compact
                player={{ name: topPlayerName }}
                color={topColor}
                pieceSetId={prefs.pieceSetId}
                clockSec={topClockSec}
                isActive={phase === 'playing' && activeTurn === topColor}
              />
            </div>
            <div className="shrink-0 px-1 py-1">{boardNode}</div>
            <div className="shrink-0 px-2 pb-1">
              <PlayerBar
                compact
                player={{ name: bottomPlayerName }}
                color={bottomColor}
                pieceSetId={prefs.pieceSetId}
                clockSec={bottomClockSec}
                isActive={phase === 'playing' && activeTurn === bottomColor}
              />
            </div>
            <div className="flex min-h-0 flex-1 flex-col border-t border-white/8 bg-[#22211f]">
              {sidebarContent}
            </div>
          </>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col bg-[#22211f]">{sidebarContent}</div>
        )}
      </div>

      {confirmResign && (
        <ResignConfirmDialog
          isBotMatch={false}
          onConfirm={handleResignConfirm}
          onCancel={() => setConfirmResign(false)}
        />
      )}
    </>
  );
}
