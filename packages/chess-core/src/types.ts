export type Color = 'white' | 'black';

export type PieceRole = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export type VariantName =
  | 'standard'
  | 'chess960'
  | 'crazyhouse'
  | 'threecheck'
  | 'kingofthehill'
  | 'atomic'
  | 'antichess';

export type GameSource = 'chesscom-url' | 'chesscom-pubapi' | 'lichess' | 'pgn' | 'fen' | 'sample' | 'local' | 'bot';

export interface PlayerInfo {
  name: string;
  rating?: number;
  countryCode?: string;
  avatarUrl?: string;
  result?: string;
}

export interface ParsedMove {
  ply: number; // 1-based half-move index
  moveNumber: number; // 1-based full-move number
  color: Color;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: PromotionPiece;
  fenBefore: string;
  fenAfter: string;
  isCapture: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastle: boolean;
  isPromotion: boolean;
  clockRemainingSec?: number;
  clockElapsedSec?: number;
  capturedPiece?: Exclude<PieceRole, 'king'>;
  materialDiff: number; // positive = white ahead, negative = black ahead
  capturedByWhite: Array<Exclude<PieceRole, 'king'>>;
  capturedByBlack: Array<Exclude<PieceRole, 'king'>>;
}

export interface OpeningMatch {
  eco: string;
  name: string;
  ply: number; // number of half-moves matched
}

export interface TimeControlInfo {
  raw: string;
  baseSeconds: number;
  incrementSeconds: number;
  label: string;
  category: 'bullet' | 'blitz' | 'rapid' | 'daily' | 'custom';
}

export interface ImportedGame {
  id: string;
  source: GameSource;
  sourceUrl?: string;
  variant: VariantName;
  headers: Record<string, string>;
  white: PlayerInfo;
  black: PlayerInfo;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  termination?: string;
  date?: string;
  timeControl?: TimeControlInfo;
  initialFen: string;
  moves: ParsedMove[];
  pgn: string;
  opening?: OpeningMatch | null;
}

export interface GameSummary {
  id: string;
  source: GameSource;
  sourceUrl: string;
  white: PlayerInfo;
  black: PlayerInfo;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  date?: string;
  endTime?: number;
  timeControl?: TimeControlInfo;
  eco?: string;
  openingName?: string;
  moveCount: number;
  pgn: string;
  termination?: string;
}

export interface EngineScore {
  type: 'cp' | 'mate';
  /** Normalized to White's perspective (positive = White advantage, negative = Black advantage). */
  value: number;
}

export interface EngineWdl {
  /** Per-mille [0..1000] normalized to White's perspective. */
  win: number;
  draw: number;
  loss: number;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  score: EngineScore;
  pv: string[]; // UCI moves
  pvSan?: string[];
  nodes?: number;
  wdl?: EngineWdl;
}

export type StockfishVariant = 'lite' | 'full';

export interface EngineEvalResult {
  fen: string;
  depth: number;
  lines: EngineLine[];
  /** Raw UCI move returned by the engine's `bestmove` line (reflects Skill Level / UCI_Elo when strength-limited). */
  bestMoveUci?: string;
}

export type ReviewDepthPresetId = 'fast' | 'balanced' | 'deep' | 'maximum';

