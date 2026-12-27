import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ARROW_HUE,
  arrowColorForHue,
  buildBoardArrowGeometry,
  highlightColorForKey,
} from '../index.js';

type Point = { x: number; y: number };

/** Extract ordered (x, y) vertices from an SVG path string containing M/L/Z commands. */
function pathPoints(path: string): Point[] {
  const nums = Array.from(path.matchAll(/-?\d+(?:\.\d+)?/g), (m) => Number(m[0]));
  const pts: Point[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push({ x: nums[i]!, y: nums[i + 1]! });
  }
  return pts;
}

describe('Board arrow geometry (Chess.com parity)', () => {
  it('renders a straight arrow (e2 -> e4, white) with 36% start offset, 22u shaft, 52u head width, 36u head length, and tip at exact e4 center', () => {
    const geo = buildBoardArrowGeometry({ orig: 'e2', dest: 'e4', brush: 'best' }, 'white');
    expect(geo).not.toBeNull();

    // Board is 800x800 (100u/square): e2 = (450, 650), e4 = (450, 450)
    const shaft = pathPoints(geo!.shaftPath);
    const head = pathPoints(geo!.headPath);
    const outline = pathPoints(geo!.outlinePath);

    // Tip sits at exact e4 center (0% end inset)
    expect(head[0]).toEqual({ x: 450, y: 450 });

    // 36% start offset from e2 center (450, 650) toward e4 (up = -y)
    expect(shaft[0]).toEqual({ x: 450, y: 614 });
    expect(geo!.originPoint).toEqual({ x: 450, y: 614 });

    // 36% head length (36u): neck at y = 450 + 36 = 486
    expect(shaft[1]).toEqual({ x: 450, y: 486 });
    expect(head[1]!.y).toBeCloseTo(486, 1);
    expect(head[2]!.y).toBeCloseTo(486, 1);

    // 52% head width (52u total, ±26u from centerline)
    const headWidth = Math.hypot(head[1]!.x - head[2]!.x, head[1]!.y - head[2]!.y);
    expect(headWidth).toBeCloseTo(52, 1);

    // 22% shaft width (22u total, ±11u from centerline)
    expect(geo!.outlinePath.trim().endsWith('Z')).toBe(true);
    const tailHalfLeft = outline[0]!;
    const tailHalfRight = outline[outline.length - 1]!;
    const shaftWidth = Math.hypot(
      tailHalfLeft.x - tailHalfRight.x,
      tailHalfLeft.y - tailHalfRight.y
    );
    expect(shaftWidth).toBeCloseTo(22, 1);
  });

  it('clamps start offset gracefully for a 1-square straight arrow (e2 -> e3) while keeping a non-degenerate shaft', () => {
    const geo = buildBoardArrowGeometry({ orig: 'e2', dest: 'e3', brush: 'best' }, 'white');
    expect(geo).not.toBeNull();

    // e2 = (450, 650), e3 = (450, 550); headLength = 36 => neck at y = 586
    const shaft = pathPoints(geo!.shaftPath);
    const head = pathPoints(geo!.headPath);

    expect(head[0]).toEqual({ x: 450, y: 550 });
    expect(shaft[1]).toEqual({ x: 450, y: 586 });

    const start = shaft[0]!;
    const neck = shaft[1]!;
    expect(start.x).toBe(450);
    expect(start.y).toBeLessThanOrEqual(650);
    expect(start.y).toBeGreaterThan(neck.y);

    const shaftLength = Math.hypot(neck.x - start.x, neck.y - start.y);
    expect(shaftLength).toBeGreaterThan(0);
    expect(geo!.outlinePath.trim().endsWith('Z')).toBe(true);
  });

  it('renders a vertical-first knight arrow (g1 -> f3, white) with 2-square leg first, 90° bend, 36% start offset, 22u shaft, 52u head width, and tip at f3', () => {
    const geo = buildBoardArrowGeometry({ orig: 'g1', dest: 'f3', brush: 'best' }, 'white');
    expect(geo).not.toBeNull();

    const shaft = pathPoints(geo!.shaftPath);
    const head = pathPoints(geo!.headPath);
    const outline = pathPoints(geo!.outlinePath);

    expect(shaft).toHaveLength(3);
    expect(shaft[0]).toEqual({ x: 650, y: 714 });
    expect(geo!.originPoint).toEqual({ x: 650, y: 714 });
    expect(shaft[1]).toEqual({ x: 650, y: 550 });
    expect(shaft[2]).toEqual({ x: 586, y: 550 });

    expect(head[0]).toEqual({ x: 550, y: 550 });
    const headWidth = Math.hypot(head[1]!.x - head[2]!.x, head[1]!.y - head[2]!.y);
    expect(headWidth).toBeCloseTo(52, 1);

    const startLeft = outline[0]!;
    const startRight = outline[outline.length - 1]!;
    expect(Math.hypot(startLeft.x - startRight.x, startLeft.y - startRight.y)).toBeCloseTo(22, 1);
    expect(geo!.outlinePath.trim().endsWith('Z')).toBe(true);
  });

  it('renders a horizontal-first knight arrow (g1 -> e2, white) with 2-square leg first, 90° bend, 36% start offset, 22u shaft, 52u head width, and tip at e2', () => {
    const geo = buildBoardArrowGeometry({ orig: 'g1', dest: 'e2', brush: 'best' }, 'white');
    expect(geo).not.toBeNull();

    const shaft = pathPoints(geo!.shaftPath);
    const head = pathPoints(geo!.headPath);
    const outline = pathPoints(geo!.outlinePath);

    expect(shaft).toHaveLength(3);
    expect(shaft[0]).toEqual({ x: 614, y: 750 });
    expect(geo!.originPoint).toEqual({ x: 614, y: 750 });
    expect(shaft[1]).toEqual({ x: 450, y: 750 });
    expect(shaft[2]).toEqual({ x: 450, y: 686 });

    expect(head[0]).toEqual({ x: 450, y: 650 });
    const headWidth = Math.hypot(head[1]!.x - head[2]!.x, head[1]!.y - head[2]!.y);
    expect(headWidth).toBeCloseTo(52, 1);

    const startLeft = outline[0]!;
    const startRight = outline[outline.length - 1]!;
    expect(Math.hypot(startLeft.x - startRight.x, startLeft.y - startRight.y)).toBeCloseTo(22, 1);
    expect(geo!.outlinePath.trim().endsWith('Z')).toBe(true);
  });
});

