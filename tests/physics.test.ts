import { test } from "node:test";
import assert from "node:assert/strict";
import { fit, separate } from "../client/physics";
test("overlapping cards receive separating force", () => {
  const a = { x: 0, y: 0, vx: 0, vy: 0 },
    b = { x: 20, y: 5, vx: 0, vy: 0 };
  separate(a, b, 1);
  assert.ok(a.vx !== 0 || a.vy !== 0);
  assert.equal(a.vx + b.vx, 0);
  assert.equal(a.vy + b.vy, 0);
});
test("fit centers a small graph in available area", () => {
  const p = [
    { x: 0, y: 0, vx: 0, vy: 0 },
    { x: 200, y: 100, vx: 0, vy: 0 },
  ];
  const f = fit(p, 600, 500);
  assert.ok(f.scale > 0.3 && f.scale <= 1.2);
  for (const a of p) {
    assert.ok(a.x * f.scale + f.x > 0 && a.x * f.scale + f.x < 600);
    assert.ok(a.y * f.scale + f.y > 0 && a.y * f.scale + f.y < 500);
  }
});
test("dragged point remains pinned through force ticks and session copy", async () => {
  const { pin, integrate, radial } = await import("../client/physics");
  let p = pin({ x: 0, y: 0, vx: 5, vy: 4 }, 123, 234);
  for (let i = 0; i < 100; i++) {
    p.vx += 12;
    p.vy -= 8;
    radial(p, { x: 0, y: 0, vx: 0, vy: 0 }, 300, 1);
    integrate(p);
  }
  assert.deepEqual([p.x, p.y, p.fx, p.fy], [123, 234, 123, 234]);
  const reopened = { ...p };
  integrate(reopened);
  assert.deepEqual([reopened.x, reopened.y], [123, 234]);
});
