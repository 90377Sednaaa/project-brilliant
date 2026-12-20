const PIECE_NAMES: Record<string, string> = {
  K: 'King',
  Q: 'Queen',
  R: 'Rook',
  B: 'Bishop',
  N: 'Knight',
  P: 'Pawn',
};

/**
 * Converts SAN chess notation (e.g., "Nxf7+", "O-O", "e8=Q#") into natural spoken English
 * suitable for Web Speech, Kokoro-82M, or Piper ONNX narration.
 */
export function sanToSpokenText(san: string): string {
  const cleaned = san.trim().replace(/[!?]+$/g, '');
  if (!cleaned) return '';

  const isCheckmate = cleaned.endsWith('#');
  const isCheck = cleaned.endsWith('+');
  let core = cleaned.replace(/[+#]+$/g, '');

  let spoken = '';
  if (core === 'O-O' || core === '0-0') {
    spoken = 'Castles kingside';
  } else if (core === 'O-O-O' || core === '0-0-0') {
    spoken = 'Castles queenside';
  } else {
    let promoText = '';
    const promoMatch = core.match(/=?([QRBN])$/i);
    if (promoMatch && promoMatch[1]) {
      const promoPiece = PIECE_NAMES[promoMatch[1].toUpperCase()] ?? promoMatch[1];
      promoText = `, promotes to ${promoPiece.toLowerCase()}`;
      core = core.slice(0, -promoMatch[0].length);
    }

    const isCapture = core.includes('x');
    const parts = core.split('x');
    if (isCapture && parts.length === 2) {
      const left = parts[0] ?? '';
      const dest = parts[1] ?? '';
      const firstChar = left[0] ?? '';
      if (PIECE_NAMES[firstChar]) {
        const disambig = left.slice(1);
        spoken = disambig
          ? `${PIECE_NAMES[firstChar]} on ${disambig} takes ${dest}`
          : `${PIECE_NAMES[firstChar]} takes ${dest}`;
      } else {
        spoken = left ? `${left} pawn takes ${dest}` : `Pawn takes ${dest}`;
      }
    } else {
      const firstChar = core[0] ?? '';
      if (PIECE_NAMES[firstChar]) {
        const rest = core.slice(1);
        if (rest.length === 2) {
          spoken = `${PIECE_NAMES[firstChar]} to ${rest}`;
        } else if (rest.length === 3) {
          spoken = `${PIECE_NAMES[firstChar]} on ${rest[0]} to ${rest.slice(1)}`;
        } else if (rest.length === 4) {
          spoken = `${PIECE_NAMES[firstChar]} on ${rest.slice(0, 2)} to ${rest.slice(2)}`;
        } else {
          spoken = `${PIECE_NAMES[firstChar]} ${rest}`;
        }
      } else {
        spoken = core;
      }
    }
    spoken += promoText;
  }

  if (isCheckmate) spoken += ', checkmate';
  else if (isCheck) spoken += ', check';
  return spoken;
}

export function formatSpokenCoachMessage(
  san: string,
  headline: string,
  explanation: string
): string {
  const moveText = sanToSpokenText(san);
  if (!moveText) return `${headline}. ${explanation}`;
  return `${moveText}. ${headline}. ${explanation}`;
}