describe('Multi-color arrow brushes and highlight colors', () => {
  const HEX_RE = /^#[0-9a-f]{6}$/i;

  it('resolves user and modifier arrow brushes via arrowColorForHue', () => {
    const modBrushes = ['mod-green', 'mod-red', 'mod-blue', 'mod-orange'] as const;
    const colors = modBrushes.map((brush) => arrowColorForHue(DEFAULT_ARROW_HUE, brush));

    for (const color of colors) {
      expect(color).toMatch(HEX_RE);
    }
    expect(new Set(colors).size).toBe(modBrushes.length);
    for (const brush of modBrushes) {
      expect(arrowColorForHue(210, brush)).toBe(arrowColorForHue(DEFAULT_ARROW_HUE, brush));
    }

    // 'user' brush follows user's arrowHue just like 'best'
    expect(arrowColorForHue(DEFAULT_ARROW_HUE, 'user')).toBe(
      arrowColorForHue(DEFAULT_ARROW_HUE, 'best')
    );
    expect(arrowColorForHue(210, 'user')).toBe(arrowColorForHue(210, 'best'));
  });

  it('resolves distinct hex highlight colors for red, orange, blue, and green keys', () => {
    const keys = ['red', 'orange', 'blue', 'green'] as const;
    const colors = keys.map((key) => highlightColorForKey(key));

    for (const color of colors) {
      expect(color).toMatch(HEX_RE);
    }
    expect(new Set(colors).size).toBe(keys.length);
  });
});
