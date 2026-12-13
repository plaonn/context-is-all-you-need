import { test } from "node:test";
import assert from "node:assert/strict";
import {
  branches,
  overviewLayout,
} from "../client/portfolio-model";
import { attention } from "../client/projection";

const tree = [
  ["a"],
  ["b", "a"],
  ["c", "b"],
  ["d", "a"],
  ["e"],
  ["f"],
].map(([id, parent]) => ({
  id,
  parent: parent ?? null,
  title: id,
  status: "idea",
}));
const ids = (active: string[], limit = 3) => {
  const nodes = tree.map((n) =>
    active.includes(n.id) ? { ...n, status: "active" } : n,
  );
  const result = branches(nodes, limit);
  return {
    ...result,
    rows: result.rows.map((r) => `${r.node.id}:${r.depth}`),
  };
};

test("an active nested child keeps its ancestors; the rest is counted", () => {
  assert.deepEqual(ids(["c"]), {
    rows: ["a:0", "b:1", "c:2"],
    more: 0,
    collapsed: 3,
  });
});

test("active ideas beyond the limit are counted, not reordered", () => {
  assert.deepEqual(ids(["c", "e", "f"], 2), {
    rows: ["a:0", "b:1", "c:2", "e:0"],
    more: 1,
    collapsed: 1,
  });
});

test("only the map's active status puts an idea on the overview", () => {
  for (const status of ["idea", "blocked", "done", "dropped"])
    assert.deepEqual(
      branches(
        tree.map((n) => ({ ...n, status })),
        3,
      ).rows,
      [],
    );
});

test("overview cards never overlap, wide or narrow", () => {
  for (const width of [340, 700, 1200]) {
    const { projects } = overviewLayout([[0, 1], [0], [], [0, 1, 2]], width);
    const boxes = projects.flatMap((p) => [p.root, ...p.rows]);
    for (const [i, a] of boxes.entries()) {
      assert.ok(a.x >= 0 && a.x + a.width <= width + 0.5);
      for (const b of boxes.slice(i + 1))
        assert.ok(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        );
    }
  }
});

test("only an explicit request counts as waiting for the owner", () => {
  const thread = (
    state: string,
    source: string,
    status = "idle",
    attentionReason: "finished" | "permission" | null = "finished",
  ) => ({
    status: status as "idle",
    attentionReason,
    metadata: { "ciayn.summary": { state, source } },
  });
  assert.deepEqual(
    attention([
      thread("needs-review", "self"),
      thread("needs-decision", "self"),
      thread("idle", "self", "running", "permission"),
    ]),
    { waiting: 3, errors: 0 },
  );
  assert.deepEqual(
    attention([
      thread("needs-review", "tail"),
      thread("done", "self"),
      thread("needs-review", "self", "running"),
      { status: "idle", attentionReason: "finished", metadata: {} },
      thread("in-progress", "tail", "error"),
    ]),
    { waiting: 0, errors: 1 },
  );
});
