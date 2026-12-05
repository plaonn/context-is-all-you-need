export type Point = { x: number; y: number; vx: number; vy: number };
export function separate(a: Point, b: Point, alpha: number) {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  // Cards are 130 px wide and can grow to about 90 px tall.
  const overlapX = 150 - Math.abs(dx),
    overlapY = 110 - Math.abs(dy);
  if (overlapX <= 0 || overlapY <= 0) return;
  if (overlapX / 150 < overlapY / 110) {
    const force = overlapX * 0.08 * alpha * (dx >= 0 ? 1 : -1);
    a.vx += force;
    b.vx -= force;
  } else {
    const force = overlapY * 0.08 * alpha * (dy >= 0 ? 1 : -1);
    a.vy += force;
    b.vy -= force;
  }
}
export function fit(points: Point[], width: number, height: number) {
  if (!points.length) return { scale: 1, x: 0, y: 0 };
  const minX = Math.min(...points.map((p) => p.x)) - 80,
    maxX = Math.max(...points.map((p) => p.x)) + 80,
    minY = Math.min(...points.map((p) => p.y)) - 65,
    maxY = Math.max(...points.map((p) => p.y)) + 100;
  const scale = Math.max(
    0.3,
    Math.min(1.2, (width - 24) / (maxX - minX), (height - 65) / (maxY - minY)),
  );
  return {
    scale,
    x: width / 2 - ((minX + maxX) / 2) * scale,
    y: (height - 40) / 2 - ((minY + maxY) / 2) * scale,
  };
}
