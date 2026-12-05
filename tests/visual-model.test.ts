import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSingleAgent } from "../client/work-nodes";
import { en, ko } from "../client/strings";
test("one agent merges into the workspace; multiple agents supply dots", () => {
  assert.deepEqual(mergeSingleAgent("w", ["a"]), {
    workspaceKey: "w",
    mergedAgent: "a",
    dotAgents: ["a"],
  });
  assert.deepEqual(mergeSingleAgent("w", ["a", "b"]).dotAgents, ["a", "b"]);
  assert.equal(mergeSingleAgent("w", ["a", "b"]).mergedAgent, null);
});
test("Korean and English cover the same nonempty translation keys", () => {
  assert.deepEqual(Object.keys(ko).sort(), Object.keys(en).sort());
  for (const value of [...Object.values(en), ...Object.values(ko)])
    assert.ok(value.trim());
});
