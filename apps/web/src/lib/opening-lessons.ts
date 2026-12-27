import { applyMoveToFen, getLegalDests, getStartingFen, type Color, type PromotionPiece } from '@project-brilliant/chess-core';
import REAL_GAME_PACK from '@/data/opening-challenges-pack.json';
import { EXTRA_CHALLENGE_SPECS, EXTRA_OPENING_LESSONS } from './openings-extra';
import type {
  ChallengeSpec,
  OpeningCategory,
  OpeningDifficulty,
  OpeningLesson,
  OpeningLessonStep,
  RealGameChallengeEntry,
  ResolvedOpeningChallenge,
  ResolvedOpeningStep,
} from './opening-types';

export type {
  ChallengeSpec,
  OpeningCategory,
  OpeningDifficulty,
  OpeningLesson,
  OpeningLessonStep,
  RealGameChallengeEntry,
  ResolvedOpeningChallenge,
  ResolvedOpeningStep,
};

const OPENING_PROGRESS_KEY = 'pb_opening_lessons_v1';
export const CHALLENGES_PER_OPENING = 10;

const CORE_OPENING_LESSONS: OpeningLesson[] = [
  // ─────────────────────────── WHITE OPENINGS ───────────────────────────
  {
    id: 'italian-game',
    name: 'Italian Game',
    eco: 'C50',
    side: 'white',
    difficulty: 'beginner',
    tagline: 'Develop fast, target f7, and castle early.',
    keyIdea:
      'Claim the center with pawns and knights, then aim your bishop straight at Black’s weakest square (f7) while tucking your king safely away.',
    plans: [
      'Prepare a central break with d4 after supporting it with c3.',
      'Bring the knight from b1 to d2 → f1 → g3 to eye the kingside.',
      'Watch for tactical shots on f7 if Black neglects development.',
    ],
    watchOutFor:
      'Don’t rush Ng5 before checking Black’s replies — memorize the peaceful c3 + d3 setup first.',
    steps: [
      { san: 'e4', title: 'Claim the Center', explanation: 'Takes space immediately and opens lines for both your queen and light-squared bishop.' },
      { san: 'e5', title: 'Black Mirrors', explanation: 'Black fights equally for the center and frees the king’s bishop.' },
      { san: 'Nf3', title: 'Develop with Tempo', explanation: 'Brings out a knight toward the center while attacking Black’s e5 pawn.' },
      { san: 'Nc6', title: 'Black Defends e5', explanation: 'Natural development protecting the e5 pawn and controlling d4.' },
      { san: 'Bc4', title: 'Target f7', explanation: 'The signature Italian move! Your bishop aims straight at f7, defended only by Black’s king.' },
      { san: 'Bc5', title: 'Giuoco Piano', explanation: 'Black develops actively and prepares to castle as well.' },
      { san: 'c3', title: 'Prepare d4', explanation: 'Supports a future pawn push to d4 to build a strong two-pawn center.' },
      { san: 'Nf6', title: 'Counterattack on e4', explanation: 'Black develops the kingside knight and puts pressure on e4.' },
      { san: 'd3', title: 'Solidify the Center', explanation: 'Protects e4 calmly, unlocks the c1 bishop, and keeps the position flexible.' },
    ],
  },
  {
    id: 'london-system',
    name: 'London System',
    eco: 'D02',
    side: 'white',
    difficulty: 'beginner',
    tagline: 'A rock-solid pyramid setup against almost anything.',
    keyIdea:
      'Build a tough d4–e3–c3 pawn triangle with the dark-squared bishop safely outside the chain on f4. Easy to learn and hard to crack.',
    plans: [
      'Complete the pyramid with c3, Bd3, and Nbd2 while keeping f4 safe.',
      'Anchor a knight on the powerful e5 outpost whenever possible.',
      'Choose between castling kingside for a slow squeeze or launching an h-file attack.',
    ],
    watchOutFor:
      'When Black hits your center with c5 and Qb6, calmly defend b2 or play Qb3 instead of panicking.',
    steps: [
      { san: 'd4', title: 'Stake Out d4', explanation: 'Controls c5 and e5 while opening the path for your dark-squared bishop.' },
      { san: 'd5', title: 'Black Claims d5', explanation: 'Black mirrors in the center to stop an easy e4 push.' },
      { san: 'Bf4', title: 'Bishop Outside the Chain', explanation: 'Develops the dark-squared bishop BEFORE playing e3 so it never gets trapped inside.' },
      { san: 'Nf6', title: 'Active Knight', explanation: 'Develops naturally and prevents an immediate e4.' },
      { san: 'e3', title: 'Start the Pyramid', explanation: 'Reinforces d4 and opens the diagonal for your light-squared bishop.' },
      { san: 'e6', title: 'Solid Reply', explanation: 'Black mirrors the solid structure and prepares Bd6 or c5.' },
      { san: 'Nf3', title: 'Control e5', explanation: 'Develops your kingside knight and guards key central squares.' },
      { san: 'Bd6', title: 'Challenging f4', explanation: 'Black offers a bishop trade to relieve pressure on e5.' },
      { san: 'Bg3', title: 'Keep the Tension', explanation: 'Retreating lets you recapture with the h-pawn if Black takes, opening the h-file for your rook!' },
    ],
  },
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    eco: 'D06',
    side: 'white',
    category: 'gambit',
    difficulty: 'beginner',
    tagline: 'Offer a wing pawn to dominate the center.',
    keyIdea:
      'Sacrifice the c4 pawn temporarily to lure Black’s d5 pawn away from the center. It isn’t a real sacrifice — White usually wins it right back with active play.',
    plans: [
      'Pile up pressure on Black’s d5 pawn with Nc3, cxd5, and Bg5.',
      'Use the open c-file for your rooks once pawns are exchanged.',
      'Gain a spatial advantage in the center and squeeze Black’s pieces.',
    ],
    watchOutFor:
      'If Black plays dxc4, don’t panic — e3 or e4 quickly recaptures the pawn with a strong center.',
    steps: [
      { san: 'd4', title: 'Central Anchor', explanation: 'Takes space on the queenside and controls e5.' },
      { san: 'd5', title: 'Classical Response', explanation: 'Black meets you head-on in the center.' },
      { san: 'c4', title: 'The Gambit Offer', explanation: 'Attacks Black’s d5 pawn from the side, fighting for full central control.' },
      { san: 'e6', title: 'Queen’s Gambit Declined', explanation: 'Black holds firm on d5 with a solid pawn.' },
      { san: 'Nc3', title: 'Pressure on d5', explanation: 'Develops a knight while increasing central tension and eyeing e4.' },
      { san: 'Nf6', title: 'Reinforce d5', explanation: 'Black defends d5 and develops toward the kingside.' },
      { san: 'Bg5', title: 'Pin the Defender', explanation: 'Pins Black’s knight to the queen and indirectly weakens the d5 pawn!' },
      { san: 'Be7', title: 'Break the Pin', explanation: 'Black unpins calmly and gets ready to castle.' },
      { san: 'e3', title: 'Ready to Complete Development', explanation: 'Opens the path for Bf1 and solidifies your d4 pawn.' },
    ],
  },
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez (Spanish)',
    eco: 'C65',
    side: 'white',
    difficulty: 'intermediate',
    tagline: 'Timeless strategic pressure on Black’s e5 pawn.',
    keyIdea:
      'Instead of grabbing directly at f7, challenge the knight on c6 that defends e5. Castle fast and build lasting, squeeze-style pressure in the center.',
    plans: [
      'Castle quickly, play Re1 to support e4, and build the center with c3 + d4.',
      'Maneuver Nb1 → d2 → f1 → g3/e3 (classic Spanish knight tour).',
      'Retreat the light-squared bishop to b3/c2 so it stays dangerous all game.',
    ],
    watchOutFor:
      'Don’t take Bxc6 prematurely thinking you win e5 right away — Qd4/Qd5 forks back after Nxe4!',
    steps: [
      { san: 'e4', title: 'Take the Center', explanation: 'Classic opening move controlling d5 and f5.' },
      { san: 'e5', title: 'Open Game', explanation: 'Black claims an equal share of the center.' },
      { san: 'Nf3', title: 'Attack e5', explanation: 'Develops rapidly while putting a question to e5.' },
      { san: 'Nc6', title: 'Defend e5', explanation: 'Black guards the e5 pawn with the queen’s knight.' },
      { san: 'Bb5', title: 'The Spanish Move', explanation: 'Applies long-term pressure to the defender of Black’s e5 pawn.' },
      { san: 'a6', title: 'Morphy Defense', explanation: 'Black immediately asks the bishop what it plans to do.' },
      { san: 'Ba4', title: 'Preserve the Bishop', explanation: 'Keeps the bishop alive and maintains indirect pressure along the a4–e8 diagonal.' },
      { san: 'Nf6', title: 'Hit e4', explanation: 'Black develops actively and attacks your undefended e4 pawn.' },
      { san: 'O-O', title: 'King Safety First', explanation: 'Castles safely and prepares Re1 to guard e4 — Black still can’t comfortably grab e4.' },
    ],
  },
  {
    id: 'scotch-game',
    name: 'Scotch Game',
    eco: 'C45',
    side: 'white',
    difficulty: 'intermediate',
    tagline: 'Blast open the center immediately on move 3.',
    keyIdea:
      'Skip slow maneuvering and strike the center early with d4. After the exchange, White enjoys active centralized pieces and easy development.',
    plans: [
      'Centralize your knight and queen comfortably with space advantage.',
      'Castle fast (or even queenside in sharp lines!) to activate rooks.',
      'Push f4 or e5 when Black lags behind in coordination.',
    ],
    watchOutFor:
      'If Black hits your queen with Nc6 or Qh4, know where your queen/knight retreat cleanly without losing material.',
    steps: [
      { san: 'e4', title: 'Open the Center', explanation: 'Seizes central space and frees key diagonals.' },
      { san: 'e5', title: 'Equal Stake', explanation: 'Black stands firm on e5.' },
      { san: 'Nf3', title: 'Develop & Attack', explanation: 'Targets e5 right away.' },
      { san: 'Nc6', title: 'Natural Defense', explanation: 'Defends e5 and eyes d4.' },
      { san: 'd4', title: 'The Scotch Strike', explanation: 'Immediately challenges Black’s e5 pawn and cracks open the position!' },
      { san: 'exd4', title: 'Black Accepts', explanation: 'Opening the center is almost mandatory here.' },
      { san: 'Nxd4', title: 'Centralized Knight', explanation: 'Recaptures cleanly with a powerful, active knight right in the heart of the board.' },
      { san: 'Bc5', title: 'Counter-Pressure on d4', explanation: 'Black develops with tempo, attacking your knight.' },
      { san: 'Be3', title: 'Reinforce d4', explanation: 'Defends the knight, develops the bishop, and subtly threatens Nxc6 or c3.' },
    ],
  },
  {
    id: 'vienna-game',
    name: 'Vienna Game',
    eco: 'C25',
    side: 'white',
    difficulty: 'intermediate',
    tagline: 'Flexible setup with deadly kingside f4 ideas.',
    keyIdea:
      'Develop Nc3 before Nf3 so your f-pawn stays unblocked. This unlocks aggressive King’s Gambit-style attacks without the early downside.',
    plans: [
      'Develop Bc4 to hit f7, often followed by d3 and f4.',
      'Against aggressive replies, meet Nxe4 with Qh5 or Qe2.',
      'Keep your bishop eyeing the kingside and castle fast to launch the f-file.',
    ],
    watchOutFor:
      'Watch out for the tricky fork trick ...Nxe4! Know that on 3. Bc4 Nxe4 4. Qh5 Nd6 works better if you keep it solid with d3.',
    steps: [
      { san: 'e4', title: 'Claim Space', explanation: 'Opens lines for your queen and bishop.' },
      { san: 'e5', title: 'Symmetrical Start', explanation: 'Black contests the center.' },
      { san: 'Nc3', title: 'Leave the f-Pawn Free', explanation: 'Solidly guards e4 while keeping f2–f4 wide open for later.' },
      { san: 'Nf6', title: 'Most Common Reply', explanation: 'Black develops naturally and attacks e4.' },
      { san: 'Bc4', title: 'Flexible Attack', explanation: 'Targets f7 and sidesteps slow Ruy Lopez theory.' },
      { san: 'Nc6', title: 'Black Develops', explanation: 'Defends e5 and keeps symmetrical development.' },
      { san: 'd3', title: 'Calm Control', explanation: 'Locks down e4 and frees your dark-squared bishop before deciding on f4.' },
    ],
  },
  {
    id: 'english-opening',
    name: 'English Opening',
    eco: 'A20',
    side: 'white',
    difficulty: 'advanced',
    tagline: 'Control the center from the flank with a fianchetto.',
    keyIdea:
      'Claim d5 right away with c4, then fianchetto your bishop to g2 to rake across the long diagonal — like playing a Sicilian Defense with an extra tempo!',
    plans: [
      'Trade your c-pawn for Black’s central d-pawn to earn a lasting central majority.',
      'Dominate the long h1–a8 diagonal with Bg2.',
      'Target the queenside dark squares and expand with b4 when the time is right.',
    ],
    watchOutFor:
      'Don’t neglect your king safety while maneuvering on the queenside — castle right after Bg2.',
    steps: [
      { san: 'c4', title: 'Flank Control', explanation: 'Clamps down on d5 immediately without committing a central pawn yet.' },
      { san: 'e5', title: 'Reversed Sicilian', explanation: 'Black seizes the center, giving you a Sicilian position with an extra move.' },
      { san: 'Nc3', title: 'Clamp on d5', explanation: 'Adds a second attacker onto the d5 square.' },
      { san: 'Nf6', title: 'Develop Kingside', explanation: 'Black prepares to fight for d5 right away.' },
      { san: 'g3', title: 'Prepare the Fianchetto', explanation: 'Gets ready to station the bishop on g2 firing straight down the long diagonal.' },
      { san: 'd5', title: 'Central Break', explanation: 'Black strikes in the center immediately.' },
      { san: 'cxd5', title: 'Wing Pawn for Center Pawn', explanation: 'The classic positional trade: you gain an extra central pawn.' },
      { san: 'Nxd5', title: 'Black Recaptures', explanation: 'Black centralizes the knight.' },
      { san: 'Bg2', title: 'Long Diagonal Power', explanation: 'Immediately attacks the knight on d5 with a fierce bishop.' },
    ],
  },

  // ─────────────────────────── GAMBITS (WHITE & BLACK) ───────────────────────────
  {
    id: 'alien-gambit',
    name: 'Alien Gambit',
    eco: 'B15',
    side: 'white',
    category: 'gambit',
    difficulty: 'intermediate',
    tagline: 'Sacrifice the knight on f7 to hunt the Caro-Kann king!',
    keyIdea:
      'Against the Caro-Kann, throw your knight straight onto f7 after ...h6! Black’s king loses castling rights and gets dragged into a brutal mating net against Nf3, Ne5+, Bc4, and Qe2.',
    plans: [
      'After Kxf7, develop Nf3 immediately to jump to e5+ with devastating tempo.',
      'Bring Bc4, Qe2/Qd3, and castle fast to flood Black’s exposed king with attackers.',
      'Target the dark squares around f7/g6/e6 — don’t rush trades while Black’s king sits on f7.',
    ],
    watchOutFor:
      'Only fire Nxf7 when Black plays ...h6 — if Black declines with ...e6 or trades wisely, keep attacking with tempo and watch for ...Qd4 forks.',
    steps: [
      { san: 'e4', title: 'Open e4', explanation: 'Takes central space — setting the stage for Black’s Caro-Kann.' },
      { san: 'c6', title: 'Caro-Kann Defense', explanation: 'Black prepares d5 solidly, expecting a calm positional game.' },
      { san: 'd4', title: 'Build the Center', explanation: 'Claims the full center immediately.' },
      { san: 'd5', title: 'Black Challenges e4', explanation: 'Standard Caro-Kann strike against e4.' },
      { san: 'Nc3', title: 'Defend & Develop', explanation: 'Protects e4 actively instead of pushing past it.' },
      { san: 'dxe4', title: 'Black Captures', explanation: 'Black opens the d-file and prepares Nf6.' },
      { san: 'Nxe4', title: 'Central Knight', explanation: 'Recaptures cleanly with a powerful knight aiming at g5 and f6.' },
      { san: 'Nf6', title: 'Classical Setup', explanation: 'Black asks the knight a question — perfect timing to spring the trap.' },
      { san: 'Ng5', title: 'Aim at f7!', explanation: 'Eyes f7 aggressively while daring Black to kick the knight with ...h6.' },
      { san: 'h6', title: 'The Trigger Move', explanation: 'Black tries to shoo the knight away — unleashing the Alien Gambit!' },
      { san: 'Nxf7', title: 'The Alien Sacrifice!!', explanation: 'Boom! Tears open Black’s kingside, forks Q & R, and forces the king out into the open.' },
      { san: 'Kxf7', title: 'Black Accepts', explanation: 'Taking the knight is forced to save the queen and rook.' },
      { san: 'Nf3', title: 'Reload for Ne5+', explanation: 'Brings the second knight rushing into the attack — threatening Ne5+ and Bc4!' },
    ],
  },
  {
    id: 'fried-liver-attack',
    name: 'Fried Liver Attack',
    eco: 'C57',
    side: 'white',
    category: 'gambit',
    difficulty: 'beginner',
    tagline: 'Rip open f7 with Nxf7 and Qf3+ for a crushing attack.',
    keyIdea:
      'Team up Ng5 and Bc4 on Black’s weakest square (f7). When Black carelessly recaptures Nxd5, sacrifice the knight on f7 and haul the king to the center with Qf3+.',
    plans: [
      'Check immediately with Qf3+ to double-attack the king and d5 knight.',
      'Pile Nc3 onto the pinned knight on d5 — Black’s king gets overwhelmed.',
      'Castle fast and swing Re1 to finish the exposed king.',
    ],
    watchOutFor:
      'Stronger players answer 4. Ng5 with 4... d5 5. exd5 Na5! (avoiding Nxd5) — then retreat 6. Bb5+ and keep an extra pawn.',
    steps: [
      { san: 'e4', title: 'Open e4', explanation: 'Takes space and opens diagonals.' },
      { san: 'e5', title: 'Open Game', explanation: 'Black mirrors in the center.' },
      { san: 'Nf3', title: 'Attack e5', explanation: 'Develops with tempo on e5.' },
      { san: 'Nc6', title: 'Defend e5', explanation: 'Natural response protecting e5.' },
      { san: 'Bc4', title: 'Target f7', explanation: 'Sets up the Italian diagonal aimed straight at f7.' },
      { san: 'Nf6', title: 'Two Knights Defense', explanation: 'Black counterattacks e4, allowing your tactical assault.' },
      { san: 'Ng5', title: 'Double Attack on f7', explanation: 'Knight and bishop gang up on f7 — threatening Nxf7 fork!' },
      { san: 'd5', title: 'Black Blocks', explanation: 'The only practical way to shut the diagonal.' },
      { san: 'exd5', title: 'Open the File', explanation: 'Captures the pawn and attacks the knight on c6.' },
      { san: 'Nxd5', title: 'The Blunder!', explanation: 'Looks natural, but it walks straight into the Fried Liver sacrifice!' },
      { san: 'Nxf7', title: 'Fried Liver!!', explanation: 'Smashes f7, forking queen and rook — Black must take with the king.' },
      { san: 'Kxf7', title: 'King Dragged Out', explanation: 'Black’s king is now completely exposed.' },
      { san: 'Qf3+', title: 'Fork & Attack!', explanation: 'Checks the king while piling onto the pinned knight on d5.' },
    ],
  },
  {
    id: 'evans-gambit',
    name: 'Evans Gambit',
    eco: 'C51',
    side: 'white',
    category: 'gambit',
    difficulty: 'intermediate',
    tagline: 'Offer the b-pawn to flood the center with unstoppable tempo.',
    keyIdea:
      'Deflect Black’s active bishop from c5 with b4, then immediately crash through with c3 and d4. You gain massive central dominance and open attacking lines toward f7.',
    plans: [
      'Build a booming e4 + d4 center while hitting the bishop twice.',
      'Play Qb3 to double up on f7 alongside your Bc4 bishop.',
      'Castle rapidly and keep Black cramped with zero breathing room.',
    ],
    watchOutFor:
      'If Black declines with ...Bb6, smoothly push a4–a5 to keep harassing the bishop and grabbing space.',
    steps: [
      { san: 'e4', title: 'Claim Space', explanation: 'Classic central start.' },
      { san: 'e5', title: 'Equal Center', explanation: 'Black mirrors cleanly.' },
      { san: 'Nf3', title: 'Attack e5', explanation: 'Develops with tempo.' },
      { san: 'Nc6', title: 'Defend e5', explanation: 'Natural defense.' },
      { san: 'Bc4', title: 'Italian Setup', explanation: 'Aims at f7.' },
      { san: 'Bc5', title: 'Giuoco Piano', explanation: 'Black develops actively — inviting the Evans Gambit!' },
      { san: 'b4', title: 'The Evans Gambit!', explanation: 'Offers a wing pawn to lure Black’s bishop off its golden square.' },
      { san: 'Bxb4', title: 'Black Accepts', explanation: 'Takes the pawn — now you strike with massive tempo!' },
      { san: 'c3', title: 'Tempo on the Bishop', explanation: 'Hits the bishop while preparing a crushing d4 center.' },
      { san: 'Ba5', title: 'Bishop Retreats', explanation: 'Steps back while pinning c3 softly.' },
      { san: 'd4', title: 'Dominate the Center', explanation: 'Opens lines everywhere while Black’s king is still stuck in the middle.' },
    ],
  },
  {
    id: 'kings-gambit',
    name: "King's Gambit",
    eco: 'C30',
    side: 'white',
    category: 'gambit',
    difficulty: 'intermediate',
    tagline: 'Crack open the f-file on move 2 for fearless attacks.',
    keyIdea:
      'Challenge Black’s e5 pawn immediately with f4. Even though your king diagonal opens briefly, you seize rapid development, a crushing center, and a laser f-file rook after castling.',
    plans: [
      'Develop Nf3 and Bc4 fast to target f7 along the freshly opened f-file.',
      'Build d4 to take total control of the center after recapturing on f4.',
      'Castle kingside to unleash your rook straight at Black’s f7 square.',
    ],
    watchOutFor:
      'Always watch out for ...Qh4+! Playing 3. Nf3 shuts the h4 diagonal immediately so Black cannot check safely.',
    steps: [
      { san: 'e4', title: 'Open e4', explanation: 'Starts fast open play.' },
      { san: 'e5', title: 'Black Mirrors', explanation: 'Classical reply.' },
      { san: 'f4', title: 'The King’s Gambit!', explanation: 'Immediately challenges e5 and prepares to blast open the f-file.' },
      { san: 'exf4', title: 'Gambit Accepted', explanation: 'Black grabs the pawn but leaves the center wide open.' },
      { san: 'Nf3', title: 'Stop Qh4+', explanation: 'Develops cleanly and guards h4 against Black’s sneaky queen check.' },
      { san: 'g5', title: 'Black Clings to f4', explanation: 'Defends the extra pawn aggressively at the cost of weakening the kingside.' },
      { san: 'Bc4', title: 'Target f7!', explanation: 'Develops straight at f7, getting ready to castle into a blistering attack.' },
    ],
  },
  {
    id: 'smith-morra-gambit',
    name: 'Smith-Morra Gambit',
    eco: 'B21',
    side: 'white',
    category: 'gambit',
    difficulty: 'intermediate',
    tagline: 'Blast open the Sicilian with pure lead in development.',
    keyIdea:
      'Skip mountains of Sicilian theory by sacrificing one pawn on c3. Every single piece develops cleanly onto aggressive squares (Nf3, Bc4, O-O, Qe2, Rd1) pointing straight at Black’s king.',
    plans: [
      'Station your bishops on c4 and f4/g5, rooks on c1 and d1.',
      'Look for tactical sacrifices on d5 or f7 once Black falls behind in castling.',
      'Keep the tempo high — don’t trade queens unless you regain the pawn with advantage.',
    ],
    watchOutFor:
      'Avoid pushing e5 recklessly before your king is castled and rooks are connected.',
    steps: [
      { san: 'e4', title: 'Open e4', explanation: 'Seizes central space.' },
      { san: 'c5', title: 'Sicilian Defense', explanation: 'Black plays sharply against e4.' },
      { san: 'd4', title: 'Challenge Immediately', explanation: 'Opens the d-file right away.' },
      { san: 'cxd4', title: 'Black Takes', explanation: 'Normal Sicilian exchange.' },
      { san: 'c3', title: 'The Morra Offer!', explanation: 'Offers a second pawn to recapture with your knight at lightning speed.' },
      { san: 'dxc3', title: 'Black Accepts', explanation: 'Black takes the bait and gets greedy.' },
      { san: 'Nxc3', title: 'Huge Development Lead', explanation: 'Develops with control of d5 while preparing Nf3, Bc4, and O-O.' },
    ],
  },
  {
    id: 'danish-gambit',
    name: 'Danish Gambit',
    eco: 'C21',
    side: 'white',
    category: 'gambit',
    difficulty: 'beginner',
    tagline: 'Sacrifice two pawns to turn both bishops into laser beams!',
    keyIdea:
      'Give up both the c3 and b2 pawns so Bc4 and Bb2 rake side-by-side straight toward Black’s kingside. Black must defend accurately or get mated in under 15 moves.',
    plans: [
      'Keep both bishops active pointing at g7 and f7.',
      'Bring Nf3 and Nc3 out quickly, then castle and double on the central files.',
      'Attack relentlessly before Black consolidates the extra pawns.',
    ],
    watchOutFor:
      'If Black returns a pawn with ...d5, recapture cleanly and stay active instead of getting dragged into a dull endgame.',
    steps: [
      { san: 'e4', title: 'Open e4', explanation: 'Starts open piece play.' },
      { san: 'e5', title: 'Open Reply', explanation: 'Black mirrors cleanly.' },
      { san: 'd4', title: 'Center Strike', explanation: 'Immediately opens lines.' },
      { san: 'exd4', title: 'Black Captures', explanation: 'Nearly forced.' },
      { san: 'c3', title: 'First Pawn Offered', explanation: 'Invites Black to open even more lines for your bishops.' },
      { san: 'dxc3', title: 'Takes Pawn #1', explanation: 'Black dives in deeper.' },
      { san: 'Bc4', title: 'Laser Bishop #1', explanation: 'Ignores c3 to aim directly at f7!' },
      { san: 'cxb2', title: 'Takes Pawn #2', explanation: 'Greed unlocks your second monster bishop!' },
      { san: 'Bxb2', title: 'Twin Laser Bishops!', explanation: 'Both bishops fire straight at Black’s kingside with zero resistance.' },
    ],
  },
  {
    id: 'stafford-gambit',
    name: 'Stafford Gambit',
    eco: 'C42',
    side: 'black',
    category: 'gambit',
    difficulty: 'intermediate',
    tagline: 'Explosive, trappy gambit against the Petrov Defense.',
    keyIdea:
      'Sacrifice a pawn on e5 to open BOTH bishops and your queen in one move. White’s king quickly falls into deadly pins, back-rank threats, and mating traps around f2 and h2.',
    plans: [
      'Develop Bc5, Ng4, and Qh4/Qd6 rapidly toward White’s f2 and h2 squares.',
      'Meet casual moves like d3 or Be2 with sharp ...h5 / ...Ng4 sacrifices.',
      'Keep maximum piece pressure — every tempo counts!',
    ],
    watchOutFor:
      'Against calm accurate play (like 5. d3 or 5. f3), stay creative and play for piece activity rather than hoping for a one-move trick.',
    steps: [
      { san: 'e4', title: 'White Opens e4', explanation: 'Most common move.' },
      { san: 'e5', title: 'Mirror e5', explanation: 'Sets up the Petrov trap.' },
      { san: 'Nf3', title: 'White Hits e5', explanation: 'Standard attack on e5.' },
      { san: 'Nf6', title: 'Petrov Defense', explanation: 'Counterattacks e4 right away.' },
      { san: 'Nxe5', title: 'White Grabs e5', explanation: 'The most natural reply — stepping right into the Stafford!' },
      { san: 'Nc6', title: 'The Stafford Gambit!', explanation: 'Ignores e4 to develop fast and offer the pawn back!' },
      { san: 'Nxc6', title: 'White Takes', explanation: 'Looks like a clean pawn win.' },
      { san: 'dxc6', title: 'Unleash Everything!', explanation: 'Opens both your light-squared bishop AND your queen diagonal instantly!' },
    ],
  },
  {
    id: 'englund-gambit',
    name: 'Englund Gambit',
    eco: 'A40',
    side: 'black',
    category: 'gambit',
    difficulty: 'beginner',
    tagline: 'A cheeky trap against 1. d4 that forks king and bishop!',
    keyIdea:
      'Shock 1. d4 players with 1... e5! After dxe5 Nc6, target e5 with Qe7 and spring the famous ...Qb4+ fork hitting the king, b2 pawn, and f4 bishop at once.',
    plans: [
      'Press e5 right away with Nc6 and Qe7.',
      'Look for ...Qb4+ double attacks whenever White plays Bf4.',
      'Even after trades, keep your pieces super active on the dark squares.',
    ],
    watchOutFor:
      'Don’t get caught if White plays 4. Qd2 defending b2 — know that after 4... Qxb2 5. Qc3 Bb4 pins the queen!',
    steps: [
      { san: 'd4', title: 'White Plays d4', explanation: 'Typical calm queenside opening.' },
      { san: 'e5', title: 'The Englund Gambit!', explanation: 'Immediately throws White off-balance with a sharp pawn sacrifice.' },
      { san: 'dxe5', title: 'White Accepts', explanation: 'Nearly everyone captures the free pawn.' },
      { san: 'Nc6', title: 'Hit e5', explanation: 'Develops fast and targets the pawn right away.' },
      { san: 'Nf3', title: 'White Defends', explanation: 'Natural developing move guarding e5.' },
      { san: 'Qe7', title: 'Double Attack on e5', explanation: 'Eyes e5 AND prepares the sneaky Qb4+ check!' },
      { san: 'Bf4', title: 'The Bait!', explanation: 'Looks super solid — defending e5 with the bishop.' },
      { san: 'Qb4+', title: 'Triple Fork!!', explanation: 'Checks the king while attacking BOTH the f4 bishop and the b2 pawn!' },
    ],
  },
  {
    id: 'budapest-gambit',
    name: 'Budapest Gambit',
    eco: 'A52',
    side: 'black',
    category: 'gambit',
    difficulty: 'intermediate',
    tagline: 'Rip up 1. d4 with fierce knight and bishop activity.',
    keyIdea:
      'Strike d4 with ...e5 on move 2! After dxe5 Ng4, Black piles Nc6 and Bb4+ onto e5 and White’s king, reclaiming the pawn with super active pieces and tricky tactics.',
    plans: [
      'Win back e5 naturally while developing Nc6, Bc5/Bb4+, and Qe7.',
      'Watch for smothered-mate motifs with ...Nd3# if White missteps on the e-file!',
      'Keep dynamic pressure against White’s d4/e4 dark squares.',
    ],
    watchOutFor:
      'Watch out for White ignoring the pawn with 4. e4 — recapture ...Nxe5 smoothly and transition to an active game.',
    steps: [
      { san: 'd4', title: 'White Plays d4', explanation: 'Standard opening move.' },
      { san: 'Nf6', title: 'Flexible Defense', explanation: 'Stops e4 and keeps options open.' },
      { san: 'c4', title: 'White Expands', explanation: 'Classic Queen’s Gambit-style move.' },
      { san: 'e5', title: 'The Budapest!', explanation: 'Directly attacks White’s center and disrupts their cozy plan.' },
      { san: 'dxe5', title: 'White Takes', explanation: 'Accepting the gambit is the main test.' },
      { san: 'Ng4', title: 'Hunt e5', explanation: 'Jumps forward immediately to win the pawn back with active threats.' },
      { san: 'Bf4', title: 'Defend e5', explanation: 'White tries to cling onto the extra pawn.' },
      { san: 'Nc6', title: 'Add Attacker #2', explanation: 'Brings out another piece aimed right at e5.' },
      { san: 'Nf3', title: 'Defend e5 Again', explanation: 'White commits another piece to holding e5.' },
      { san: 'Bb4+', title: 'Active Check!', explanation: 'Develops with tempo, getting ready to castle and pile up on e5!' },
    ],
  },
  {
    id: 'benko-gambit',
    name: 'Benko Gambit',
    eco: 'A57',
    side: 'black',
    category: 'gambit',
    difficulty: 'advanced',
    tagline: 'Positional pawn sacrifice for lifelong queenside pressure.',
    keyIdea:
      'Instead of going for a quick mate, give up a pawn permanently on b5 to rip open BOTH the a- and b-files. Even into the endgame, Black’s rooks and Bg7 torture White’s queenside.',
    plans: [
      'Recapture on a6 with the bishop, castle fast, and swing Ra8/Rf8-b8 onto the open files.',
      'Combine Bg7 long-diagonal fire with knights jumping to e5/c4/d3.',
      'Torture White’s backward a2 and b2 pawns for the rest of the game.',
    ],
    watchOutFor:
      'Avoid trading off your Bg7 bishop carelessly — it is the heartbeat of the entire queenside attack.',
    steps: [
      { san: 'd4', title: 'White Plays d4', explanation: 'Solid central start.' },
      { san: 'Nf6', title: 'Develop Actively', explanation: 'Flexible Indian defense.' },
      { san: 'c4', title: 'White Claims c4', explanation: 'Standard space grab.' },
      { san: 'c5', title: 'Challenge d4', explanation: 'Invites d5 to open the dark-squared diagonal.' },
      { san: 'd5', title: 'Space Grab', explanation: 'White advances past c5.' },
      { san: 'b5', title: 'The Benko Gambit!', explanation: 'Offers a pawn to crack open the entire queenside.' },
      { san: 'cxb5', title: 'White Captures', explanation: 'Now follow up immediately with ...a6!' },
      { san: 'a6', title: 'Tear Open the Files', explanation: 'Whether White takes or declines, Black gets raging open files.' },
      { san: 'bxa6', title: 'White Accepts', explanation: 'Completes the positional sacrifice.' },
      { san: 'Bxa6', title: 'Long-Term Pressure', explanation: 'Prevents easy castling on the white side and aims straight across the board.' },
    ],
  },

  // ─────────────────────────── BLACK OPENINGS ───────────────────────────
  {
    id: 'caro-kann',
    name: 'Caro-Kann Defense',
    eco: 'B12',
    side: 'black',
    difficulty: 'beginner',
    tagline: 'Ultra-solid answer to 1. e4 with an active bishop.',
    keyIdea:
      'Prepare d5 with c6 so you can recapture with a pawn AND develop your light-squared bishop OUTSIDE the pawn chain before playing e6.',
    plans: [
      'Put your light-squared bishop on f5 or g4 before closing with e6.',
      'Challenge White’s center cleanly with the thematic c5 pawn break.',
      'Trade down toward favorable, rock-solid endgames with a healthy pawn structure.',
    ],
    watchOutFor:
      'In the Advance line (3. e5), don’t forget to push c5 early or White’s space advantage will squeeze you.',
    steps: [
      { san: 'e4', title: 'White Takes e4', explanation: 'The most popular opening move for White.' },
      { san: 'c6', title: 'Prepare d5', explanation: 'Supports a central strike on d5 without blocking your c8 bishop!' },
      { san: 'd4', title: 'White Builds a Center', explanation: 'White claims both central squares.' },
      { san: 'd5', title: 'Challenge e4', explanation: 'Immediately attacks White’s e4 pawn.' },
      { san: 'e5', title: 'Advance Variation', explanation: 'White gains space and keeps the center closed.' },
      { san: 'Bf5', title: 'Free the Bishop!', explanation: 'The golden Caro-Kann move — develops your “problem” bishop before playing e6.' },
      { san: 'Nf3', title: 'White Develops', explanation: 'White brings out the knight toward the center.' },
      { san: 'e6', title: 'Solidify the Chain', explanation: 'Locks down the light squares safely with no trapped pieces.' },
      { san: 'Be2', title: 'Preparing to Castle', explanation: 'White prepares O-O calmly.' },
      { san: 'c5', title: 'Strike at d4', explanation: 'The thematic counter-punch undermining White’s pawn chain!' },
    ],
  },
  {
    id: 'french-defense',
    name: 'French Defense',
    eco: 'C00',
    side: 'black',
    difficulty: 'beginner',
    tagline: 'Sturdy pawn chain designed to dismantle White’s center.',
    keyIdea:
      'Accept a slightly cramped start in exchange for a rock-solid d5 outpost and relentless counter-pressure against White’s d4 base with c5 and Nc6.',
    plans: [
      'Pile up pressure on White’s d4 pawn using c5, Nc6, and Qb6.',
      'Look for the freeing f6 break later to attack e5.',
      'Keep calm while developing the kingside and trade off your passive light-squared bishop if offered.',
    ],
    watchOutFor:
      'Avoid shutting your c8 bishop in permanently — maneuver it out via d7–b5 or open the position with f6/c5.',
    steps: [
      { san: 'e4', title: 'White Opens e4', explanation: 'Standard opening control of d5 and f5.' },
      { san: 'e6', title: 'Solid Prep', explanation: 'Prepares to strike d5 solidly while protecting f7.' },
      { san: 'd4', title: 'Full Center', explanation: 'White takes the ideal pair of central pawns.' },
      { san: 'd5', title: 'Hit e4', explanation: 'Immediately challenges White’s pawn center.' },
      { san: 'Nc3', title: 'Classical French', explanation: 'White defends e4 with a natural developing move.' },
      { san: 'Nf6', title: 'Attack e4 Again', explanation: 'Develops actively and forces White to make a decision about e4.' },
      { san: 'e5', title: 'White Pushes Forward', explanation: 'Gains space and kicks the knight.' },
      { san: 'Nfd7', title: 'Eyeing c5 and f6', explanation: 'The knight isn’t retreating passively — it immediately supports the c5 break!' },
      { san: 'f4', title: 'White Supports e5', explanation: 'Reinforces the chain aggressively.' },
      { san: 'c5', title: 'Attack the Base', explanation: 'Hits White’s d4 pawn right at the root of the pawn chain!' },
    ],
  },
  {
    id: 'scandinavian-defense',
    name: 'Scandinavian Defense',
    eco: 'B01',
    side: 'black',
    difficulty: 'beginner',
    tagline: 'Simple, direct, and disrupts White’s plan on move 1.',
    keyIdea:
      'Throw d5 straight at White’s e4 pawn right away. You drag the game into your own clean, easy-to-understand setup with almost zero traps.',
    plans: [
      'Tuck the queen safely on a5 and reinforce the center with c6, Nf6, and Bf5/Bg4.',
      'Castle fast (often kingside, sometimes queenside) and connect your rooks.',
      'Play cleanly against White’s isolated or overextended pawns.',
    ],
    watchOutFor:
      'Don’t let your queen get trapped chasing pawns — always keep c6 or d8 available as a safe escape.',
    steps: [
      { san: 'e4', title: 'White Plays e4', explanation: 'Most common opening move.' },
      { san: 'd5', title: 'Direct Challenge', explanation: 'Immediately fights for the center and forces a concrete reply.' },
      { san: 'exd5', title: 'White Captures', explanation: 'Nearly always White’s best response.' },
      { san: 'Qxd5', title: 'Central Recapture', explanation: 'Reclaims the pawn right away with your queen.' },
      { san: 'Nc3', title: 'Tempo on the Queen', explanation: 'White develops with an attack on your queen.' },
      { san: 'Qa5', title: 'The Safe Haven', explanation: 'Steps cleanly out of attack while keeping pressure down the a5–e1 diagonal.' },
      { san: 'd4', title: 'White Claims d4', explanation: 'Grabs central space.' },
      { san: 'Nf6', title: 'Develop Kingside', explanation: 'Controls e4 and prepares to develop the bishop.' },
      { san: 'Nf3', title: 'Natural Development', explanation: 'White develops smoothly.' },
      { san: 'c6', title: 'Solid Fortress', explanation: 'Gives your queen a safe retreat to c7 and blunts White’s minor pieces.' },
    ],
  },
  {
    id: 'queens-gambit-declined',
    name: "Queen's Gambit Declined",
    eco: 'D37',
    side: 'black',
    difficulty: 'beginner',
    tagline: 'Classical rock-solid answer to 1. d4.',
    keyIdea:
      'Hold your d5 outpost firmly with e6 and Nf6, castle safely, and strike back calmly with the freeing c5 or e5 pawn break once developed.',
    plans: [
      'Complete kingside development (Be7, O-O) before fighting on the queenside.',
      'Prepare the freeing c5 break (or e5) to activate your light-squared bishop.',
      'Enjoy a super tough defensive structure that frustrates impatient attackers.',
    ],
    watchOutFor:
      'Don’t delay castling too long — unpin quickly with Be7 and O-O before going after pawns.',
    steps: [
      { san: 'd4', title: 'White Plays d4', explanation: 'Popular strategic first move.' },
      { san: 'd5', title: 'Hold the Center', explanation: 'Claims an equal share of the center.' },
      { san: 'c4', title: 'Queen’s Gambit', explanation: 'White challenges your d5 pawn from the side.' },
      { san: 'e6', title: 'Decline Solidly', explanation: 'Reinforces d5 cleanly while keeping a tight grip on the center.' },
      { san: 'Nc3', title: 'Pressure Increases', explanation: 'White builds pressure on d5.' },
      { san: 'Nf6', title: 'Classical Defense', explanation: 'Develops naturally and guards d5 and e4.' },
      { san: 'Nf3', title: 'Flexible Knight', explanation: 'White continues smooth development.' },
      { san: 'Be7', title: 'Ready to Castle', explanation: 'Prepares O-O and keeps your position ultra-compact and safe.' },
      { san: 'Bf4', title: 'Active Bishop', explanation: 'White develops outside the chain.' },
      { san: 'O-O', title: 'King Safely Tucked', explanation: 'Secures the king before pushing c5 or Nbd7.' },
    ],
  },
  {
    id: 'sicilian-defense',
    name: 'Sicilian Defense',
    eco: 'B20',
    side: 'black',
    difficulty: 'intermediate',
    tagline: 'Sharpest fighting weapon against 1. e4.',
    keyIdea:
      'Fight asymmetrically! Instead of copying White’s e5, stop d4 with a flank pawn (c5), trade it for White’s central d-pawn, and unleash fierce counter-play down the half-open c-file.',
    plans: [
      'Use the half-open c-file for your rook and queen.',
      'Keep White honest with the thematic d5 break or a queenside pawn storm (a6 + b5).',
      'Thrive in rich, unbalanced middlegames where both sides play for the win.',
    ],
    watchOutFor:
      'Never leave your king stuck in the center too long — castle promptly or White’s lead in development hurts.',
    steps: [
      { san: 'e4', title: 'White Opens e4', explanation: 'Classical first move.' },
      { san: 'c5', title: 'The Sicilian', explanation: 'Asymmetrically clamps down on d4 without creating a mirror image.' },
      { san: 'Nf3', title: 'Open Sicilian Prep', explanation: 'White prepares to break in the center with d4.' },
      { san: 'd6', title: 'Control e5', explanation: 'Prevents e5 and keeps lines flexible for Nf6 and Bg4/Be6.' },
      { san: 'd4', title: 'Open the Center', explanation: 'White challenges your c5 pawn immediately.' },
      { san: 'cxd4', title: 'Key Positional Trade', explanation: 'You swap a flank pawn for White’s center pawn and open the c-file!' },
      { san: 'Nxd4', title: 'White Recaptures', explanation: 'White centralizes the knight with space.' },
      { san: 'Nf6', title: 'Counterattack e4', explanation: 'Develops with tempo right onto White’s e4 pawn.' },
      { san: 'Nc3', title: 'White Defends e4', explanation: 'Develops the knight naturally.' },
      { san: 'a6', title: 'Najdorf Setup', explanation: 'Prevents Bb5/Nb5 jumps and prepares a sharp queenside expansion with b5!' },
    ],
  },
  {
    id: 'kings-indian-defense',
    name: "King's Indian Defense",
    eco: 'E62',
    side: 'black',
    difficulty: 'intermediate',
    tagline: 'Invite White’s center forward, then blow it up.',
    keyIdea:
      'A bold hypermodern counter-attack: let White build a big center while you fianchetto and castle, then launch a ferocious kingside pawn storm with e5 and f5.',
    plans: [
      'Strike the center with e5 (or c5) once castled.',
      'In locked centers, push f5 → f4 → g5 → h5 straight at White’s king.',
      'Keep your fianchettoed dark-squared bishop alive as your monster attacker.',
    ],
    watchOutFor:
      'Move fast once the center locks — White races on the queenside while you attack the kingside!',
    steps: [
      { san: 'd4', title: 'White Takes d4', explanation: 'Starts grabbing central space.' },
      { san: 'Nf6', title: 'Flexible Knight', explanation: 'Stops an immediate e4 without locking any pawns.' },
      { san: 'c4', title: 'White Expands', explanation: 'Classic queenside space grab.' },
      { san: 'g6', title: 'Hypermodern Fianchetto', explanation: 'Prepares to unleash the dark-squared bishop straight across the center.' },
      { san: 'Nc3', title: 'Preparing e4', explanation: 'White looks to build a massive pawn center.' },
      { san: 'Bg7', title: 'Monster Bishop', explanation: 'Fires down the h8–a1 diagonal from safety.' },
      { san: 'Nf3', title: 'Solid Development', explanation: 'White brings out the kingside knight.' },
      { san: 'O-O', title: 'Safe King First', explanation: 'Castle in just 4 moves before launching your counter-strike!' },
      { san: 'g3', title: 'Fianchetto Variation', explanation: 'White mirrors with a solid kingside fianchetto.' },
      { san: 'd6', title: 'Prepare e5', explanation: 'Controls e5 and opens the c8 bishop before challenging White’s center.' },
    ],
  },
  {
    id: 'slav-defense',
    name: 'Slav Defense',
    eco: 'D11',
    side: 'black',
    difficulty: 'intermediate',
    tagline: 'Solid as a rock while keeping your c8 bishop free.',
    keyIdea:
      'Defend d5 with c6 instead of e6 so your light-squared bishop can stride out to f5 or g4 with total freedom — fixing the classic QGD headache.',
    plans: [
      'Capture dxc4 when timed well and bring the bishop out to f5.',
      'Play e6 only AFTER Bf5 so nothing gets stuck behind your pawns.',
      'Stay rock-solid and exploit any overextension on the queenside.',
    ],
    watchOutFor:
      'Don’t cling blindly to the c4 pawn with b5 unless you know the sharp tactics — solid development wins.',
    steps: [
      { san: 'd4', title: 'White Plays d4', explanation: 'Claims central space.' },
      { san: 'd5', title: 'Equal Claim', explanation: 'Stakes out d5 right away.' },
      { san: 'c4', title: 'Queen’s Gambit', explanation: 'White presses d5 from the side.' },
      { san: 'c6', title: 'The Slav Idea', explanation: 'Defends d5 solidly while keeping your c8 bishop completely unblocked!' },
      { san: 'Nf3', title: 'Calm Development', explanation: 'White develops before committing.' },
      { san: 'Nf6', title: 'Reinforce the Center', explanation: 'Guards d5 and stops e4.' },
      { san: 'Nc3', title: 'Pressure on d5', explanation: 'White adds another piece attacking the center.' },
      { san: 'dxc4', title: 'Timed Capture', explanation: 'Opens the c8–h3 diagonal right before White can play e3 smoothly.' },
      { san: 'a4', title: 'Stop b5', explanation: 'White prevents you from holding c4 easily with b5.' },
      { san: 'Bf5', title: 'Free Bishop!', explanation: 'Mission accomplished — your light-squared bishop controls e4 from an active square.' },
    ],
  },
];