export interface ReviewDepthPreset {
  id: ReviewDepthPresetId;
  label: string;
  depth: number;
  multiPv: number;
  /** Optional node cap paired with `depth` to bound worst-case positions cleanly. */
  nodesCap?: number;
  /** Fast Pass-1 MultiPV=1 sweep depth used by adaptive Game Review. */
  sweepDepth?: number;
  /** Fast Pass-1 MultiPV=1 node cap used by adaptive Game Review. */
  sweepNodes?: number;
  /** Targeted Pass-2 MultiPV refinement node cap for critical/brilliant/great/tricky positions. */
  refineNodes?: number;
  /** Approximate review time for a typical game with Stockfish 19 Lite (e.g. "~2 sec"). */
  approxTimeLabel?: string;
  /** Approximate review time for a typical game with Stockfish 19 Full (e.g. "~9 sec"). */
  approxTimeLabelFull?: string;
  /** Approximate engine playing strength label (e.g. "3270 Rating"). */
  ratingLabel?: string;
  description: string;
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type TacticalMotifKind =
  | 'checkmate'
  | 'allows_mate'
  | 'missed_mate'
  | 'double_check'
  | 'discovered_check'
  | 'discovered_attack'
  | 'fork'
  | 'skewer'
  | 'pin_absolute'
  | 'pin_relative'
  | 'trapped_piece'
  | 'hanging_piece'
  | 'hanging_pawn'
  | 'bad_trade'
  | 'missed_capture'
  | 'back_rank'
  | 'overloaded_defender'
  | 'deflection'
  | 'attack_f2_f7'
  | 'king_safety'
  | 'promotion'
  | 'passed_pawn'
  | 'open_file'
  | 'castling'
  | 'development'
  | 'center_control'
  | 'simplification'
  | 'sacrifice';

export type MotifSource = 'played' | 'refutation' | 'best';

export interface TacticalMotif {
  kind: TacticalMotifKind;
  source: MotifSource;
  priority: number;
  summary: string;
  attackerSq?: string;
  targetSqs?: string[];
  piece?: PieceRole;
  targetPieces?: PieceRole[];
  arrows?: Array<{ orig: string; dest: string; brush: ArrowBrush }>;
}

export interface CoachFeedback {
  headline: string;
  explanation: string;
  tacticalTag?: string;
  bestMoveSan?: string;
  bestLineSan: string[];
  refutationLineSan?: string[];
  motifs?: TacticalMotif[];
  motifArrows?: Array<{ orig: string; dest: string; brush: ArrowBrush }>;
  clockNote?: string;
  /** Canonical predetermined spoken line key used for TTS caching across games. */
  spokenKey?: string;
  spokenText: string;
}

export interface AnalyzedMove {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: string;
  to: string;
  classification: MoveClassification;
  /** True when a recognized opening book move objectively drops > 4% win probability (e.g., speculative gambits). */
  isDubiousBook?: boolean;
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  winProbBefore: number; // White 0-100
  winProbAfter: number; // White 0-100
  winProbLoss: number; // Mover's loss 0-100
  bestMoveUci?: string;
  bestMoveSan?: string;
  bestLineSan: string[];
  secondBestGap?: number; // win% gap between #1 and #2 move from mover perspective
  moveAccuracy: number; // 0-100
  isKeyMoment: boolean;
  coach: CoachFeedback;
}

export type ClassificationCounts = Record<MoveClassification, number>;

export interface GameReviewSummary {
  gameId: string;
  depthPreset: ReviewDepthPresetId;
  targetDepth: number;
  engineLabel: string;
  reviewedAt: string;
  opening: OpeningMatch | null;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteEstimatedRating?: number;
  blackEstimatedRating?: number;
  whiteCounts: ClassificationCounts;
  blackCounts: ClassificationCounts;
  keyMomentPlies: number[];
  /** Concise deterministic summary of how the game unfolded. */
  gameNarrative?: string;
  evalSeries: Array<{
    ply: number;
    score: EngineScore;
    winProb: number;
    barPercent: number;
  }>;
  moves: AnalyzedMove[];
}

export interface AnalysisRequest {
  fen: string;
  depth: number;
  multiPv?: number;
  /** Optional maximum node budget for the search (`go depth D nodes N`). */
  nodes?: number;
  /** Optional wall-clock search cap in milliseconds (`go movetime M` or paired with `depth`). */
  movetimeMs?: number;
  /** Stockfish Skill Level (0–20). Defaults to 20 (full strength). */
  skillLevel?: number;
  /** Enable Stockfish UCI_LimitStrength with UCI_Elo (1320–3190). */
  limitStrength?: boolean;
  /** Target UCI_Elo when `limitStrength` is enabled (clamped to 1320–3190). */
  uciElo?: number;
  /** Send `ucinewgame` before searching to clear stale transposition table entries. */
  clearHash?: boolean;
  onProgress?: (line: EngineLine) => void;
  signal?: AbortSignal;
}

export interface EngineAdapter {
  readonly id: string;
  readonly label: string;
  readonly isMultiThreaded: boolean;
  init(): Promise<void>;
  analyze(request: AnalysisRequest): Promise<EngineEvalResult>;
  stop(): void;
  dispose(): void;
}

export type BotTierId = 'beginner' | 'intermediate' | 'advanced' | 'master' | 'engine';

export type BotPlayStyle = 'casual' | 'solid' | 'aggressive' | 'positional' | 'tactical' | 'unrelenting';

export type BotBanterTrigger =
  | 'greeting'
  | 'opening'
  | 'capture'
  | 'check'
  | 'blunder'
  | 'brilliant'
  | 'quiet'
  | 'botWin'
  | 'playerWin'
  | 'draw';

export type BotAssistMode = 'friendly' | 'challenge';

export type BotResult = 'win' | 'loss' | 'draw';

export type BotStars = 0 | 1 | 2 | 3;

export type BotAvatarAccessory =
  | 'none'
  | 'glasses'
  | 'cap'
  | 'headband'
  | 'crown'
  | 'visor'
  | 'beret'
  | 'bowtie'
  | 'scarf'
  | 'monocle';

export interface BotAvatarTheme {
  bg: string;
  shirt: string;
  shirtShade: string;
  skin: string;
  hair: string;
  accessory: BotAvatarAccessory;
  isRobot?: boolean;
}

export interface BotRecord {
  wins: number;
  losses: number;
  draws: number;
  beatenFriendly: boolean;
  beatenChallenge: boolean;
  bestStars?: BotStars;
  lastPlayedAt?: number;
}

export type BotStatsMap = Record<string, BotRecord>;

export interface BotProfile {
  id: string;
  name: string;
  rating: number;
  tier: BotTierId;
  style: BotPlayStyle;
  tagline: string;
  bio: string;
  avatarTheme: BotAvatarTheme;
  engineKind: 'stockfish-humanized' | 'maia-onnx';
  skillLevel: number;
  searchDepth: number;
  multiPv: number;
  blunderRate: number;
  temperatureCp: number;
  bookDepth: number;
  bookLines?: string[][];
  thinkTimeMs: [number, number];
  banter: Record<BotBanterTrigger, string[]>;
}

export interface BotEngine {
  readonly profile: BotProfile;
  init?(): Promise<void>;
  selectMove(fen: string, moveHistoryUci: string[], signal?: AbortSignal): Promise<string>;
  dispose?(): void;
}

export interface AiCoachRequest {
  game: ImportedGame;
  move: ParsedMove;
  analyzed: AnalyzedMove;
  question?: string;
  /** Optional abort signal so callers can cancel in-flight provider requests. */
  signal?: AbortSignal;
}

export interface AiCoachProvider {
  readonly id: string;
  readonly label: string;
  explain(request: AiCoachRequest): Promise<string>;
}

export type TtsTierId = 'os' | 'kokoro' | 'piper' | 'byok';

export interface TtsVoiceOption {
  id: string;
  label: string;
  tier: TtsTierId;
  downloadSizeMb?: number;
  isDownloaded?: boolean;
}

export interface TtsSpeakOptions {
  voiceId?: string;
  rate?: number;
  pitch?: number;
  /** Fired when audio actually starts playing (after any synthesis delay). */
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (error: Error) => void;
}

export interface TtsAdapter {
  readonly tier: TtsTierId;
  readonly label: string;
  isSupported(): boolean;
  listVoices(): Promise<TtsVoiceOption[]>;
  speak(text: string, options?: TtsSpeakOptions): Promise<void>;
  stop(): void;
}

export type ArrowBrush =
  | 'best'
  | 'whatif'
  | 'threat'
  | 'user'
  | 'mod-green'
  | 'mod-red'
  | 'mod-blue'
  | 'mod-orange';

export type BoardThemeId =
  | 'classic-green'
  | 'walnut'
  | 'slate-blue'
  | 'icy-sea'
  | 'newspaper'
  | 'tournament-dark'
  | 'marble'
  | 'dusk-purple'
  | 'coral-sand'
  | 'obsidian';

export type PieceSetId =
  | 'brilliant-hd'
  | 'brilliant-classic'
  | 'chessnut'
  | 'merida'
  | 'spatial'
  | 'fantasy'
  | 'pirouetti';

export type SoundPackId = 'classic' | 'piano' | 'custom' | 'muted';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  lightSquare: string;
  darkSquare: string;
  coordLight: string;
  coordDark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  selected: string;
  border: string;
}

