import { test } from "node:test";
import assert from "node:assert/strict";
import { selectActive, priority, orderedNodes } from "../client/view-model";
const nodes = [
  { id: "root", parent: null, title: "Root" },
  { id: "path", parent: "root", title: "Path" },
  { id: "sibling", parent: "root", title: "Sibling" },
  { id: "active", parent: "path", title: "Active" },
  { id: "other", parent: "path", title: "Other" },
  { id: "child", parent: "active", title: "Child" },
  { id: "grandchild", parent: "child", title: "Grandchild" },
  { id: "another-root", parent: null, title: "Another" },
];
const signal = (
  node: string,
  waiting = false,
  error = false,
  running = false,
) => ({ node, waiting, error, running });
test("active neighborhood retains ancestors and direct children, folding siblings", () => {
  const x = selectActive(nodes, [signal("active")]);
  assert.deepEqual([...x.visible].sort(), ["active", "child", "path", "root"]);
  assert.equal(x.hidden.get("root"), 1);
  assert.equal(x.hidden.get("path"), 1);
  assert.equal(x.hidden.get(null), 1);
  assert.equal(x.hidden.has("child"), false);
});
test("multiple active paths merge and ideas count only directly attached nodes", () => {
  const x = selectActive(nodes, [
    signal("active"),
    signal("sibling"),
    signal("active"),
  ]);
  assert.equal(x.active.size, 2);
  assert.equal(x.visible.has("sibling"), true);
  assert.equal(x.hidden.get("root"), undefined);
});
test("projects and nodes sort deterministically by urgency and title", () => {
  assert.deepEqual(
    [
      [],
      [signal("a", false, false, true)],
      [signal("a", false, true)],
      [signal("a", true)],
    ]
      .sort((a, b) => priority(a) - priority(b))
      .map(priority),
    [0, 1, 2, 3],
  );
  assert.deepEqual(
    orderedNodes(nodes.slice(0, 3)).map((n) => n.id),
    ["path", "root", "sibling"],
  );
});
