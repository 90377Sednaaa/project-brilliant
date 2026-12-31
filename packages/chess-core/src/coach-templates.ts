import type {
  MoveClassification,
  ParsedMove,
  PieceRole,
  TacticalMotif,
  TacticalMotifKind,
} from './types.js';

export type SpokenBucket = 'error' | 'miss' | 'positive';

export interface ResolveSpokenLineInput {
  classification: MoveClassification;
  motifs: TacticalMotif[];
  move?: Pick<ParsedMove, 'isCheckmate' | 'san'>;
  bestMoveSan?: string;
  prevWasBlunder?: boolean;
  isDubiousBook?: boolean;
}

export interface ResolvedSpokenLine {
  spokenKey: string;
  spokenText: string;
}

export interface RenderWrittenCoachInput {
  move: ParsedMove;
  classification: MoveClassification;
  motifs: TacticalMotif[];
  bestMoveSan?: string;
  refutationLineSan?: string[];
  evalAfterStr: string;
  prevWasBlunder: boolean;
  openingName?: string;
  isDubiousBook?: boolean;
  clockNote?: string;
}

export interface RenderedWrittenCoach {
  headline: string;
  explanation: string;
  tacticalTag?: string;
}

/**
 * Predetermined, coordinate-free, SAN-free spoken coaching catalog.
 * Keys follow `classification:motif[:piece]`, `bucket:motif[:piece]`, or `classification:generic`
 * so neural/cloud TTS audio caches get high hit rates across games and sessions.
 */
