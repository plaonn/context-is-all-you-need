import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  rowsToLinks,
  moveTargets,
  subtree,
  liftedChildren,
  toRows,
} from "../client/idea-edit";
const nodes = [
  { id: "a", parent: null, title: "A" },
  { id: "b", parent: "a", title: "B" },
  { id: "c", parent: "b", title: "C" },
  { id: "d", parent: "a", title: "D" },
  { id: "e", parent: null, title: "E" },
  { id: "orphan", parent: "missing", title: "Orphan" },
];
test("link rows drop empty rows, default the label to the host, flag bad URLs", () => {
  const ok = rowsToLinks([
    { label: " issue ", url: " https://tracker.example.com/issues/42 " },
    { label: "", url: "" },
    { label: "", url: "https://example.com/doc" },
  ]);
  assert.deepEqual(ok.links, [
    { label: "issue", url: "https://tracker.example.com/issues/42" },
    { label: "example.com", url: "https://example.com/doc" },
  ]);
  assert.deepEqual(ok.errors, [null, null, null]);
  const bad = rowsToLinks([
    { label: "x", url: "not a url" },
    { label: "label only", url: "" },
  ]);
  assert.deepEqual(bad.errors, ["url", "url"]);
  assert.deepEqual(
    toRows([{ label: "l", url: "https://example.com" }]),
    [{ label: "l", url: "https://example.com" }],
  );
});
test("move targets leave out the node and its descendants", () => {
  assert.deepEqual([...subtree(nodes, "b")].sort(), ["b", "c"]);
  const targets = moveTargets(nodes, "b");
  assert.deepEqual(
    targets.map((t) => [t.id, t.depth, t.current]),
    [
      ["a", 0, true],
      ["d", 1, false],
      ["e", 0, false],
      ["orphan", 0, false],
    ],
  );
  assert.equal(moveTargets(nodes, "a").some((t) => t.id === "c"), false);
});
test("deleting lifts only direct children", () => {
  assert.deepEqual(liftedChildren(nodes, "a"), ["b", "d"]);
  assert.deepEqual(liftedChildren(nodes, "c"), []);
});