export interface PieceSetMeta {
  id: PieceSetId;
  name: string;
  author: string;
  license: string;
  ext?: 'svg' | 'webp' | 'png';
}

export interface SoundPackMeta {
  id: SoundPackId;
  name: string;
  description: string;
  license?: string;
}

export interface GameMoveEvent {
  uci: string;
  san: string;
  fen: string;
  color: Color;
  clockRemainingSec?: number;
  playedAt: number;
}

export type GameStatus =
  | 'waiting'
  | 'active'
  | 'checkmate'
  | 'stalemate'
  | 'draw'
  | 'resigned'
  | 'timeout'
  | 'aborted';

export type DrawReason = 'repetition' | 'fifty-move' | 'insufficient-material' | 'agreement';

export interface GameSessionSnapshot {
  id: string;
  variant: VariantName;
  fen: string;
  turn: Color;
  status: GameStatus;
  winner?: Color;
  drawReason?: DrawReason;
  moves: GameMoveEvent[];
  whiteClockSec?: number;
  blackClockSec?: number;
}

export interface GameTransport {
  readonly kind: 'local' | 'bot' | 'websocket';
  connect(sessionId: string): Promise<void>;
  sendMove(uci: string): Promise<void>;
  sendResign(): Promise<void>;
  sendDrawOffer(): Promise<void>;
  onRemoteMove(cb: (uci: string, clockRemainingSec?: number) => void): () => void;
  onStatusChange(cb: (status: GameStatus, winner?: Color) => void): () => void;
  disconnect(): void;
}
