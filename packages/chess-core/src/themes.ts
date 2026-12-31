import type {
  BoardTheme,
  BoardThemeId,
  MoveClassification,
  PieceSetId,
  PieceSetMeta,
  SoundPackId,
  SoundPackMeta,
} from './types.js';

export const BRILLIANT_CYAN = '#1baca6';
export const BRILLIANT_CYAN_BRIGHT = '#26c2a3';

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'classic-green',
    name: 'Classic Green',
    lightSquare: '#eeeed2',
    darkSquare: '#769656',
    coordLight: '#769656',
    coordDark: '#eeeed2',
    lastMoveLight: 'rgba(246, 246, 105, 0.72)',
    lastMoveDark: 'rgba(186, 202, 43, 0.72)',
    selected: 'rgba(246, 246, 105, 0.65)',
    border: '#262421',
  },
  {
    id: 'walnut',
    name: 'Tournament Walnut',
    lightSquare: '#f0d9b5',
    darkSquare: '#b58863',
    coordLight: '#b58863',
    coordDark: '#f0d9b5',
    lastMoveLight: 'rgba(205, 210, 106, 0.65)',
    lastMoveDark: 'rgba(170, 162, 58, 0.65)',
    selected: 'rgba(20, 85, 30, 0.45)',
    border: '#4e3927',
  },
  {
    id: 'slate-blue',
    name: 'Slate Blue',
    lightSquare: '#dee3e6',
    darkSquare: '#8ca2ad',
    coordLight: '#6b818c',
    coordDark: '#dee3e6',
    lastMoveLight: 'rgba(27, 172, 166, 0.35)',
    lastMoveDark: 'rgba(27, 172, 166, 0.42)',
    selected: 'rgba(38, 194, 163, 0.45)',
    border: '#323c42',
  },
  {
    id: 'icy-sea',
    name: 'Icy Sea',
    lightSquare: '#d8e9ef',
    darkSquare: '#5f8fa6',
    coordLight: '#4b778c',
    coordDark: '#e6f4f9',
    lastMoveLight: 'rgba(255, 213, 79, 0.45)',
    lastMoveDark: 'rgba(255, 213, 79, 0.38)',
    selected: 'rgba(38, 194, 163, 0.48)',
    border: '#2a414d',
  },
  {
    id: 'newspaper',
    name: 'Newspaper',
    lightSquare: '#f3f1ed',
    darkSquare: '#8e8a84',
    coordLight: '#6d6a65',
    coordDark: '#f3f1ed',
    lastMoveLight: 'rgba(191, 171, 90, 0.5)',
    lastMoveDark: 'rgba(191, 171, 90, 0.5)',
    selected: 'rgba(27, 172, 166, 0.4)',
    border: '#45433f',
  },
  {
    id: 'tournament-dark',
    name: 'Tournament Dark',
    lightSquare: '#647568',
    darkSquare: '#3d4d42',
    coordLight: '#dce6df',
    coordDark: '#c5d4c9',
    lastMoveLight: 'rgba(181, 206, 94, 0.42)',
    lastMoveDark: 'rgba(181, 206, 94, 0.42)',
    selected: 'rgba(38, 194, 163, 0.45)',
    border: '#202621',
  },
  {
    id: 'marble',
    name: 'Carrara Marble',
    lightSquare: '#e6e3dd',
    darkSquare: '#72807a',
    coordLight: '#5a6661',
    coordDark: '#ebe8e2',
    lastMoveLight: 'rgba(167, 207, 128, 0.55)',
    lastMoveDark: 'rgba(143, 186, 102, 0.52)',
    selected: 'rgba(27, 172, 166, 0.45)',
    border: '#383d3b',
  },
  {
    id: 'dusk-purple',
    name: 'Dusk Purple',
    lightSquare: '#e4dff0',
    darkSquare: '#7d6c9e',
    coordLight: '#625280',
    coordDark: '#efeaf7',
    lastMoveLight: 'rgba(247, 202, 87, 0.45)',
    lastMoveDark: 'rgba(247, 202, 87, 0.42)',
    selected: 'rgba(38, 194, 163, 0.45)',
    border: '#3b334c',
  },
  {
    id: 'coral-sand',
    name: 'Coral Sand',
    lightSquare: '#f5e6d8',
    darkSquare: '#b87660',
    coordLight: '#8c5340',
    coordDark: '#faf0e6',
    lastMoveLight: 'rgba(235, 208, 101, 0.5)',
    lastMoveDark: 'rgba(219, 188, 72, 0.48)',
    selected: 'rgba(27, 172, 166, 0.42)',
    border: '#57362b',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Cyan',
    lightSquare: '#474f54',
    darkSquare: '#2b3136',
    coordLight: '#b9c6ce',
    coordDark: '#9aaab3',
    lastMoveLight: 'rgba(27, 172, 166, 0.38)',
    lastMoveDark: 'rgba(27, 172, 166, 0.45)',
    selected: 'rgba(38, 194, 163, 0.52)',
    border: '#191d20',
  },
];