export const OPENING_LESSONS: OpeningLesson[] = [
  ...CORE_OPENING_LESSONS,
  ...EXTRA_OPENING_LESSONS,
];

export const TOTAL_OPENING_CHALLENGES = OPENING_LESSONS.length * CHALLENGES_PER_OPENING;

const resolvedCache = new Map<string, ResolvedOpeningStep[]>();

/** Resolves all SAN moves of an opening lesson to FEN/UCI data via chess-core. */
export function resolveOpeningSteps(lesson: OpeningLesson): ResolvedOpeningStep[] {
  const cached = resolvedCache.get(lesson.id);
  if (cached) return cached;

  const resolved: ResolvedOpeningStep[] = [];
  let fen = getStartingFen();

  for (let i = 0; i < lesson.steps.length; i++) {
    const step = lesson.steps[i]!;
    const color: Color = fen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
    // Match exact SAN by probing legal moves with applyMoveToFen via chess-core?
    // Try every legal dest square quickly? Better: compute via helper matching SAN cleanly.
    const found = findMoveForSan(fen, step.san);
    if (!found) break;
    resolved.push({
      ...step,
      ply: i + 1,
      uci: found.uci,
      from: found.from,
      to: found.to,
      color,
      fenBefore: fen,
      fenAfter: found.fenAfter,
      isCapture: found.isCapture,
      isCheck: found.isCheck,
      isCastle: step.san.startsWith('O-O'),
    });
    fen = found.fenAfter;
  }

  resolvedCache.set(lesson.id, resolved);
  return resolved;
}