export const SPOKEN_COACH_CATALOG: Readonly<Record<string, string>> = {
  // --- Hanging pawn ---
  'blunder:hanging_pawn':
    'You hung a pawn here, giving your opponent a free target and weakening your structure. Always scan which pawns lose protection after you move.',
  'mistake:hanging_pawn':
    'That move leaves a pawn undefended for your opponent to capture for free. Supporting it first would have kept your position much more solid.',
  'inaccuracy:hanging_pawn':
    'Watch out, that leaves a pawn loose and vulnerable to capture. Keeping your pawns defended avoids unnecessary pressure.',
  'error:hanging_pawn':
    'You left a pawn undefended on that move, handing your opponent an easy free capture.',

  // --- Hanging pieces (by severity + piece) ---
  'blunder:hanging_piece:queen':
    'Careful, you just left your queen hanging! Always double-check whether your most valuable piece is safe before letting go.',
  'blunder:hanging_piece:rook':
    'You hung your rook on that move, leaving it completely undefended. Check every opponent attack before committing your heavy pieces.',
  'blunder:hanging_piece:bishop':
    'You hung your bishop here, giving away a full minor piece for nothing. Take a quick look at undefended pieces before moving.',
  'blunder:hanging_piece:knight':
    'You hung your knight on that move, leaving it completely undefended. Scan for opponent attacks before letting go of a piece.',
  'blunder:hanging_piece':
    'That blunder leaves a piece completely hanging for your opponent to take for free. Always check what becomes undefended after your move.',
  'mistake:hanging_piece:queen':
    'Watch your queen, that move leaves her exposed and undefended. Securing your queen first keeps you firmly in the game.',
  'mistake:hanging_piece:rook':
    'That move leaves your rook unprotected and ready to be captured. Defending or relocating it first would have avoided the material loss.',
  'mistake:hanging_piece:bishop':
    'Your bishop is left undefended after that move, giving your opponent a clean target to win material.',
  'mistake:hanging_piece:knight':
    'Your knight is left hanging after that move. Protecting it or moving it to safety would have kept the balance.',
  'mistake:hanging_piece':
    'That leaves a piece undefended and open to capture. A quick blunder check before moving would have saved it.',
  'error:hanging_piece':
    'That move leaves one of your pieces undefended and exposed to an immediate capture.',

  // --- Bad trade / losing exchange ---
  'blunder:bad_trade:queen':
    'That capture loses your queen in a bad exchange. Count attackers and defenders carefully before trading into a guarded square.',
  'blunder:bad_trade:rook':
    'You gave up your rook in a losing exchange there. Make sure the recapture math works in your favor before taking.',
  'blunder:bad_trade:bishop':
    'Trading your bishop there comes out behind in material. Always count every defender on the capture square first.',
  'blunder:bad_trade:knight':
    'Capturing with your knight there loses material in the trade. Check who can recapture before committing to the exchange.',
  'blunder:bad_trade':
    'That trade drops heavy material because your opponent has the square well defended. Always count attackers and defenders first.',
  'mistake:bad_trade:rook':
    'That exchange loses the rook for too little compensation. Look for a cleaner way to keep your material intact.',
  'mistake:bad_trade:bishop':
    'That capture turns into an unfavorable trade for your bishop. Counting the recaptures first avoids slipping behind.',
  'mistake:bad_trade:knight':
    'Your knight comes out on the wrong end of that trade. Double-check the defenders before taking on a guarded square.',
  'mistake:bad_trade':
    'That exchange leaves you behind in material. Checking the recapture sequence first would have found a stronger move.',
  'error:bad_trade':
    'That capture ends up as an unfavorable trade because your opponent controls the square.',

  // --- Missed free capture ---
  'miss:missed_capture:queen':
    'You missed a chance to win your opponent\'s queen right there! Always scan for undefended pieces before playing a quiet move.',
  'miss:missed_capture:rook':
    'There was a free rook sitting on the board for you to take. Checking all captures first helps you spot those windfalls immediately.',
  'miss:missed_capture:bishop':
    'You missed a chance to win a bishop cleanly on that turn. Always check whether your opponent left a piece unprotected.',
  'miss:missed_capture:knight':
    'You had a winning capture on the enemy knight right there. A quick scan of candidate captures would have won material on the spot.',
  'miss:missed_capture:pawn':
    'You missed an easy chance to scoop up a free pawn. Spotting loose pawns early builds a steady advantage.',
  'miss:missed_capture':
    'You missed a winning capture on that turn. Checking your forcing captures first is the fastest way to catch opponent slips.',
  'mistake:missed_capture':
    'There was a strong capture available that won material immediately. Look closely at undefended targets before moving.',
  'inaccuracy:missed_capture':
    'You passed up a profitable capture there. Snagging loose material when it is safe makes the game much easier to convert.',
  'error:missed_capture':
    'There was a winning capture available that you left on the board.',

  // --- Mate transitions ---
  'blunder:allows_mate':
    'That blunder walks straight into a forced checkmate. When your king is under fire, always check your opponent\'s forcing checks first.',
  'error:allows_mate':
    'Careful, that move allows a forced checkmate sequence against your king.',
  'miss:missed_mate':
    'You missed a forced checkmate right there! Whenever the enemy king is exposed, calculate every forcing check first.',
  'mistake:missed_mate':
    'You had a forced checkmate on the board and let it slip away. Always check forcing attacks against an exposed king.',
  'error:missed_mate':
    'There was a forced checkmate available that slipped past on that move.',
  'best:checkmate':
    'Checkmate! A clean finishing blow that wraps up the game with zero escape.',
  'positive:checkmate':
    'Checkmate! You delivered the decisive finishing move to seal the victory.',

  // --- Forks ---
  'blunder:fork:knight':
    'That blunder walks straight into a devastating knight fork, letting your opponent attack two pieces at once.',
  'blunder:fork:queen':
    'Watch out, that allows a powerful queen fork attacking two targets at the same time.',
  'blunder:fork:pawn':
    'That move walks right into a pawn fork, putting two of your pieces in danger at once.',
  'blunder:fork':
    'That blunder walks straight into a fork, allowing your opponent to attack two of your pieces simultaneously.',
  'mistake:fork:knight':
    'Careful, that gives your opponent a strong knight fork targeting two pieces at once.',
  'mistake:fork':
    'That move allows an annoying fork that puts two of your pieces under simultaneous attack.',
  'error:fork':
    'That leaves your pieces lined up for a painful fork.',
  'miss:fork:knight':
    'You missed a sharp knight fork there! Look for jumping squares that hit two enemy targets at once.',
  'miss:fork':
    'You missed a winning fork that would have attacked two opponent pieces at the same time.',
  'positive:fork:knight':
    'Nice knight fork! Attacking two targets at once forces your opponent into an impossible choice.',
  'positive:fork:queen':
    'Sharp queen fork! Striking two targets simultaneously puts heavy pressure on the position.',
  'positive:fork:pawn':
    'Clever pawn fork! Pushing forward to hit two pieces at once wins material cleanly.',
  'positive:fork':
    'Great fork! Attacking two enemy targets at the same time puts your opponent in real trouble.',

  // --- Pins & Skewers ---
  'blunder:pin_absolute':
    'That walks into a nasty absolute pin against your king, leaving your piece frozen and vulnerable.',
  'mistake:pin_absolute':
    'Careful, that allows a strong pin against your king that ties down your defense.',
  'error:pin_absolute':
    'That lets your opponent pin a piece directly to your king, cramping your entire position.',
  'miss:pin_absolute':
    'You missed a crushing pin against the enemy king that would have tied up their pieces.',
  'positive:pin_absolute':
    'Strong pin against the king! Freezing that defender puts immediate pressure on your opponent.',
  'blunder:pin_relative':
    'That blunder walks into a painful pin that costs material because the front piece cannot safely move.',
  'error:pin_relative':
    'That allows a bothersome pin against a more valuable piece behind it.',
  'miss:pin_relative':
    'You missed a sharp tactical pin that would have won material or crippled their coordination.',
  'positive:pin_relative':
    'Nice pin! Lining up against a higher-value piece behind the defender creates lasting pressure.',
  'blunder:skewer':
    'That blunder sets up a devastating skewer, forcing your higher-value piece to move and lose what sits behind it.',
  'error:skewer':
    'Careful, that leaves your pieces aligned for a dangerous skewer.',
  'miss:skewer':
    'You missed a winning skewer along the line that would have picked up material behind the front piece.',
  'positive:skewer':
    'Clean skewer! Driving the front piece away exposes the valuable target right behind it.',

  // --- Back rank ---
  'blunder:back_rank':
    'That blunder leaves your back rank wide open to a lethal rook or queen invasion. Always watch for back-rank mate threats.',
  'mistake:back_rank':
    'Careful, your king is trapped on the back rank and vulnerable to a dangerous check.',
  'error:back_rank':
    'That leaves your king dangerously boxed in on the back rank without an escape square.',
  'miss:back_rank':
    'You missed a decisive back-rank strike against your opponent\'s trapped king!',
  'positive:back_rank':
    'Great back-rank strike! Taking advantage of the trapped enemy king seals the initiative.',

  // --- Trapped piece ---
  'blunder:trapped_piece:queen':
    'Uh oh, your queen is trapped with nowhere safe to run! Always make sure your queen keeps an escape route open.',
  'blunder:trapped_piece:rook':
    'Your rook gets trapped there with no safe squares left. Check exit routes before pushing deep into enemy territory.',
  'blunder:trapped_piece:bishop':
    'Your bishop gets boxed in and trapped on that move. Always check whether a piece still has a safe retreat.',
  'blunder:trapped_piece:knight':
    'Your knight runs out of safe squares and gets trapped there. Knights on the rim need an exit plan.',
  'blunder:trapped_piece':
    'That blunder gets one of your pieces completely trapped with no safe escape square.',
  'mistake:trapped_piece':
    'Careful, that leaves your piece trapped and short of safe escape squares.',
  'error:trapped_piece':
    'That move strands your piece without a safe way out.',

  // --- Overloaded defender & Deflection ---
  'blunder:overloaded_defender':
    'That leaves a key piece overloaded, trying to defend two attacked targets at once.',
  'error:overloaded_defender':
    'Careful, one of your defenders is overloaded and cannot hold both attacked pieces together.',
  'blunder:deflection':
    'That allows a clean deflection, pulling your key defender away from an important piece.',
  'error:deflection':
    'Watch out, your opponent can deflect your defender and break open your protection.',
  'miss:deflection':
    'You missed a sharp deflection tactic that would have lured away a crucial defender.',
  'positive:deflection':
    'Clever deflection! Pulling the defender away from its duty wins the tactical battle.',

  // --- Discovered attacks / double check ---
  'positive:double_check':
    'Devastating double check! Because two pieces attack the king at once, the king is forced to move immediately.',
  'positive:discovered_check':
    'Brilliant discovered check! Moving the front piece unleashes a hidden check and seizes the initiative.',
  'positive:discovered_attack':
    'Smart discovered attack! Uncovering the slider behind your piece creates a dangerous double threat.',
  'miss:discovered_attack':
    'You missed a strong discovered attack that would have uncovered a hidden threat.',

  // --- f2 / f7 weakness & King safety ---
  'blunder:attack_f2_f7':
    'Watch out, that leaves your weakest king-side pawn exposed to a sharp early attack.',
  'error:attack_f2_f7':
    'Careful, your opponent can zero in on the fragile pawn right beside your king.',
  'miss:attack_f2_f7':
    'You missed a sharp opening strike against the vulnerable pawn next to the enemy king.',
  'positive:attack_f2_f7':
    'Aggressive play targeting the weakest square next to your opponent\'s king.',
  'blunder:king_safety':
    'That seriously weakens your king safety, opening lines straight toward your king.',
  'mistake:king_safety':
    'That move compromises your king\'s pawn shield and invites a dangerous attack.',
  'inaccuracy:king_safety':
    'Be careful pushing pawns in front of your king — keeping the shelter intact is usually safer.',
  'error:king_safety':
    'That leaves your king overly exposed and invites strong attacking chances for your opponent.',

  // --- Promotion & Passed pawn ---
  'positive:promotion':
    'Pawn promoted! Bringing a new powerhouse onto the board transforms the position.',
  'miss:promotion':
    'You missed a chance to promote your pawn right away and take total control of the game.',
  'error:promotion':
    'You passed up a winning pawn promotion that would have decided the game cleanly.',
  'positive:passed_pawn':
    'Great push! Advancing that passed pawn forces your opponent to tie down pieces just to stop it.',

  // --- Strategic / Positional positives ---
  'positive:simplification':
    'Smart simplification! Trading down pieces while ahead in material steers straight into an easily winning endgame.',
  'positive:castling':
    'Good castling move, tucking your king into safety while connecting your rooks for the middlegame.',
  'positive:development':
    'Strong developing move, bringing a fresh piece into the fight and improving your coordination.',
  'positive:open_file':
    'Nice positional move, claiming an open file so your heavy piece controls key squares down the board.',
  'positive:center_control':
    'Solid move fighting directly for central space and giving your pieces more room to maneuver.',

  // --- Sacrifice / Brilliant / Great ---
  'brilliant:sacrifice':
    'What a brilliant sacrifice! Giving up material here launches a decisive tactical attack and keeps the initiative firmly in your hands.',
  'positive:sacrifice':
    'A bold tactical sacrifice that trades material for a powerful, unstoppable initiative.',
  'great:generic':
    'Great find! That was the critical move that holds the position together or turns the tide in your favor.',
  'tricky:generic':
    'A tricky move that sets a real practical problem. Your opponent has to find the single best reply or risk falling behind.',

  // --- Special & Generic classification fallbacks ---
  'book:theory':
    'Standard opening theory, developing smoothly along a well-tested path.',
  'book:dubious':
    'That is a known opening sideline, though it is objectively risky and gives your opponent chances to grab an edge.',
  'book:generic':
    'That follows established opening theory and keeps your development on track.',
  'brilliant:generic':
    'Brilliant move! A bold, deeply calculated shot that transforms the game.',
  'best:equal_top':
    'Strong choice, right alongside the engine\'s very best continuation in this position.',
  'best:generic':
    'That is the best move in the position, keeping maximum pressure and accuracy.',
  'excellent:generic':
    'Excellent move! Very accurate play that stays right on pace with the top engine line.',
  'good:generic':
    'A solid, playable move that keeps your position healthy and balanced.',
  'inaccuracy:generic':
    'A slight inaccuracy that gives away a small slice of your edge. There was a more accurate continuation available.',
  'mistake:generic':
    'That is a mistake that shifts the balance toward your opponent. Pausing to check their strongest reply helps avoid slips like this.',
  'miss:punish_blunder':
    'Your opponent left an opening, and that move lets them off the hook. Look for sharper tactical punishments when they slip.',
  'miss:generic':
    'That misses a stronger tactical opportunity to seize control of the position.',
  'blunder:generic':
    'That is a costly blunder that gives away a decisive advantage. Slow down and check for hanging pieces and forcing replies before moving.',
};

