export type Point = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number;
  fy?: number;
};
export function separate(
  a: Point,
  b: Point,
  alpha: number,
  projectA = false,
  projectB = false,
) {
  const dx = a.x - b.x,
    dy = a.y - b.y;
  // Cards are 130 px wide and can grow to about 90 px tall.
  const width = projectA || projectB ? 205 : 150;
  const height = projectA || projectB ? 145 : 110;
  const overlapX = width - Math.abs(dx),
    overlapY = height - Math.abs(dy);
  if (overlapX <= 0 || overlapY <= 0) return;
  if (overlapX / width < overlapY / height) {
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

export function pin(point: Point, x: number, y: number): Point {
  return { ...point, x, y, fx: x, fy: y, vx: 0, vy: 0 };
}
export function integrate(point: Point) {
  if (point.fx !== undefined && point.fy !== undefined) {
    point.x = point.fx;
    point.y = point.fy;
    point.vx = 0;
    point.vy = 0;
    return;
  }
  point.vx *= 0.8;
  point.vy *= 0.8;
  point.x += point.vx;
  point.y += point.vy;
}
export function radial(
  point: Point,
  center: Point,
  radius: number,
  alpha: number,
) {
  if (point.fx !== undefined) return;
  const dx = point.x - center.x,
    dy = point.y - center.y,
    d = Math.max(1, Math.hypot(dx, dy)),
    f = ((radius - d) * 0.018 * alpha) / d;
  point.vx += dx * f;
  point.vy += dy * f;
}
export function fitCenter(
  points: Point[],
  center: Point,
  width: number,
  height: number,
) {
  const x = Math.max(180, ...points.map((p) => Math.abs(p.x - center.x) + 100)),
    y = Math.max(110, ...points.map((p) => Math.abs(p.y - center.y) + 90));
  const scale = Math.max(
    0.2,
    Math.min(1.15, (width - 24) / (2 * x), (height - 60) / (2 * y)),
  );
  return {
    scale,
    x: width / 2 - center.x * scale,
    y: (height - 40) / 2 - center.y * scale,
  };
}