function findMoveForSan(
  fen: string,
  targetSan: string
): { uci: string; from: string; to: string; fenAfter: string; isCapture: boolean; isCheck: boolean } | null {
  const normalize = (s: string) => s.replace(/[+#!?]+$/g, '');
  const cleanTarget = normalize(targetSan);
  const dests = getLegalDests(fen);

  for (const [from, targets] of dests.entries()) {
    for (const to of targets) {
      const res = applyMoveToFen(fen, from, to);
      if (res && normalize(res.san) === cleanTarget) {
        return {
          uci: res.uci,
          from,
          to,
          fenAfter: res.fen,
          isCapture: res.isCapture,
          isCheck: res.isCheck,
        };
      }
    }
  }
  return null;
}

export function loadCompletedOpenings(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(OPENING_PROGRESS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

export function markOpeningCompleted(openingId: string): Set<string> {
  const next = loadCompletedOpenings();
  next.add(openingId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(OPENING_PROGRESS_KEY, JSON.stringify([...next]));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

// ─────────────────────────── OPENING CHALLENGES ───────────────────────────

const CHALLENGE_PROGRESS_KEY = 'pb_opening_challenges_v1';

/**
 * Handcrafted real-game scenario challenges for all 50 openings & gambits (100 total).
 * Combined with 8 Stockfish-verified real-game puzzles per opening = 500 total challenges.
 */
const CORE_CHALLENGE_SPECS: Record<string, [ChallengeSpec, ChallengeSpec]> = {
  'italian-game': [
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Be7', 'd4', 'exd4', 'c3', 'dxc3', 'Qd5'],
      tag: 'Mate Threat',
      title: 'Punish the Greedy Pawn',
      situation:
        'Black accepted your c-pawn on c3 while keeping their bishop passively on e7 and their king still stuck on e8. Their f7 square is only guarded by the king right now.',
      prompt: 'Create an unstoppable double threat against f7 and the open board!',
      hint: 'Team up your queen with the c4 bishop along the a2–g8 diagonal.',
      explanation:
        'Qd5 threatens Qxf7# immediately! Black is forced into an awkward defense like Nh6 (ruining their kingside structure after Bxh6) while falling badly behind.',
      followUp: '6... Nh6 7. Bxh6 O-O 8. Bxg7 Kxg7',
      avoid: 'Passive recapture 6. Nxc3 lets Black catch up easily with Nf6 and O-O.',
    },
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+', 'Nc3', 'Nxe4', 'O-O'],
      tag: 'King Safety',
      title: 'Sacrifice for the Open e-File',
      situation:
        'Black just grabbed your e4 pawn with ...Nxe4, attacking your pinned c3 knight. Capturing back right away isn’t possible while the bishop checks down the diagonal.',
      prompt: 'Prioritize king safety and turn the open e-file into a nightmare for Black!',
      hint: 'Ignore e4 for one tempo — get your king safe and ready a rook for the e-file.',
      explanation:
        'Castling calmly prepares Re1 to pin Black’s knight straight to their uncastled king on e8. After Nxc3 bxc3 Bxc3, Qb3/Ba3 unleashes crushing tactical pressure.',
      followUp: '8... Nxc3 9. bxc3 Bxc3 10. Qb3 d5 11. Qxc3',
      avoid: 'Trading bishops with Bd2? immediately surrenders your attack and drops a clean pawn.',
    },
  ],
  'london-system': [
    {
      line: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3', 'Nc6', 'Nd2', 'Bf5', 'Qb3'],
      tag: 'Queenside Target',
      title: 'Exploit the Missing Bishop',
      situation:
        'Black developed their light-squared bishop actively to f5 — which looks natural, except nobody is left watching the b7 square on the queenside.',
      prompt: 'Swing out immediately to hit b7 and force Black into awkward concessions!',
      hint: 'Move your queen to an active square attacking b7 along the b-file.',
      explanation:
        'Qb3 attacks b7 directly! Black has to defend awkwardly with Qb6, Qc8, or b6 — disrupting their coordination and often letting White grab the initiative with dxc5 or Bb5.',
      followUp: '6... Qb6 7. dxc5 Qxb3 8. axb3 e5 9. Bg3 Bxc5',
      avoid: 'Playing Ngf3 automatically lets Black keep developing smoothly without answering b7.',
    },
    {
      line: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'Bd6', 'Bg3'],
      tag: 'Positional Edge',
      title: 'Turn a Trade into an Attack',
      situation:
        'Black offered a dark-squared bishop trade with ...Bd6 to relieve your grip on the e5 outpost. Taking first helps Black activate their queen.',
      prompt: 'Keep the tension so recapturing opens a deadly file for your rook!',
      hint: 'Drop your bishop back one square rather than trading on d6.',
      explanation:
        'Bg3 forces Black to make the choice. If Black trades Bxg3, hxg3 opens the h-file straight toward Black’s castled king while your rook still sits safely on h1!',
      followUp: '5... Bxg3 6. hxg3 O-O 7. Bd3',
      avoid: 'Taking Bxd6 Qxd6 gives Black easy queen centralization and zero h-file problems.',
    },
  ],
  'queens-gambit': [
    {
      line: ['d4', 'd5', 'c4', 'dxc4', 'e3', 'b5', 'a4', 'c6', 'axb5', 'cxb5', 'Qf3'],
      tag: 'Tactical Trap',
      title: 'Punish Clinging to c4!',
      situation:
        'Black tried to defend the gambit pawn at all costs with ...b5 and recaptured ...cxb5 after your a4 break. Look at the completely exposed h1–a8 diagonal!',
      prompt: 'Black’s a8 rook is wide open — win heavy material right now!',
      hint: 'Slide your queen onto the long diagonal targeting the undefended rook on a8.',
      explanation:
        'Qf3! stares straight at the trapped rook on a8. Black cannot save both the rook and the b8 knight without giving up a piece (after Nc6 Qxc6+ Bd7).',
      followUp: '6... Nc6 7. Qxc6+ Bd7 8. Qf3',
      avoid: 'Closing the queenside or developing casually lets Black keep the extra pawn comfortably.',
    },
    {
      line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3', 'Nbd7', 'Rc1'],
      tag: 'Central Squeeze',
      title: 'Line Up on the Half-Open File',
      situation:
        'Black chose the solid Queen’s Gambit Declined setup and castled early. Your kingside pieces are ready, and the c-file will soon crack open.',
      prompt: 'Put your rook on its best long-term square to squeeze Black’s c-pawn and queen!',
      hint: 'Bring your queenside rook one square inward toward the c-file.',
      explanation:
        'Rc1 mirrors Black’s future c5 break and x-rays c7/c8 down the c-file. Combined with Bd3 and cxd5, White gets lasting pressure throughout the middlegame.',
      followUp: '7... c6 8. Bd3 dxc4 9. Bxc4 Nd5',
      avoid: 'Rushing c5 prematurely hands Black the whole center with an easy ...b6 or ...e5 break.',
    },
  ],
  'ruy-lopez': [
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O'],
      tag: 'Poisoned Pawn',
      title: 'Ignore e4 and Castle Safely!',
      situation:
        'Black just developed 4... Nf6 directly attacking your undefended e4 pawn. Most beginners panic and rush 5. d3 or 5. Nc3 — but e4 is actually poisoned!',
      prompt: 'Play the fearless Ruy Lopez main move that puts your king first!',
      hint: 'Castle kingside — if Black grabs e4, your rook is ready for the e-file!',
      explanation:
        '5. O-O! is classic Ruy Lopez mastery. If Black greedily plays 5... Nxe4, White blasts open the center with 6. d4! and Re1, pinning Black against their uncastled king.',
      followUp: '5... Nxe4 6. d4 b5 7. Bb3 d5 8. dxe5 Be6',
      avoid: 'Auto-defending 5. Nc3 blocks your c-pawn and gives up the classic c3 + d4 Spanish center.',
    },
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Nxe4', 'd4'],
      tag: 'Center Strike',
      title: 'Crack Open the Open Spanish',
      situation:
        'Black grabbed e4 right before castling. Your king is already safe on g1 — Black’s king is still sitting right in the middle on e8.',
      prompt: 'Rip open the center immediately while Black is behind in king safety!',
      hint: 'Strike e5 directly with your d-pawn to unleash the dark-squared bishop and queen.',
      explanation:
        'd4! prevents Black from retreating cleanly and fights to blow open the e-file for Re1. Taking on d4 gives White huge momentum against e8.',
      followUp: '6... b5 7. Bb3 d5 8. dxe5 Be6 9. c3',
      avoid: 'Slow moves like 6. Re1 allow 6... Nc5 7. Bxc6 dxc6 8. Nxe5 Be7 with an easy game for Black.',
    },
  ],
  'scotch-game': [
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5', 'Be3'],
      tag: 'Piece Tension',
      title: 'Defend & Set a Tactical Pin',
      situation:
        'Black swung their bishop to c5 putting pressure directly onto your centralized knight on d4. Pulling the knight away wastes a huge tempo.',
      prompt: 'Reinforce d4 with development AND lay a sneaky threat on the c5 bishop!',
      hint: 'Develop your dark-squared bishop to guard d4.',
      explanation:
        'Be3 develops smoothly, overprotects d4, and instantly creates a discovered attack threat on Black’s c5 bishop with Nxc6! Black must respect the threat right away.',
      followUp: '5... Qf6 6. c3 Nge7 7. Bc4',
      avoid: 'Retreating 5. Nb3? lets Black step back to Bb6 comfortably and slows down your entire attack.',
    },
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Qh4', 'Nc3', 'Bb4', 'Nb5'],
      tag: 'Counter-Punch',
      title: 'Answer the Queen Raid with Tempo!',
      situation:
        'Black played an early ...Qh4 and pinned your c3 knight with ...Bb4, piling pressure onto e4. Defending passively puts you on the back foot.',
      prompt: 'Ignore the e4 threat for a second and jump straight at Black’s weakest square c7!',
      hint: 'Launch your d4 knight deep into Black’s queenside targeting c7.',
      explanation:
        'Nb5! threatens Nxc7+ forking the king and rook on a8! Black is forced to play ...Qxe4+ or ...Kd8, getting tangled up in tactics while White surges ahead.',
      followUp: '6... Qxe4+ 7. Be2 Bxc3+ 8. bxc3 Kd8 9. O-O',
      avoid: 'Passive moves like 6. Bd3 let Black pile up with ...Nf6 and take over the initiative.',
    },
  ],
  'vienna-game': [
    {
      line: ['e4', 'e5', 'Nc3', 'Nc6', 'Bc4', 'Bc5', 'Qg4'],
      tag: 'Double Threat',
      title: 'Punish Symmetrical Copycat Play',
      situation:
        'Black mirrored your setup passively with ...Nc6 and ...Bc5, leaving their kingside bishop off the defense of g7.',
      prompt: 'Launch your queen out aggressively to hit the undefended g7 pawn right away!',
      hint: 'Look at the g7 square — Black’s king’s bishop left it wide open.',
      explanation:
        'Qg4! threatens Qxg7 winning the h8 rook! Black must answer with ...g6 or ...Qf6, giving White a massive positional or attacking lead (after d3/Nd5).',
      followUp: '4... g6 5. Qf3 Nf6 6. Nge2',
      avoid: 'Quiet 4. Nf3 allows Black to play ...Nf6 and transpose into a tame symmetrical Italian.',
    },
    {
      line: ['e4', 'e5', 'Nc3', 'Nf6', 'f4', 'd5', 'fxe5', 'Nxe4', 'Nf3'],
      tag: 'Central Control',
      title: 'Keep the Vienna Gambit Strong',
      situation:
        'Black met your bold f4 strike with the best counter-punch (...d5) and centralized their knight on e4. Now you need solid development that shuts down ...Qh4+.',
      prompt: 'Develop naturally while taking control of h4 and preparing d4/Qe2!',
      hint: 'Bring your kingside knight forward to stop any sneaky queen checks.',
      explanation:
        'Nf3 locks down h4, defends d4/e5, and keeps White’s central clamp intact. It avoids messy complications while getting ready to castle quickly.',
      followUp: '5... Be7 6. d4 O-O 7. Bd3',
      avoid: 'Grabbing 5. Nxe4? dxe4 leaves White’s knight kicked around after 5... dxe4 with Black taking over.',
    },
  ],
  'english-opening': [
    {
      line: ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2'],
      tag: 'Diagonal Fire',
      title: 'Unleash the Fianchetto Bishop',
      situation:
        'You swapped your flank c-pawn for Black’s central d-pawn and Black recaptured with ...Nxd5. Notice how d5 sits right along the h1–a8 diagonal.',
      prompt: 'Develop your bishop onto the long diagonal with an immediate hit on d5!',
      hint: 'Complete the kingside fianchetto you prepared with g3.',
      explanation:
        'Bg2 slams straight onto the d5 knight with tempo while opening castling. Black has to spend a move defending or retreating d5 (...Be6 or ...Nb6).',
      followUp: '5... Nb6 6. Nf3 Nc6 7. O-O Be7',
      avoid: 'Pushing 5. d3 before Bg2 throws away your tempo attack on the d5 knight.',
    },
    {
      line: ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2', 'Nb6', 'Nf3', 'Nc6', 'O-O'],
      tag: 'King Safety',
      title: 'Complete the Golden Setup',
      situation:
        'Both knights are out and your Bg2 bishop is humming down the long diagonal. Black is preparing ...Be7 and ...O-O.',
      prompt: 'Tuck your king away before launching queenside pressure with d3/a3/b4!',
      hint: 'Castle kingside to activate the h1 rook and keep the center safe.',
      explanation:
        'Castling gives White a textbook Reversed Sicilian structure — safe king, active Bg2, extra central pawn majority, and smooth plans on the queenside (Rb1 + b4).',
      followUp: '7... Be7 8. d3 O-O 9. a3',
      avoid: 'Premature central thrusts like 7. d4? open lines before your king is safe.',
    },
  ],

  // ─────────────────────────── GAMBITS ───────────────────────────
  'alien-gambit': [
    {
      line: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nf6', 'Ng5', 'h6', 'Nxf7'],
      tag: 'Gambit Strike',
      title: 'Unleash the Alien Sacrifice!',
      situation:
        'In a rapid game against the Caro-Kann, your opponent got annoyed by Ng5 and pushed 5... h6? trying to kick your knight away. Look at Black’s f7 square — defended only by the king!',
      prompt: 'Smash open f7 with the signature Alien Gambit sacrifice!',
      hint: 'Sacrifice the knight to fork Black’s queen and rook while ripping off castling rights.',
      explanation:
        '6. Nxf7!! blows the Caro-Kann sky high. Black MUST play 6... Kxf7, giving up castling rights forever and walking straight into Nf3 → Ne5+ → Bc4 attacks.',
      followUp: '6... Kxf7 7. Nf3 Kg8 8. Bd3 e6 9. O-O',
      avoid: 'Retreating 6. Nf3 lets Black smoothly play ...Bf5 and ...e6 with zero compensation.',
    },
    {
      line: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Nf6', 'Ng5', 'h6', 'Nxf7', 'Kxf7', 'Nf3', 'Bg4', 'Ne5+'],
      tag: 'Punish Blunder',
      title: 'Win the Bishop Right Back!',
      situation:
        'After accepting your knight sacrifice on f7, Black casually played 7... Bg4? trying to pin your knight and trade off attackers — forgetting their king is sitting wide open on f7!',
      prompt: 'Spring the knight fork and win Black’s bishop immediately!',
      hint: 'Jump your f3 knight forward with check straight at the king and g4 bishop.',
      explanation:
        '8. Ne5+!! forks the king on f7 AND the undefended bishop on g4! You win your sacrificed piece right back with a crushing, winning attack on the exposed king.',
      followUp: '8... Kg8 9. Nxg4 Nxg4 10. Bc4+ Kh7 11. Qxg4',
      avoid: 'Moving the queen or playing 8. Bc4+? first lets Black slip out with ...e6 or ...Nd5.',
    },
  ],
  'fried-liver-attack': [
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7'],
      tag: 'Gambit Strike',
      title: 'Fire the Fried Liver!',
      situation:
        'Black blocked your c4 bishop with ...d5, then made the classic beginner mistake 5... Nxd5? instead of ...Na5!. Both your bishop and knight point straight at f7.',
      prompt: 'Sacrifice on f7 to drag Black’s king straight into the storm!',
      hint: 'Fork Black’s queen and rook on f7 — your bishop covers the knight.',
      explanation:
        '6. Nxf7!! forces 6... Kxf7 because both the queen and h8 rook hang. Next comes 7. Qf3+ hammering the king AND the pinned knight on d5!',
      followUp: '6... Kxf7 7. Qf3+ Ke6 8. Nc3',
      avoid: 'Playing 6. d4? throws away the winning tactical strike and lets Black escape.',
    },
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7', 'Kxf7', 'Qf3+'],
      tag: 'Tactical Follow-Up',
      title: 'Pile On the Pinned Knight!',
      situation:
        'Black captured your knight with 6... Kxf7. Their king is naked in the center, and the d5 knight is only protected by the queen and exposed king.',
      prompt: 'Check the king AND add a second attacker to the d5 knight in one move!',
      hint: 'Bring your queen straight to the f-file with check.',
      explanation:
        '7. Qf3+! hits both the king and d5 at once. Black almost has to march the king to e6 to hold d5, walking straight into Nc3, O-O, and Re1!',
      followUp: '7... Ke6 8. Nc3 Ne7 9. d4 c6 10. O-O',
      avoid: 'Developing 7. Bxd5+? lets Black recapture Qxd5 and suddenly trade off your best attacker!',
    },
  ],
  'evans-gambit': [
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'],
      tag: 'Gambit Offer',
      title: 'Deflect the Active Bishop',
      situation:
        'Against the Italian Game, Black has stationed their bishop comfortably on c5 controlling f2 and d4. You want to seize the entire center with massive tempo.',
      prompt: 'Offer a wing pawn to lure Black’s bishop off its best diagonal!',
      hint: 'Push your b-pawn forward two squares attacking the c5 bishop.',
      explanation:
        '4. b4! is the Evans Gambit. Whether Black accepts (...Bxb4) or retreats, White races out with c3 and d4 — building an overwhelming center with zero delay.',
      followUp: '4... Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O',
      avoid: 'Slow moves like 4. d3 keep things calm and equal instead of unleashing the attack.',
    },
    {
      line: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5', 'd4', 'exd4', 'Qb3'],
      tag: 'Double Threat',
      title: 'Hit f7 Before Black Castles!',
      situation:
        'Black grabbed both the b4 and d4 pawns greedily and their king is still stuck in the center on e8. Your c4 bishop is already staring straight at f7.',
      prompt: 'Double up on f7 immediately while Black’s kingside is asleep!',
      hint: 'Line your queen up behind the c4 bishop along the a2–g8 diagonal.',
      explanation:
        '7. Qb3! attacks f7 twice with devastating tempo! Black is forced to spend critical time defending f7 (...Qe7 or ...Qf6) while White castles and sweeps down the center.',
      followUp: '7... Qe7 8. O-O d6 9. cxd4 Bb6',
      avoid: 'Recapturing 7. cxd4? too soon slows down the urgent threat against f7.',
    },
  ],
  'kings-gambit': [
    {
      line: ['e4', 'e5', 'f4', 'exf4', 'Nf3'],
      tag: 'King Safety',
      title: 'Shut Down the Queen Check!',
      situation:
        'After accepting your King’s Gambit with 2... exf4, Black now eyes the wide-open e1–h4 diagonal with ...Qh4+ ready to ruin your castling rights.',
      prompt: 'Develop actively while closing down ...Qh4+ immediately!',
      hint: 'Bring your kingside knight forward to guard the h4 square.',
      explanation:
        '3. Nf3! guards h4 cleanly so ...Qh4+ simply drops the queen. Next you develop Bc4, castle fast, and unleash your rook down the open f-file!',
      followUp: '3... g5 4. Bc4 Bg7 5. O-O d6 6. d4',
      avoid: 'Playing 3. Bc4? lets Black immediately disrupt your king with 3... Qh4+! 4. Kf1.',
    },
    {
      line: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'Bc4', 'g4', 'O-O'],
      tag: 'Muzio Gambit',
      title: 'Dare Black to Take the Knight!',
      situation:
        'Black got greedy pushing 4... g4 to chase your knight away from f3. Saving the knight gives up your momentum — OR you can turn the f-file into a raging inferno!',
      prompt: 'Leave the knight hanging and unleash the legendary Muzio attack!',
      hint: 'Castle kingside right now so your rook lines up straight down the f-file.',
      explanation:
        '5. O-O!! (the Muzio Gambit) puts the rook on the open f-file immediately. If 5... gxf3 6. Qxf3, White’s queen, bishop, and rook gang up irresistibly on f7 and Black’s exposed king!',
      followUp: '5... gxf3 6. Qxf3 Qf6 7. e5 Qxe5 8. Bxf7+ Kxf7 9. d4',
      avoid: 'Passive retreat 5. Ng1? gives Black a huge lead in space and development.',
    },
  ],
  'smith-morra-gambit': [
    {
      line: ['e4', 'c5', 'd4', 'cxd4', 'c3', 'dxc3', 'Nxc3', 'd6', 'Nf3', 'Nf6', 'Bc4', 'g6', 'e5'],
      tag: 'Tactical Trap',
      title: 'Exploit the Exposed Queen!',
      situation:
        'In the Morra Gambit, Black tried a careless Dragon fianchetto (...g6) while keeping their king uncastled on e8 and leaving the d-file completely open behind d6.',
      prompt: 'Strike forward immediately — notice what happens if Black grabs the pawn!',
      hint: 'Push your central pawn right into Black’s knight to open the d-file and hit f7.',
      explanation:
        '7. e5! is deadly! If Black carelessly captures 7... dxe5??, then 8. Bxf7+! Kxf7 9. Qxd8 wins Black’s queen outright with a deflection sacrifice!',
      followUp: '7... dxe5 8. Bxf7+ Kxf7 9. Qxd8',
      avoid: 'Quiet 7. O-O? lets Black finish ...Bg7 and ...O-O safely, dodging the tactic.',
    },
    {
      line: ['e4', 'c5', 'd4', 'cxd4', 'c3', 'dxc3', 'Nxc3'],
      tag: 'Gambit Principle',
      title: 'Claim Your Development Lead',
      situation:
        'Black snapped up both pawns (...cxd4 and ...dxc3) looking greedy in the Sicilian. Now it’s time to cash in on the tempo you sacrificed for.',
      prompt: 'Recapture with a developing move that dominates the d5 square!',
      hint: 'Take on c3 with your queenside knight to develop with pace.',
      explanation:
        '4. Nxc3 gives you an instant knight outpost eyeing d5, open central lines, and rapid follow-ups like Nf3, Bc4, O-O, Qe2, and Rd1.',
      followUp: '4... Nc6 5. Nf3 e6 6. Bc4',
      avoid: 'Never leave c3 sitting there hoping for extra pawns — recapture immediately for maximum lead.',
    },
  ],
  'danish-gambit': [
    {
      line: ['e4', 'e5', 'd4', 'exd4', 'c3', 'dxc3', 'Bc4', 'cxb2', 'Bxb2'],
      tag: 'Gambit Strike',
      title: 'Turn Both Bishops Into Lasers!',
      situation:
        'Black dove all the way in, snatching both your c3 and b2 pawns. Now your entire queenside is cleared out for a devastating pair of diagonal attacks.',
      prompt: 'Complete the Danish Gambit setup targeting Black’s kingside!',
      hint: 'Recapture on b2 with your dark-squared bishop to rake straight at g7.',
      explanation:
        '5. Bxb2 creates the iconic twin laser bishops pointing at f7 and g7! Black must play with extreme precision just to survive the next ten moves.',
      followUp: '5... d5 6. Bxd5 Nf6 7. Bxf7+ Kxf7 8. Qxd8',
      avoid: 'Don’t forget to recapture with the bishop — retreating or delaying wastes the entire gambit.',
    },
    {
      line: ['e4', 'e5', 'd4', 'exd4', 'c3', 'dxc3', 'Bc4', 'cxb2', 'Bxb2', 'Bb4+', 'Nc3', 'Nf6', 'Ne2', 'O-O', 'O-O'],
      tag: 'Attack Prep',
      title: 'Keep the Attack Rolling',
      situation:
        'Black gave back nothing yet, checked on b4, and castled kingside — right into the path of your laser bishops aimed at g7 and h7.',
      prompt: 'Secure your king and connect your rooks before exploding the kingside!',
      hint: 'Castle kingside so your rook and queen join the attack smoothly.',
      explanation:
        'With O-O complete, every single White minor piece is aimed straight at Black’s king. Moves like Nd5, Qc2, or e5 create ferocious attacking pressure.',
      followUp: '8... d6 9. Nd5 Nxd5 10. Bxd5',
      avoid: 'Launching premature pawn moves before castling lets Black counter-attack down the e-file.',
    },
  ],
  'stafford-gambit': [
    {
      line: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6', 'Nxc6', 'dxc6', 'd3', 'Bc5', 'Bg5', 'Nxe4'],
      tag: 'Famous Trap',
      title: 'Offer Your Queen for Checkmate!',
      situation:
        'White developed 6. Bg5?? pinning your knight to the queen on d8 — thinking they were being super smart. Look closely at White’s f2 pawn and uncastled king on e1!',
      prompt: 'Play the legendary Stafford Gambit queen sacrifice!',
      hint: 'Ignore the pin on d8 and snatch the e4 pawn with your knight!',
      explanation:
        '6... Nxe4!! dares White to take the queen! If 7. Bxd8??, then 7... Bxf2+ 8. Ke2 Bg4# is a stunning forced checkmate!',
      followUp: '7. Bxd8 Bxf2+ 8. Ke2 Bg4#',
      avoid: 'Playing timidly like 6... h6? throws away the winning mate trap and lets White consolidate.',
    },
    {
      line: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6', 'Nxc6', 'dxc6', 'e5', 'Ne4', 'd4', 'Qh4', 'g3', 'Nxg3'],
      tag: 'Tactical Shot',
      title: 'Smash Open White’s Kingside!',
      situation:
        'White pushed 7. g3 trying to kick your queen off h4 after ...Qh4 threatened mate on f2. Notice the h1 rook hiding directly behind the g2/f2 squares!',
      prompt: 'Rip open the kingside while exploiting the vulnerable h1 rook!',
      hint: 'Take the g3 pawn with your knight — watch the f-pawn recapture!',
      explanation:
        '7... Nxg3! wrecks White’s king shelter. If 8. fxg3, 8... Qe4+ forks the king and the h1 rook! And 8. hxg3?? simply loses the rook to 8... Qxh1.',
      followUp: '8. fxg3 Qe4+ 9. Qe2 Qxh1',
      avoid: 'Retreating 7... Qh3? hands White time to play Qe2/Be3 and kick your knight safely.',
    },
  ],
  'englund-gambit': [
    {
      line: ['d4', 'e5', 'dxe5', 'Nc6', 'Nf3', 'Qe7', 'Bf4', 'Qb4+'],
      tag: 'Triple Fork',
      title: 'Drop the Englund Fork!',
      situation:
        'White played the natural-looking 4. Bf4 trying to cling onto the extra e5 pawn. Their b2 pawn, f4 bishop, and king on e1 just lined up on the same diagonal!',
      prompt: 'Punish 4. Bf4 instantly with a devastating queen fork!',
      hint: 'Swing your queen out to the queenside with check.',
      explanation:
        '4... Qb4+!! checks the king while attacking BOTH the undefended f4 bishop AND the b2 pawn at the exact same time! White loses material on the spot.',
      followUp: '5. Bd2 Qxb2 6. Nc3 Bb4',
      avoid: 'Taking 4... Nxe5? fails miserably to 5. Nxe5 and leaves you down a full piece.',
    },
    {
      line: ['d4', 'e5', 'dxe5', 'Nc6', 'Nf3', 'Qe7', 'Bf4', 'Qb4+', 'Bd2', 'Qxb2', 'Bc3', 'Bb4'],
      tag: 'Deadly Pin',
      title: 'Pin the Bishop to the King!',
      situation:
        'White blocked your fork with Bd2 and after ...Qxb2 tried 6. Bc3?? hoping to trap your queen and guard the a1 rook. Look at the a5–e1 diagonal!',
      prompt: 'Freeze White’s bishop in place with a crushing pin!',
      hint: 'Develop your dark-squared bishop right at c3 attacking the pinned piece.',
      explanation:
        '6... Bb4! pins the c3 bishop straight to White’s king on e1! Because c3 cannot move, White has to give up serious material or enter a ruined position.',
      followUp: '7. Qd2 Bxc3 8. Qxc3 Qc1#',
      avoid: 'Retreating your queen needlessly lets White escape completely unscathed with a big lead.',
    },
  ],
  'budapest-gambit': [
    {
      line: ['d4', 'Nf6', 'c4', 'e5', 'dxe5', 'Ng4', 'Bf4', 'Nc6', 'Nf3', 'Bb4+', 'Nbd2', 'Qe7', 'a3', 'Ngxe5', 'axb4', 'Nd3#'],
      tag: 'Smothered Mate',
      title: 'Deliver the Kieninger Mate!!',
      situation:
        'In a classic Budapest Gambit trap, White tried kicking your bishop with 7. a3 and greedily grabbed 8. axb4?? — forgetting your queen on e7 pins White’s e2 pawn straight to the king on e1!',
      prompt: 'There is a stunning mate-in-1 right on the board — find it!',
      hint: 'Leap your knight onto a square where White’s e2 pawn cannot legally capture back!',
      explanation:
        '8... Nd3#!! is one of the coolest smothered mates in opening history! White’s e2 pawn is completely frozen in a pin by Black’s queen on e7.',
      followUp: 'Game over — checkmate on move 8!',
      avoid: 'Grabbing 8... Nxf3+? allows 9. Nxf3 and completely misses the instant mate!',
    },
    {
      line: ['d4', 'Nf6', 'c4', 'e5', 'dxe5', 'Ng4', 'Bf4', 'Nc6', 'Nf3', 'Bb4+'],
      tag: 'Tempo Check',
      title: 'Develop with Tempo Against e1',
      situation:
        'White doubled down on protecting the e5 pawn with Bf4 and Nf3. Before attacking e5 again, you want to clear your kingside and castle fast.',
      prompt: 'Bring your dark-squared bishop out with check to disrupt White’s coordination!',
      hint: 'Check White’s king from the b4 square while eyeing e1.',
      explanation:
        '5... Bb4+ forces an awkward block (Nbd2 or Nc3), sets up Qe7 pinning ideas down the e-file, and prepares smooth castling.',
      followUp: '6. Nbd2 Qe7 7. e3 Ngxe5',
      avoid: 'Playing 5... d6? passively surrenders your fast piece momentum.',
    },
  ],
  'benko-gambit': [
    {
      line: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'],
      tag: 'Gambit Offer',
      title: 'Crack Open the Queenside',
      situation:
        'White just locked space in the center with 3. d5. Instead of sitting cramped behind your pawns, you want lifelong attacking play on the queenside.',
      prompt: 'Offer a wing pawn right now to undermine White’s c4–d5 clamp!',
      hint: 'Challenge the c4 pawn directly from the b-file.',
      explanation:
        '3... b5! launches the famous Benko Gambit. After 4. cxb5 a6, Black permanently rips open BOTH the a- and b-files for rooks even all the way into the endgame!',
      followUp: '4. cxb5 a6 5. bxa6 Bxa6',
      avoid: 'Slow moves like 3... e6? transpose into a cramped Benoni where White attacks easily.',
    },
    {
      line: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5', 'cxb5', 'a6'],
      tag: 'File Opener',
      title: 'Tear Open Both Queenside Files!',
      situation:
        'White accepted your b5 pawn immediately. Now your a8 rook and c8 bishop are ready to explode onto wide-open files.',
      prompt: 'Undermine the b5 pawn right away to unleash lifelong rook pressure!',
      hint: 'Push your a-pawn forward one square to attack b5.',
      explanation:
        '4... a6! is non-negotiable in the Benko. If White accepts 5. bxa6, 5... Bxa6 prevents easy castling, clears the g7 diagonal, and hands Black roaring a- and b-files.',
      followUp: '5. bxa6 Bxa6 6. Nc3 d6 7. e4 Bxf1 8. Kxf1 g6',
      avoid: 'Allowing White to play e4/Nc3 calmly without ...a6 leaves you down a pawn with zero open files.',
    },
  ],

  // ─────────────────────────── BLACK OPENINGS ───────────────────────────
  'caro-kann': [
    {
      line: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'h4', 'h6'],
      tag: 'Stop the Trap',
      title: 'Save Your Bishop Before It’s Trapped!',
      situation:
        'Watch out! White just slammed 4. h4! down the board in the Advance Caro-Kann. If you sleepwalk and play 4... e6??, White traps your f5 bishop instantly with 5. g4 Bg6 6. h5 Be4 7. f3!',
      prompt: 'Create a safe escape square for your light-squared bishop RIGHT NOW!',
      hint: 'Give your f5 bishop breathing room on h7 before touching your e-pawn.',
      explanation:
        '4... h6! (or ...h5) immediately creates the h7 escape pocket. Now 5. g4 simply drops into 5... Bh7 or 5... Bd7 with zero danger!',
      followUp: '5. g4 Bh7 6. e6 fxe6 7. Bd3 Bxd3 8. Qxd3',
      avoid: 'Auto-piloting 4... e6?? walks straight into 5. g4 Bg6 6. h5 Be4 7. f3 winning material or wrecking Black!',
    },
    {
      line: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6', 'Be2', 'c5'],
      tag: 'Center Break',
      title: 'Strike the Base of White’s Chain!',
      situation:
        'Your light-squared bishop is safely outside the pawn chain and e6 protects everything solidly. Now White is preparing to castle and expand with c3.',
      prompt: 'Launch the thematic counter-punch straight at White’s d4 pawn!',
      hint: 'Use your c-pawn to challenge the base of White’s d4–e5 pawn chain.',
      explanation:
        '5... c5! rips at White’s center while opening the c-file and freeing Nc6/Qb6 pressure against d4 and b2.',
      followUp: '6. Be3 Qb6 7. Nc3 Nc6',
      avoid: 'Leaving the c-pawn untouched lets White build a massive clamp with c3 and gain huge space.',
    },
  ],
  'french-defense': [
    {
      line: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6', 'Be2', 'cxd4', 'cxd4', 'Nh6', 'Bxh6', 'Qxb2'],
      tag: 'Punish Blunder',
      title: 'Exploit the Undefended Queenside!',
      situation:
        'White traded 8. Bxh6?? thinking they wrecked your kingside pawns — completely forgetting their c1 bishop was the ONLY piece defending the b2 square!',
      prompt: 'Before recapturing on h6, grab White’s hanging b2 pawn attacking the rook!',
      hint: 'Your queen on b6 stares straight at b2 — notice the a1 rook behind it!',
      explanation:
        '8... Qxb2! is an awesome intermediate shot attacking the a1 rook directly! After saving the rook (9. Nbd2/Bd2), Black recaptures gxh6 or grabs a huge material advantage.',
      followUp: '9. Nbd2 gxh6 10. O-O Nxd4',
      avoid: 'Reflexively playing 8... gxh6? misses the completely free pawn and rook attack on b2!',
    },
    {
      line: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'e5', 'Nfd7', 'f4', 'c5'],
      tag: 'Center Break',
      title: 'Hammer the Base of the Chain',
      situation:
        'White pushed aggressively with e5 and f4 to claim huge kingside space. That leaves the base of their pawn chain on d4 carrying all the weight.',
      prompt: 'Immediately strike White’s d4 pawn before they play Nf3 and Be3 cleanly!',
      hint: 'Hit d4 directly with your c-pawn — your knight on d7 supports it.',
      explanation:
        '5... c5! is the heartbeat of the French Defense. You put instant pressure on d4, open space for Nc6 and Qb6, and force White onto the defensive.',
      followUp: '6. Nf3 Nc6 7. Be3 cxd4 8. Nxd4 Bc5',
      avoid: 'Passive moves like 5... Be7? let White reinforce d4 comfortably and crush you on the kingside.',
    },
  ],
  'scandinavian-defense': [
    {
      line: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5'],
      tag: 'Safe Haven',
      title: 'Sidestep Tempo Attacks Cleanly',
      situation:
        'White recaptured on d5 and immediately developed Nc3 hitting your queen with tempo. Leaving your queen exposed in the center drops move after move.',
      prompt: 'Slide your queen to its safest, most active Scandinavian outpost!',
      hint: 'Drop your queen along the a5–e1 diagonal to stay active and pin-ready.',
      explanation:
        '3... Qa5! keeps pressure on e1/d2, dodges further knight attacks, and sets up your rock-solid c6 + Nf6 + Bf5 fortress.',
      followUp: '4. d4 Nf6 5. Nf3 c6 6. Bc4 Bf5',
      avoid: 'Playing 3... Qe5+? walks right into 4. Be2 and 5. Nf3 losing even more tempi.',
    },
    {
      line: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'c6'],
      tag: 'Prophylaxis',
      title: 'Build the Queen Escape Pocket',
      situation:
        'White is expanding fast with d4 and Nf3, preparing Bd2 or Ne5 to harass your active queen on a5.',
      prompt: 'Lock down the b5/d5 squares and give your queen a cozy retreat home!',
      hint: 'Push your c-pawn one square to support d5 and open c7 for your queen.',
      explanation:
        '5... c6! takes away Nb5/Bb5 tricks and builds an ironclad escape route (Qa5 → c7) so your queen stays safe all game.',
      followUp: '6. Bc4 Bf5 7. Bd2 e6',
      avoid: 'Forgetting ...c6 lets White harass your queen brutally with Bd2 and Nd5/Nb5 tricks.',
    },
  ],
  'queens-gambit-declined': [
    {
      line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Nbd7', 'cxd5', 'exd5', 'Nxd5', 'Nxd5'],
      tag: 'Elephant Trap',
      title: 'Spring the Classic Elephant Trap!',
      situation:
        'Your opponent thought your d5 pawn was completely free because the f6 knight is pinned to your queen on d8, and played 6. Nxd5??! Check what happens if you take back anyway!',
      prompt: 'Ignore the pin on d8 and recapture the knight with courage!',
      hint: 'Capture on d5 — if White takes your queen, look for a deadly bishop check on b4!',
      explanation:
        '6... Nxd5!! wins a full piece! After 7. Bxd8?? Bb4+! 8. Qd2 Bxd2+ 9. Kxd2 Kxd8, Black finishes a clean minor piece ahead!',
      followUp: '7. Bxd8 Bb4+ 8. Qd2 Bxd2+ 9. Kxd2 Kxd8',
      avoid: 'Panicking and playing 6... Be7? throws away a free knight!',
    },
    {
      line: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3', 'Be7', 'Bf4', 'O-O'],
      tag: 'King Safety',
      title: 'Tuck Away Before Fighting Back',
      situation:
        'White developed smoothly with Nc3, Nf3, and Bf4 applying steady pressure on d5 and c7. Your bishop on e7 already broke any pin ideas.',
      prompt: 'Complete kingside safety right now before striking back with c5!',
      hint: 'Castle kingside to connect rooks and unlock central pawn breaks.',
      explanation:
        '5... O-O secures your king cleanly. Now Black is ready to challenge the center powerfully with 6... c5 or 6... Nbd7 without worrying about checks.',
      followUp: '6. e3 c5 7. dxc5 Bxc5',
      avoid: 'Rushing 5... dxc4 or 5... c5 before castling leaves your king vulnerable down the center.',
    },
  ],
  'sicilian-defense': [
    {
      line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Qxd4', 'Nc6'],
      tag: 'Punish Tempo',
      title: 'Punish the Early Queen Recapture!',
      situation:
        'Instead of the normal 4. Nxd4, White casually recaptured with 4. Qxd4 hoping to centralize early. Your queenside knight can punish that queen immediately!',
      prompt: 'Develop naturally while kicking White’s queen away with tempo!',
      hint: 'Bring your b8 knight toward the center attacking d4.',
      explanation:
        '4... Nc6! gains a huge free tempo! White’s queen has to dodge with Bb5 or retreat, handing Black effortless active development.',
      followUp: '5. Bb5 Bd7 6. Bxc6 Bxc6',
      avoid: 'Playing 4... Nf6? first misses the instant tempo attack on White’s queen.',
    },
    {
      line: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
      tag: 'Najdorf Key',
      title: 'Stop White’s Jump Outposts!',
      situation:
        'White’s centralized knights on c3 and d4 plus the light-squared bishop are eyeing b5 relentlessly. Without stopping b5, Black gets hammered with pins and forks.',
      prompt: 'Play the most famous prophylactic pawn move in all of chess!',
      hint: 'Cover the b5 square with your a-pawn while preparing future queenside expansion.',
      explanation:
        '5... a6! is the signature Najdorf move. It permanently takes b5 away from White’s pieces AND quietly sets up a fierce ...b5 pawn storm!',
      followUp: '6. Be3 e5 7. Nb3 Be6',
      avoid: 'Developing carelessly without guarding b5 lets Bb5+ / Ndb5 wreck Black’s coordination.',
    },
  ],
  'kings-indian-defense': [
    {
      line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5', 'dxe5', 'dxe5', 'Qxd8', 'Rxd8', 'Nxe5', 'Nxe4'],
      tag: 'Tactical Discovery',
      title: 'Punish the Poisoned e5 Pawn!',
      situation:
        'After trading queens in the King’s Indian endgame, White got greedy grabbing 9. Nxe5?? thinking they won a clean pawn. Look closely at your Bg7 laser bishop!',
      prompt: 'Unleash the dark-squared bishop to win back e5 with tempo!',
      hint: 'Move your f6 knight straight at e4 so Bg7 blasts open the long diagonal!',
      explanation:
        '9... Nxe4! unleashes your Bg7 bishop onto BOTH the e5 knight and c3 knight! After 10. Nxe4 Bxe5, Black wins material back with active bishops and rook pressure on d1.',
      followUp: '10. Nxe4 Bxe5 11. O-O Nc6',
      avoid: 'Playing 9... Re8? is slower and lets White keep escaping with tempo.',
    },
    {
      line: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'Nf3', 'O-O', 'g3', 'd6'],
      tag: 'Center Prep',
      title: 'Set Up Your Counter-Strike',
      situation:
        'You fianchettoed Bg7 and castled in just four moves while White quietly mirrored on the kingside. Now it’s time to contest the center.',
      prompt: 'Prepare your signature ...e5 pawn break while unlocking the c8 bishop!',
      hint: 'Advance your d-pawn one square to support e5.',
      explanation:
        '5... d6 defends e5 cleanly, opens the c8 bishop, and sets up the classic King’s Indian counter-attack with ...Nbd7 and ...e5!',
      followUp: '6. Bg2 Nbd7 7. O-O e5',
      avoid: 'Jumping into 5... c5 immediately without support can hand White an easy space edge.',
    },
  ],
  'slav-defense': [
    {
      line: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4', 'a4', 'Bf5'],
      tag: 'Core Theme',
      title: 'Claim the Slav Bishop Dream!',
      situation:
        'You timed ...dxc4 sharply and White stopped ...b5 with 5. a4. Now your light-squared bishop’s whole diagonal is wide open — before closing e6!',
      prompt: 'Bring your c8 bishop out to its active dream square right now!',
      hint: 'Slide your light-squared bishop onto the f5 square outside the pawn chain.',
      explanation:
        '5... Bf5! fulfills the entire purpose of the Slav Defense — you stay ultra-solid while your light-squared bishop actively controls e4 and prepares ...e6.',
      followUp: '6. e3 e6 7. Bxc4 Bb4 8. O-O O-O',
      avoid: 'Playing 5... e6? first traps your c8 bishop behind your pawns just like a passive QGD!',
    },
    {
      line: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'e3', 'Bf5', 'cxd5', 'cxd5', 'Qb3', 'Qc7'],
      tag: 'Solid Defense',
      title: 'Guard b7 and Stop Nb5!',
      situation:
        'White traded cxd5 and immediately swung 6. Qb3 attacking your loose b7 pawn while threatening to pressure d5. One careless move lets White invade c7/b5.',
      prompt: 'Cover b7 cleanly without locking up your queenside or dropping tempo!',
      hint: 'Defend the b7 square with your queen while eyeing the c-file.',
      explanation:
        '6... Qc7 defends b7 from an active c-file square, stops Qc7/Bf4 tricks, and gets ready for smooth ...Nc6 and ...e6 development.',
      followUp: '7. Nc3 e6 8. Bd2 Nc6',
      avoid: 'Pushing 6... b6? weakens the light squares around c6 horribly and hands White easy entry.',
    },
  ],
};