const PIECE_SENSITIVE_MOTIFS = new Set<TacticalMotifKind>([
  'hanging_piece',
  'bad_trade',
  'missed_capture',
  'trapped_piece',
  'fork',
  'pin_absolute',
  'pin_relative',
  'skewer',
  'discovered_attack',
]);

function bucketForClassification(classification: MoveClassification): SpokenBucket {
  if (classification === 'inaccuracy' || classification === 'mistake' || classification === 'blunder') {
    return 'error';
  }
  if (classification === 'miss') return 'miss';
  return 'positive';
}

function selectPrimaryMotif(
  classification: MoveClassification,
  motifs: TacticalMotif[]
): TacticalMotif | undefined {
  if (motifs.length === 0) return undefined;
  const primaryRef = motifs.find((m) => m.source === 'refutation');
  const primaryBest = motifs.find((m) => m.source === 'best');
  const primaryPlayed = motifs.find((m) => m.source === 'played');

  if (classification === 'blunder' || classification === 'mistake' || classification === 'inaccuracy') {
    // Allow missed_mate or missed_capture to surface if there is no refutation motif
    return primaryRef ?? primaryBest;
  }
  if (classification === 'miss') {
    return primaryBest ?? primaryRef;
  }
  return primaryPlayed;
}

function relevantPieceForMotif(motif: TacticalMotif): PieceRole | undefined {
  if (motif.kind === 'missed_capture') {
    return motif.targetPieces?.[0] ?? motif.piece;
  }
  return motif.piece;
}

