/**
 * Deterministic organic shape helpers for the fluid player background.
 *
 * The background must never expose a geometric outline, so every soft light is
 * drawn from an irregular closed contour whose radius wobbles around a circle.
 * Paths are generated from a fixed seed, which keeps renders identical between
 * mounts and between iOS, Android and the web preview.
 */

export type FluidPoint = { x: number; y: number };

/** Multi-frequency wobble so the contour never looks like a wavy circle. */
function wobbleFactor(seed: number, index: number, amount: number) {
  const first = Math.sin(seed * 3.17 + index * 1.63);
  const second = Math.sin(seed * 5.71 + index * 2.91);
  const third = Math.cos(seed * 1.37 + index * 0.73);
  return 1 + amount * (first * 0.5 + second * 0.32 + third * 0.18);
}

export function organicPoints(seed: number, radius: number, pointCount = 9, wobble = 0.16): FluidPoint[] {
  const points: FluidPoint[] = [];
  for (let index = 0; index < pointCount; index += 1) {
    const angle = (index / pointCount) * Math.PI * 2;
    const currentRadius = radius * wobbleFactor(seed, index, wobble);
    points.push({ x: 50 + Math.cos(angle) * currentRadius, y: 50 + Math.sin(angle) * currentRadius });
  }
  return points;
}

/**
 * Builds a smooth closed cubic path through the given points using a
 * Catmull-Rom to Bezier conversion, so the contour reads as a liquid mass
 * instead of a polygon.
 */
export function closedCurvePath(points: FluidPoint[], tension = 1): string {
  if (points.length < 3) return "";
  const segments: string[] = [];
  const total = points.length;
  for (let index = 0; index < total; index += 1) {
    const previous = points[(index - 1 + total) % total];
    const current = points[index];
    const next = points[(index + 1) % total];
    const after = points[(index + 2) % total];
    const firstControl = {
      x: current.x + ((next.x - previous.x) / 6) * tension,
      y: current.y + ((next.y - previous.y) / 6) * tension,
    };
    const secondControl = {
      x: next.x - ((after.x - current.x) / 6) * tension,
      y: next.y - ((after.y - current.y) / 6) * tension,
    };
    if (index === 0) segments.push(`M${current.x.toFixed(2)} ${current.y.toFixed(2)}`);
    segments.push(
      `C${firstControl.x.toFixed(2)} ${firstControl.y.toFixed(2)} ${secondControl.x.toFixed(2)} ${secondControl.y.toFixed(2)} ${next.x.toFixed(2)} ${next.y.toFixed(2)}`,
    );
  }
  segments.push("Z");
  return segments.join(" ");
}

/**
 * Irregular soft mass used for one colour core of a blob. `cx`/`cy`/`r` are in
 * the 0..100 coordinate space of the blob viewBox.
 */
export function organicCorePath(seed: number, cx: number, cy: number, r: number, wobble = 0.18, pointCount = 9) {
  const points = organicPoints(seed, r, pointCount, wobble).map((point) => ({
    x: point.x - 50 + cx,
    y: point.y - 50 + cy,
  }));
  return closedCurvePath(points);
}