const CUSTOM_CHALLENGE_SPECS: Record<string, [ChallengeSpec, ChallengeSpec]> = {
  ...CORE_CHALLENGE_SPECS,
  ...EXTRA_CHALLENGE_SPECS,
};

const THEME_COACH_META: Array<{
  key: string;
  tag: string;
  title: string;
  prompt: string;
  hint: string;
}> = [
  { key: 'mateIn1', tag: 'Mate in 1', title: 'Spot the Instant Checkmate!', prompt: 'Your opponent left their king completely exposed — finish the game in one move!', hint: 'Look for a decisive forcing check with no escape square.' },
  { key: 'mateIn2', tag: 'Mate in 2', title: 'Force Checkmate in Two!', prompt: 'A sharp forcing sequence leads straight to checkmate. Find move one!', hint: 'Start with a forcing check or threat that cuts off every king escape.' },
  { key: 'smotheredMate', tag: 'Smothered Mate', title: 'Trap the King Inside!', prompt: 'The opponent’s own pieces block every escape square — find the lethal shot!', hint: 'Check how a knight or queen sacrifice closes the net.' },
  { key: 'backRankMate', tag: 'Back Rank', title: 'Exploit the Weak Back Rank!', prompt: 'Their king has no breathing square on the back rank — strike now!', hint: 'Look at the rook or queen invading the 1st or 8th rank.' },
  { key: 'fork', tag: 'Fork', title: 'Find the Double Attack!', prompt: 'Two high-value targets are hanging on the same fork. Win material!', hint: 'Scan squares where one piece attacks king/queen/rook together.' },
  { key: 'pin', tag: 'Pin', title: 'Freeze the Key Defender!', prompt: 'Use a deadly pin to win material or crash through their defense.', hint: 'Look for pieces lined up along a file, rank, or diagonal toward the king or queen.' },
  { key: 'skewer', tag: 'Skewer', title: 'Line Up Both Targets!', prompt: 'Attack the front piece to win the valuable target waiting behind it.', hint: 'Find a sliding piece check or attack that forces the leader out of the way.' },
  { key: 'discoveredAttack', tag: 'Discovery', title: 'Unleash a Discovered Attack!', prompt: 'Move one piece out of the way to unmask a devastating threat behind it!', hint: 'Check which of your sliding pieces is x-raying an unprotected target.' },
  { key: 'deflection', tag: 'Deflection', title: 'Lure the Defender Away!', prompt: 'Overload or pull the key defender off its critical job!', hint: 'A forcing capture or check forces their guard to abandon its square.' },
  { key: 'trappedPiece', tag: 'Trapped Piece', title: 'Catch the Stranded Piece!', prompt: 'One of your opponent’s pieces ran out of safe squares. Win it!', hint: 'Close off its last retreat square or attack it directly.' },
  { key: 'sacrifice', tag: 'Sacrifice', title: 'Find the Winning Sacrifice!', prompt: 'Don’t shy away from giving up material to shatter their position!', hint: 'Calculate a bold capture or check that strips away king safety.' },
  { key: 'hangingPiece', tag: 'Hanging Piece', title: 'Grab the Unprotected Piece!', prompt: 'Your opponent slipped and left a piece undefended — punish it cleanly!', hint: 'Count attackers vs defenders on every loose opponent piece.' },
  { key: 'attackingF2F7', tag: 'Target f7/f2', title: 'Smash the Weakest Square!', prompt: 'Their king’s weakest pawn (f7/f2) is vulnerable right now — press the attack!', hint: 'Combine your pieces straight against f7 or f2.' },
  { key: 'advantage', tag: 'Tactical Shot', title: 'Punish the Real-Game Mistake!', prompt: 'Your opponent just slipped in a real game. Find the strongest continuation!', hint: 'Start by checking captures, checks, and undefended pieces.' },
  { key: 'crushing', tag: 'Crushing Shot', title: 'Seize a Decisive Advantage!', prompt: 'One sharp move flips this game completely in your favor.', hint: 'Look for the most forcing move that gains material or wrecks king safety.' },
];