/**
 * Resolves a move's classification and detected motifs to a predetermined,
 * coordinate-free spoken line from `SPOKEN_COACH_CATALOG`.
 */
export function resolveSpokenCoachLine(input: ResolveSpokenLineInput): ResolvedSpokenLine {
  const { classification, motifs, move, bestMoveSan, prevWasBlunder, isDubiousBook } = input;

  if (classification === 'book') {
    const key = isDubiousBook ? 'book:dubious' : 'book:theory';
    return { spokenKey: key, spokenText: SPOKEN_COACH_CATALOG[key]! };
  }

  if (move?.isCheckmate) {
    return { spokenKey: 'best:checkmate', spokenText: SPOKEN_COACH_CATALOG['best:checkmate']! };
  }

  const primary = selectPrimaryMotif(classification, motifs);
  const bucket = bucketForClassification(classification);

  if (primary) {
    const piece = PIECE_SENSITIVE_MOTIFS.has(primary.kind)
      ? relevantPieceForMotif(primary)
      : undefined;

    const candidates: string[] = [];
    if (piece) candidates.push(`${classification}:${primary.kind}:${piece}`);
    candidates.push(`${classification}:${primary.kind}`);
    if (piece) candidates.push(`${bucket}:${primary.kind}:${piece}`);
    candidates.push(`${bucket}:${primary.kind}`);

    for (const key of candidates) {
      const line = SPOKEN_COACH_CATALOG[key];
      if (line) return { spokenKey: key, spokenText: line };
    }
  }

  if (classification === 'miss' && prevWasBlunder) {
    return {
      spokenKey: 'miss:punish_blunder',
      spokenText: SPOKEN_COACH_CATALOG['miss:punish_blunder']!,
    };
  }

  if (classification === 'best' && bestMoveSan && move?.san && bestMoveSan !== move.san) {
    return {
      spokenKey: 'best:equal_top',
      spokenText: SPOKEN_COACH_CATALOG['best:equal_top']!,
    };
  }

  const fallbackKey = `${classification}:generic`;
  return {
    spokenKey: fallbackKey,
    spokenText: SPOKEN_COACH_CATALOG[fallbackKey] ?? SPOKEN_COACH_CATALOG['good:generic']!,
  };
}

