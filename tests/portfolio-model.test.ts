import { test } from "node:test";
import assert from "node:assert/strict";
import {
  branches,
  overviewLayout,
  type PortfolioFacts,
} from "../client/portfolio-model";

const node = (id: string, parent: string | null = null) => ({
  id,
  parent,
  title: id,
});
const tree = [
  node("a"),
  node("b", "a"),
  node("c", "b"),
  node("d", "a"),
  node("e"),
  node("f"),
];
const ids = (tasks: PortfolioFacts["tasks"], limit = 3) => {
  const result = branches(tree, tasks, limit);
  return {
    ...result,
    rows: result.rows.map((r) => `${r.node.id}:${r.depth}`),
  };
};

test("an active nested child keeps its ancestors; the rest is counted", () => {
  assert.deepEqual(ids({ c: "in_progress" }), {
    rows: ["a:0", "b:1", "c:2"],
    more: 0,
    collapsed: 3,
  });
});

test("tasks beyond the limit are counted, not listed or reordered", () => {
  assert.deepEqual(ids({ c: "in_progress", e: "in_review", f: "in_review" }, 2), {
    rows: ["a:0", "b:1", "c:2", "e:0"],
    more: 1,
    collapsed: 1,
  });
});

test("nothing is shown without an explicit task state", () => {
  assert.deepEqual(ids({}), { rows: [], more: 0, collapsed: 6 });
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