const PACK_BY_OPENING = REAL_GAME_PACK as Record<string, RealGameChallengeEntry[]>;

function formatOpeningTagLabel(rawTag: string, fallbackName: string): string {
  if (!rawTag) return fallbackName;
  return rawTag.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

function buildRealGameChallenge(
  lesson: OpeningLesson,
  entry: RealGameChallengeEntry
): ResolvedOpeningChallenge | null {
  if (entry.moves.length < 2) return null;
  const oppUci = entry.moves[0]!;
  const bestUci = entry.moves[1]!;

  const oppRes = applyMoveToFen(entry.fen, oppUci.slice(0, 2), oppUci.slice(2, 4), oppUci[4] as PromotionPiece | undefined);
  if (!oppRes) return null;
  const fenBefore = oppRes.fen;
  const color: Color = fenBefore.split(/\s+/)[1] === 'b' ? 'black' : 'white';
  const bestRes = applyMoveToFen(fenBefore, bestUci.slice(0, 2), bestUci.slice(2, 4), bestUci[4] as PromotionPiece | undefined);
  if (!bestRes) return null;

  const fullMove = Number(fenBefore.split(/\s+/)[5]) || 1;
  const themeSet = new Set(entry.themes);
  const meta =
    THEME_COACH_META.find((m) => themeSet.has(m.key)) ??
    THEME_COACH_META[THEME_COACH_META.length - 1]!;

  // Build readable SAN follow-up line from the remaining Stockfish-verified moves.
  const sanParts: string[] = [];
  let traceFen = bestRes.fen;
  for (let i = 2; i < entry.moves.length; i++) {
    const u = entry.moves[i]!;
    const turn = traceFen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
    const mv = Number(traceFen.split(/\s+/)[5]) || fullMove;
    const step = applyMoveToFen(traceFen, u.slice(0, 2), u.slice(2, 4), u[4] as PromotionPiece | undefined);
    if (!step) break;
    sanParts.push(turn === 'white' ? `${mv}. ${step.san}` : i === 2 ? `${mv}... ${step.san}` : step.san);
    traceFen = step.fen;
  }

  const tagLabel = formatOpeningTagLabel(entry.openingTag, lesson.name);
  const oppLabel = color === 'white' ? `...${oppRes.san}` : oppRes.san;
  const isMate = themeSet.has('mateIn1') || themeSet.has('mateIn2') || themeSet.has('mate');
  const fromPiece = bestRes.san[0] === 'O' ? 'castling' : bestRes.san;

  return {
    id: `${lesson.id}-rg-${entry.id}`,
    source: 'real-game',
    rating: entry.rating,
    tag: meta.tag,
    moveNumber: fullMove,
    lastOppSan: oppRes.san,
    title: meta.title,
    situation: `From a real ${tagLabel} game (~${entry.rating}): your opponent just played ${oppLabel}. ${
      isMate
        ? 'Their king safety just collapsed — calculate the forcing finish!'
        : `Look for a sharp ${meta.tag.toLowerCase()} tactic to punish this mistake immediately.`
    }`,
    prompt: meta.prompt,
    hint: `${meta.hint} Watch the piece on ${bestUci.slice(0, 2)}.`,
    explanation: `${fullMove}${color === 'white' ? '.' : '...'} ${fromPiece} is the winning continuation from this real ${tagLabel} game! ${
      sanParts.length > 0
        ? `Follow the forcing sequence carefully to convert your ${meta.tag.toLowerCase()}.`
        : 'It seizes a decisive advantage immediately.'
    }`,
    followUp: sanParts.length > 0 ? sanParts.join(' ') : undefined,
    avoid: `Avoid passive moves that let your opponent recover from ${oppLabel}.`,
    san: bestRes.san,
    uci: bestRes.uci,
    from: bestUci.slice(0, 2),
    to: bestUci.slice(2, 4),
    color,
    fenBefore,
    fenAfter: bestRes.fen,
    lastOppMove: [oppUci.slice(0, 2), oppUci.slice(2, 4)],
    isCapture: bestRes.isCapture,
    isCheck: bestRes.isCheck,
    isCastle: bestRes.san.startsWith('O-O'),
  };
}

const challengesCache = new Map<string, ResolvedOpeningChallenge[]>();

/**
 * Builds 10 interactive real-game challenges for every opening lesson (50 × 10 = 500 total):
 * 2 handcrafted coach scenarios + 8 Stockfish-verified real-game Lichess opening puzzles.
 */
export function resolveOpeningChallenges(
  lesson: OpeningLesson,
  steps: ResolvedOpeningStep[] = resolveOpeningSteps(lesson)
): ResolvedOpeningChallenge[] {
  const cached = challengesCache.get(lesson.id);
  if (cached) return cached;

  const custom = CUSTOM_CHALLENGE_SPECS[lesson.id];
  const resolved: ResolvedOpeningChallenge[] = [];

  if (custom) {
    custom.forEach((spec, idx) => {
      if (spec.line && spec.line.length > 0) {
        let fen = getStartingFen();
        let prevMove: { from: string; to: string; san: string } | undefined;

        for (let i = 0; i < spec.line.length; i++) {
          const targetSan = spec.line[i]!;
          const color: Color = fen.split(/\s+/)[1] === 'b' ? 'black' : 'white';
          const found = findMoveForSan(fen, targetSan);
          if (!found) break;

          if (i === spec.line.length - 1) {
            resolved.push({
              id: `${lesson.id}-ch-${idx + 1}`,
              source: 'scenario',
              tag: spec.tag,
              moveNumber: Math.floor(i / 2) + 1,
              lastOppSan: prevMove?.san,
              title: spec.title,
              situation: spec.situation,
              prompt: spec.prompt,
              hint: spec.hint,
              explanation: spec.explanation,
              followUp: spec.followUp,
              avoid: spec.avoid,
              san: targetSan,
              uci: found.uci,
              from: found.from,
              to: found.to,
              color,
              fenBefore: fen,
              fenAfter: found.fenAfter,
              lastOppMove: prevMove ? [prevMove.from, prevMove.to] : undefined,
              isCapture: found.isCapture,
              isCheck: found.isCheck,
              isCastle: targetSan.startsWith('O-O'),
            });
          } else {
            prevMove = { from: found.from, to: found.to, san: targetSan };
            fen = found.fenAfter;
          }
        }
        return;
      }

      if (spec.stepIdx !== undefined) {
        const step = steps[spec.stepIdx];
        if (!step) return;
        const prev = steps[step.ply - 2];
        resolved.push({
          id: `${lesson.id}-ch-${idx + 1}`,
          source: 'scenario',
          tag: spec.tag,
          moveNumber: Math.ceil(step.ply / 2),
          lastOppSan: prev?.san,
          title: spec.title,
          situation: spec.situation,
          prompt: spec.prompt,
          hint: spec.hint,
          explanation: spec.explanation,
          followUp: spec.followUp,
          avoid: spec.avoid,
          san: step.san,
          uci: step.uci,
          from: step.from,
          to: step.to,
          color: step.color,
          fenBefore: step.fenBefore,
          fenAfter: step.fenAfter,
          lastOppMove: prev ? [prev.from, prev.to] : undefined,
          isCapture: step.isCapture,
          isCheck: step.isCheck,
          isCastle: step.isCastle,
        });
      }
    });
  }

  const realEntries = PACK_BY_OPENING[lesson.id] ?? [];
  realEntries.forEach((entry) => {
    if (resolved.length >= CHALLENGES_PER_OPENING) return;
    const built = buildRealGameChallenge(lesson, entry);
    if (built) resolved.push(built);
  });

  challengesCache.set(lesson.id, resolved);
  return resolved;
}

export type OpeningChallengeProgress = Record<string, number>; // openingId -> best count solved cleanly (0..2)

export function loadOpeningChallengeProgress(): OpeningChallengeProgress {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHALLENGE_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as OpeningChallengeProgress;
  } catch {
    return {};
  }
}

export function saveOpeningChallengeScore(openingId: string, cleanSolved: number): OpeningChallengeProgress {
  const prev = loadOpeningChallengeProgress();
  const next: OpeningChallengeProgress = {
    ...prev,
    [openingId]: Math.max(prev[openingId] ?? 0, cleanSolved),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CHALLENGE_PROGRESS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}