// ---------------------------------------------------------------------------
// Human-friendly SAN move formatting (names pieces explicitly for learners)
// ---------------------------------------------------------------------------

const READABLE_PIECE_NAMES: Record<string, string> = {
  K: 'King',
  Q: 'Queen',
  R: 'Rook',
  B: 'Bishop',
  N: 'Knight',
};

/**
 * Formats an algebraic SAN move (e.g. `Bd7`, `Kf8`, `Nxf7+`, `Rfd1`, `exd5`, `O-O`, `e8=Q`)
 * into friendly, piece-named English (`Bishop to d7`, `King to f8`, `Knight takes f7`,
 * `Rook to d1`, `Pawn takes d5`, `Castling kingside`, `Pawn promotes to Queen on e8`).
 */
export function formatSanReadable(san: string): string {
  const cleaned = san.trim().replace(/[+#!?]+$/g, '');
  if (!cleaned) return '';

  if (cleaned === 'O-O' || cleaned === '0-0') return 'Castling kingside';
  if (cleaned === 'O-O-O' || cleaned === '0-0-0') return 'Castling queenside';

  let core = cleaned;
  let promoPiece: string | undefined;
  const promoMatch = core.match(/=?([QRBN])$/i);
  if (promoMatch && promoMatch[1]) {
    promoPiece = READABLE_PIECE_NAMES[promoMatch[1].toUpperCase()];
    core = core.slice(0, -promoMatch[0].length);
  }

  const isCapture = core.includes('x');
  const firstChar = core[0] ?? '';
  const pieceName = READABLE_PIECE_NAMES[firstChar];

  // Destination square is always the final 2 chars of the move core (e.g. d7, f8, e4)
  const destMatch = core.match(/([a-h][1-8])$/);
  const dest = destMatch?.[1] ?? core.replace(/^.*x/, '');

  if (promoPiece) {
    if (isCapture) return `Pawn takes ${dest} and promotes to ${promoPiece}`;
    return `Pawn promotes to ${promoPiece} on ${dest}`;
  }

  if (pieceName) {
    return isCapture ? `${pieceName} takes ${dest}` : `${pieceName} to ${dest}`;
  }

  return isCapture ? `Pawn takes ${dest}` : `Pawn to ${dest}`;
}

/**
 * Converts the opening 1–2 moves of a refutation PV into plain English
 * (e.g. `['Qxf7+', 'Kxf7']` → `'Queen takes f7, then King takes f7'`).
 */
export function formatRefutationReadable(lineSan: string[]): string {
  const moves = lineSan
    .slice(0, 2)
    .map((s) => formatSanReadable(s))
    .filter(Boolean);
  if (moves.length === 0) return '';
  if (moves.length === 1) return moves[0]!;
  return `${moves[0]}, then ${moves[1]}`;
}

/**
 * Turns an engine best-move SAN into a friendly retry hint naming the piece type
 * (e.g. `Bd7` → `'try moving a bishop'`, `O-O` → `'try castling'`).
 */
export function formatRetryPieceHint(san: string): string {
  const cleaned = san.trim().replace(/[+#!?]+$/g, '');
  if (!cleaned) return 'try another move';
  if (cleaned === 'O-O' || cleaned === '0-0' || cleaned === 'O-O-O' || cleaned === '0-0-0') {
    return 'try castling';
  }
  switch (cleaned[0]) {
    case 'K':
      return 'try moving your king';
    case 'Q':
      return 'try moving your queen';
    case 'R':
      return 'try moving a rook';
    case 'B':
      return 'try moving a bishop';
    case 'N':
      return 'try moving a knight';
    default:
      return 'try moving a pawn';
  }
}

// ---------------------------------------------------------------------------
// Dynamic Written Template Filler (for CoachCard & MobileReviewPlayer UI)
// ---------------------------------------------------------------------------

function capitalize(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatMotifTag(kind: string): string {
  return kind
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function fillTemplate(template: string, slots: Record<string, string | undefined>): string {
  return template
    .replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name: string) => slots[name] ?? '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

function pickVariant<T>(variants: readonly T[], ply: number, uci: string): T {
  let hash = ply * 31;
  for (let i = 0; i < uci.length; i++) hash = (hash + uci.charCodeAt(i) * (i + 7)) >>> 0;
  return variants[hash % variants.length]!;
}

function describeMoveAction(move: ParsedMove): string {
  if (move.isCheckmate) return `Delivers checkmate on ${move.to}`;
  if (move.isCastle) {
    return move.to === 'g1' || move.to === 'g8'
      ? 'Castles kingside to safeguard the king'
      : 'Castles queenside and activates the rook';
  }
  if (move.isPromotion && move.promotion) return `Promotes on ${move.to}`;
  if (move.isCapture && move.capturedPiece) {
    return move.isCheck
      ? `Captures the ${move.capturedPiece} on ${move.to} with check`
      : `Captures the ${move.capturedPiece} on ${move.to}`;
  }
  if (move.isCheck) return `Gives check on ${move.to}`;
  return `Plays ${formatSanReadable(move.san)}`;
}

function extractMateIn(summary: string | undefined): string {
  if (!summary) return '';
  const m = summary.match(/mate in (\d+)/i);
  return m?.[1] ?? '';
}

function buildMotifHeadline(
  san: string,
  classification: MoveClassification,
  motif: TacticalMotif | undefined,
  slots: Record<string, string | undefined>
): string | null {
  if (!motif) return null;

  switch (motif.kind) {
    case 'hanging_pawn':
      return fillTemplate(
        slots.targetSq ? '{san} hangs the {targetSq} pawn' : '{san} hangs a pawn',
        slots
      );
    case 'hanging_piece':
      return fillTemplate(
        slots.piece ? '{san} hangs the {piece}' : '{san} leaves a piece hanging',
        slots
      );
    case 'bad_trade':
      return fillTemplate(
        slots.piece ? '{san} loses the {piece}' : '{san} is a losing trade',
        slots
      );
    case 'missed_capture':
      return fillTemplate(
        slots.targetPiece ? '{san} misses a free {targetPiece}' : '{san} misses a capture',
        slots
      );
    case 'allows_mate':
      return fillTemplate(
        slots.mateIn ? '{san} allows mate in {mateIn}' : '{san} allows checkmate',
        slots
      );
    case 'missed_mate':
      return fillTemplate(
        slots.mateIn ? '{san} misses mate in {mateIn}' : '{san} misses checkmate',
        slots
      );
    case 'fork':
      if (classification === 'blunder' || classification === 'mistake' || classification === 'inaccuracy') {
        return fillTemplate('{san} allows a fork', slots);
      }
      if (classification === 'miss') {
        return fillTemplate('{san} misses a fork', slots);
      }
      return fillTemplate('{san} delivers a fork!', slots);
    case 'pin_absolute':
    case 'pin_relative':
      if (classification === 'blunder' || classification === 'mistake' || classification === 'inaccuracy') {
        return fillTemplate('{san} walks into a pin', slots);
      }
      if (classification === 'miss') return fillTemplate('{san} misses a strong pin', slots);
      return fillTemplate('{san} sets a strong pin', slots);
    case 'skewer':
      if (classification === 'blunder' || classification === 'mistake' || classification === 'inaccuracy') {
        return fillTemplate('{san} allows a skewer', slots);
      }
      if (classification === 'miss') return fillTemplate('{san} misses a skewer', slots);
      return fillTemplate('{san} lands a skewer!', slots);
    case 'back_rank':
      if (classification === 'blunder' || classification === 'mistake' || classification === 'inaccuracy') {
        return fillTemplate('{san} opens a back-rank threat', slots);
      }
      if (classification === 'miss') return fillTemplate('{san} misses back-rank mate', slots);
      return fillTemplate('{san} strikes the back rank!', slots);
    case 'trapped_piece':
      return fillTemplate(
        slots.piece ? '{san} traps the {piece}' : '{san} traps a piece',
        slots
      );
    case 'overloaded_defender':
      return fillTemplate('{san} overloads the defense', slots);
    case 'deflection':
      if (classification === 'blunder' || classification === 'mistake' || classification === 'inaccuracy') {
        return fillTemplate('{san} allows a deflection', slots);
      }
      return fillTemplate('{san} deflects a defender', slots);
    case 'double_check':
      return fillTemplate('{san} delivers double check!', slots);
    case 'discovered_check':
      return fillTemplate('{san} unleashes discovered check!', slots);
    case 'discovered_attack':
      return fillTemplate('{san} opens a discovered attack', slots);
    case 'king_safety':
      return fillTemplate('{san} weakens king safety', slots);
    case 'promotion':
      return classification === 'miss'
        ? fillTemplate('{san} misses a promotion', slots)
        : fillTemplate('{san} promotes cleanly!', slots);
    case 'sacrifice':
      return classification === 'brilliant'
        ? fillTemplate('{san} is a brilliant sacrifice!', slots)
        : null;
    default:
      return null;
  }
}

export function renderWrittenCoachFeedback(input: RenderWrittenCoachInput): RenderedWrittenCoach {
  const {
    move,
    classification,
    motifs,
    bestMoveSan,
    refutationLineSan,
    evalAfterStr,
    prevWasBlunder,
    openingName,
    isDubiousBook,
    clockNote,
  } = input;

  const primaryRef = motifs.find((m) => m.source === 'refutation');
  const primaryBest = motifs.find((m) => m.source === 'best');
  const primaryPlayed = motifs.find((m) => m.source === 'played');
  const primary = selectPrimaryMotif(classification, motifs);

  const moveLabel = formatSanReadable(move.san) || move.san;
  const bestLabel = bestMoveSan ? formatSanReadable(bestMoveSan) || bestMoveSan : undefined;
  const refPreview =
    refutationLineSan && refutationLineSan.length > 0
      ? formatRefutationReadable(refutationLineSan)
      : undefined;

  const slots: Record<string, string | undefined> = {
    san: moveLabel,
    piece: primary?.piece,
    targetPiece: primary?.targetPieces?.[0],
    targetSq: primary?.targetSqs?.[0],
    attackerSq: primary?.attackerSq,
    bestMove: bestLabel,
    refPreview,
    eval: evalAfterStr,
    opening: openingName,
    mateIn: extractMateIn(primary?.summary),
  };

  const bestHint =
    bestMoveSan && bestMoveSan !== move.san && bestLabel
      ? `${bestLabel} was stronger here${primaryBest ? ` (${primaryBest.summary})` : ''}.`
      : '';
  const evalPhrase = `Evaluation is now ${evalAfterStr}.`;

  let headline = '';
  let explanation = '';
  let tacticalTag: string | undefined;

  switch (classification) {
    case 'book':
      headline = isDubiousBook
        ? `${moveLabel} is a dubious book move`
        : `${moveLabel} is a book move`;
      if (isDubiousBook) {
        explanation = [
          openingName
            ? `A known but speculative line in the ${openingName}.`
            : 'A known opening gambit or sideline that gives up objective advantage.',
          bestHint,
          evalPhrase,
        ]
          .filter(Boolean)
          .join(' ');
        tacticalTag = 'Dubious Theory';
      } else {
        explanation = openingName
          ? `Standard theory in the ${openingName}.`
          : 'Follows established opening theory and develops cleanly.';
        tacticalTag = 'Opening Theory';
      }
      break;

    case 'brilliant':
      headline = buildMotifHeadline(moveLabel, classification, primaryPlayed, slots) ?? `${moveLabel} is brilliant!`;
      explanation = [
        'A bold sacrifice that keeps the initiative intact.',
        primaryPlayed ? `${capitalize(primaryPlayed.summary)}.` : `${describeMoveAction(move)}.`,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryPlayed ? formatMotifTag(primaryPlayed.kind) : 'Sacrifice';
      break;

    case 'great':
      headline = buildMotifHeadline(moveLabel, classification, primaryPlayed, slots) ?? `${moveLabel} is a great find!`;
      explanation = [
        primaryPlayed
          ? `${capitalize(primaryPlayed.summary)} — the only move that holds or turns the game.`
          : `${describeMoveAction(move)} — the only move that maintains the edge or turns the game around.`,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primaryPlayed ? formatMotifTag(primaryPlayed.kind) : 'Critical Move';
      break;

    case 'tricky':
      headline = buildMotifHeadline(moveLabel, classification, primaryPlayed, slots) ?? `${moveLabel} is tricky!`;
      explanation = [
        'A sharp practical try that leaves your opponent with only one strong reply.',
        primaryPlayed ? `${capitalize(primaryPlayed.summary)}.` : '',
        bestHint,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = 'Practical Trap';
      break;

    case 'best':
      if (move.isCheckmate) {
        headline = `${moveLabel} is checkmate!`;
        explanation = `Game over! ${moveLabel} finishes the game with checkmate.`;
      } else if (bestMoveSan && bestMoveSan !== move.san && bestLabel) {
        headline = buildMotifHeadline(moveLabel, classification, primaryPlayed, slots) ?? `${moveLabel} is one of the best moves`;
        explanation = [
          primaryPlayed
            ? `${capitalize(primaryPlayed.summary)} — equally strong alongside ${bestLabel}.`
            : `${describeMoveAction(move)} — an equally strong top choice alongside ${bestLabel}.`,
          evalPhrase,
        ].join(' ');
      } else {
        headline = buildMotifHeadline(moveLabel, classification, primaryPlayed, slots) ?? `${moveLabel} is the best move`;
        explanation = [
          primaryPlayed
            ? `${capitalize(primaryPlayed.summary)}, matching the engine's top choice.`
            : `${describeMoveAction(move)} and matches the engine's top choice.`,
          evalPhrase,
        ].join(' ');
      }
      tacticalTag = move.isCheckmate
        ? 'Checkmate'
        : primaryPlayed && primaryPlayed.priority >= 60
          ? formatMotifTag(primaryPlayed.kind)
          : move.isCheck
            ? 'Check'
            : undefined;
      break;

    case 'excellent':
      headline = `${moveLabel} is excellent`;
      explanation = [
        primaryPlayed
          ? `${capitalize(primaryPlayed.summary)}.`
          : `${describeMoveAction(move)}, staying nearly equal to the top engine line.`,
        evalPhrase,
      ].join(' ');
      break;

    case 'good':
      headline = `${moveLabel} is solid`;
      explanation = [
        primaryPlayed
          ? `${capitalize(primaryPlayed.summary)}.`
          : pickVariant(
              [
                'A playable choice that keeps you in the game.',
                'A reasonable move that keeps your position together.',
              ],
              move.ply,
              move.uci
            ),
        bestHint || evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      break;

    case 'inaccuracy':
      headline =
        buildMotifHeadline(moveLabel, classification, primary, slots) ?? `${moveLabel} is an inaccuracy`;
      explanation = [
        primaryRef
          ? `${capitalize(primaryRef.summary)}${refPreview ? ` (${refPreview})` : ''}.`
          : primaryBest
            ? `Passed up ${bestLabel ?? 'a sharper option'} (${primaryBest.summary}).`
            : 'Gives up a small slice of your advantage.',
        primaryRef || !primaryBest ? bestHint : '',
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primary ? formatMotifTag(primary.kind) : 'Slight Slip';
      break;

    case 'mistake':
      headline =
        buildMotifHeadline(moveLabel, classification, primary, slots) ?? `${moveLabel} is a mistake`;
      explanation = [
        primaryRef
          ? `${capitalize(primaryRef.summary)}${refPreview ? ` (allows ${refPreview})` : ''}.`
          : primaryBest
            ? `Overlooks ${bestLabel ?? 'a strong tactical reply'} (${primaryBest.summary}).`
            : refPreview
              ? `Allows ${refPreview}.`
              : 'There was a much cleaner continuation.',
        primaryRef || !primaryBest ? bestHint : '',
        clockNote,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primary ? formatMotifTag(primary.kind) : 'Turning Point';
      break;

    case 'miss':
      headline =
        buildMotifHeadline(moveLabel, classification, primary, slots) ?? `${moveLabel} is a miss`;
      explanation = [
        primaryBest
          ? `Missed ${bestLabel ?? 'a tactical chance'}: ${primaryBest.summary}.`
          : prevWasBlunder
            ? `Your opponent left a tactical opening, and ${moveLabel} lets them off the hook.`
            : 'Misses a sharper tactical chance.',
        primaryBest ? '' : bestHint,
        clockNote,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primary ? formatMotifTag(primary.kind) : 'Missed Chance';
      break;

    case 'blunder':
      headline =
        buildMotifHeadline(moveLabel, classification, primary, slots) ?? `${moveLabel} is a blunder`;
      explanation = [
        primaryRef
          ? `${capitalize(primaryRef.summary)}${refPreview ? ` (refutation: ${refPreview})` : ''}.`
          : primaryBest
            ? `Misses ${bestLabel ?? 'the only saving line'} (${primaryBest.summary}).`
            : refPreview
              ? `Allows the refutation ${refPreview}.`
              : 'Drops significant material or walks into a decisive tactic.',
        primaryRef || !primaryBest ? bestHint : '',
        clockNote,
        evalPhrase,
      ]
        .filter(Boolean)
        .join(' ');
      tacticalTag = primary ? formatMotifTag(primary.kind) : 'Critical Error';
      break;
  }

  return { headline, explanation, tacticalTag };
}