export const BOARD_THEME_MAP: Record<BoardThemeId, BoardTheme> = Object.fromEntries(
  BOARD_THEMES.map((t) => [t.id, t])
) as Record<BoardThemeId, BoardTheme>;

export const PIECE_SETS: PieceSetMeta[] = [
  {
    id: 'brilliant-hd',
    name: 'Project Brilliant',
    author: 'Project Brilliant',
    license: 'Custom HD',
    ext: 'webp',
  },
  {
    id: 'brilliant-classic',
    name: 'Brilliant Classic',
    author: 'Uray M. János · refined by Project Brilliant',
    license: 'CC BY-SA',
    ext: 'svg',
  },
  { id: 'chessnut', name: 'Chessnut', author: 'Alexis Luengas', license: 'Apache-2.0', ext: 'svg' },
  { id: 'merida', name: 'Merida', author: 'Armando Hernandez Marroquin', license: 'GPL-2.0+', ext: 'svg' },
  { id: 'spatial', name: 'Spatial', author: 'Maurizio Monge', license: 'MIT', ext: 'svg' },
  { id: 'fantasy', name: 'Fantasy', author: 'Maurizio Monge', license: 'MIT', ext: 'svg' },
  { id: 'pirouetti', name: 'Pirouetti', author: 'pirouetti', license: 'AGPL-3.0+', ext: 'svg' },
];

export const PIECE_SET_MAP: Record<PieceSetId, PieceSetMeta> = Object.fromEntries(
  PIECE_SETS.map((s) => [s.id, s])
) as Record<PieceSetId, PieceSetMeta>;

/** Returns the public asset URL for a chess piece in the selected piece set. */
export function getPieceAssetUrl(pieceSetId: PieceSetId, pieceCode: string): string {
  const ext = PIECE_SET_MAP[pieceSetId]?.ext ?? 'svg';
  return `/pieces/${pieceSetId}/${pieceCode}.${ext}`;
}

export const SOUND_PACKS: SoundPackMeta[] = [
  {
    id: 'classic',
    name: 'Classic Board',
    description: 'Real recorded acoustic game cues',
    license: 'AGPL-3.0+',
  },
  {
    id: 'piano',
    name: 'Concert Piano',
    description: 'Real recorded piano move cues',
    license: 'AGPL-3.0+',
  },
  {
    id: 'muted',
    name: 'Muted',
    description: 'Play silently with no audio cues',
    license: 'None',
  },
];

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  bgTint: string;
  textColor: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    color: '#1baca6',
    bgTint: 'rgba(27, 172, 166, 0.16)',
    textColor: '#56e3dc',
  },
  great: {
    id: 'great',
    label: 'Great',
    symbol: '!',
    color: '#5c8bb0',
    bgTint: 'rgba(92, 139, 176, 0.18)',
    textColor: '#98c1e3',
  },
  tricky: {
    id: 'tricky',
    label: 'Tricky',
    symbol: '!?',
    color: '#a855f7',
    bgTint: 'rgba(168, 85, 247, 0.16)',
    textColor: '#d8b4fe',
  },
  best: {
    id: 'best',
    label: 'Best',
    symbol: '★',
    color: '#96bc4b',
    bgTint: 'rgba(150, 188, 75, 0.16)',
    textColor: '#b6d976',
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    symbol: '✓',
    color: '#96bc4b',
    bgTint: 'rgba(150, 188, 75, 0.12)',
    textColor: '#c0dc8c',
  },
  good: {
    id: 'good',
    label: 'Good',
    symbol: '•',
    color: '#96af8b',
    bgTint: 'rgba(150, 175, 139, 0.12)',
    textColor: '#c2d1ba',
  },
  book: {
    id: 'book',
    label: 'Book',
    symbol: 'B',
    color: '#b8906d',
    bgTint: 'rgba(184, 144, 109, 0.16)',
    textColor: '#ddbfa3',
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#f7c631',
    bgTint: 'rgba(247, 198, 49, 0.16)',
    textColor: '#f9d96f',
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    symbol: '?',
    color: '#e58f2a',
    bgTint: 'rgba(229, 143, 42, 0.16)',
    textColor: '#f5b05f',
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    symbol: '×',
    color: '#ee6452',
    bgTint: 'rgba(238, 100, 82, 0.16)',
    textColor: '#f59a8e',
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    symbol: '??',
    color: '#ca3431',
    bgTint: 'rgba(202, 52, 49, 0.18)',
    textColor: '#f27977',
  },
};

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'tricky',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];
