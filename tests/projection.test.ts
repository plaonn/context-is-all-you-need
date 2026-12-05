import { test } from "node:test";
import assert from "node:assert/strict";
import {
  badge,
  nodeLink,
  backgroundGroups,
  projectIdentity,
  urgent,
  liveIdeaPaths,
} from "../client/projection";
import { tailSummary } from "../server/summary";
const agent = (v: Record<string, unknown> = {}) =>
  ({
    ref: { key: "a" },
    workspace: { key: "w" },
    parentAgent: null,
    status: "idle",
    attentionReason: null,
    metadata: {},
    lastActivityAt: "2026-01-01T00:00:00Z",
    ...v,
  }) as any;
const ws = (v: Record<string, unknown> = {}) =>
  ({
    ref: { key: "w" },
    project: { key: "project" },
    background: false,
    metadata: {},
    ...v,
  }) as any;
test("badge order preserves errors and report semantics", () => {
  assert.equal(
    badge(agent({ status: "error", attentionReason: "permission" })),
    "Error",
  );
  assert.equal(
    badge(agent({ attentionReason: "permission" })),
    "Approval needed",
  );
  assert.equal(
    badge(
      agent({ metadata: { "ciayn.summary": { state: "needs-decision" } } }),
    ),
    "Decision needed",
  );
  assert.equal(
    badge(
      agent({
        attentionReason: "finished",
        metadata: { "ciayn.summary": { source: "self", state: "done" } },
      }),
    ),
    "Done",
  );
  assert.equal(badge(agent({ attentionReason: "finished" })), "Review needed");
  assert.equal(
    urgent([agent({ status: "running" }), agent({ status: "error" })])?.status,
    "error",
  );
});
test("workspace link is inherited with explicit agent override", () => {
  const w = ws({ metadata: { "ciayn.node": { project: "p", node: "n" } } });
  assert.deepEqual(nodeLink(w, agent()), { project: "p", node: "n" });
  assert.deepEqual(
    nodeLink(
      w,
      agent({ metadata: { "ciayn.node": { project: "p", node: "other" } } }),
    ),
    { project: "p", node: "other" },
  );
  assert.equal(nodeLink(ws()), null);
});
test("recognition merges known local remotes and keeps unreadable other hosts separate", () => {
  const p = (hostId: string, rootPath: string) => ({ hostId, rootPath }) as any;
  const ids = {
    "/a": { key: "k", remote: "example.com/a/b", root: "/a" },
    "/b": { key: "k", remote: "example.com/a/b", root: "/b" },
  };
  assert.equal(
    projectIdentity(p("local", "/a"), "local", ids),
    projectIdentity(p("local", "/b"), "local", ids),
  );
  assert.notEqual(
    projectIdentity(p("other", "/b"), "local", ids),
    projectIdentity(p("local", "/b"), "local", ids),
  );
});
test("background folds routine work, lifts urgent work, keeps children under regular parent", () => {
  const regular = ws(),
    background = ws({ ref: { key: "bg" }, background: true });
  const parent = agent(),
    child = agent({
      ref: { key: "child" },
      workspace: { key: "bg" },
      parentAgent: { key: "a" },
      status: "error",
    }),
    waiting = agent({
      ref: { key: "wait" },
      workspace: { key: "bg" },
      attentionReason: "permission",
    }),
    idle = agent({ ref: { key: "idle" }, workspace: { key: "bg" } });
  const result = backgroundGroups(
    [regular, background],
    [parent, child, waiting, idle],
  );
  assert.equal(result.count, 1);
  assert.deepEqual(
    result.lifted.map((a) => a.ref.key),
    ["child", "wait"],
  );
  assert.equal(result.attached.has("child"), true);
});
test("tail removes fenced code and JSON, keeps readable last paragraph and limits length", () => {
  const item = (text: string) => [
    { turnId: "t", item: { type: "assistant_message", text } },
  ];
  assert.equal(
    tailSummary(
      item('First paragraph\n\n```js\nsecret()\n```\n\n{"x": 1}'),
      "t",
      "idle",
      null,
    )?.line,
    "First paragraph",
  );
  assert.equal(
    tailSummary(item('```json\n{"x":1}\n```'), "t", "idle", null)?.line,
    "",
  );
  assert.equal(
    tailSummary(item("X".repeat(200)), "t", "idle", null)?.line.length,
    140,
  );
});

test("live idea paths keep only ancestors and fold sibling branches", () => {
  const nodes = [
    { id: "root", parent: null },
    { id: "live", parent: "root" },
    { id: "sibling", parent: "root" },
    { id: "child", parent: "live" },
  ];
  const result = liveIdeaPaths(nodes, new Set(["live"]));
  assert.deepEqual([...result.visible].sort(), ["live", "root"]);
  assert.equal(result.hidden.get("root"), 1);
  assert.equal(result.hidden.get("live"), 1);
});

test("background finished does not require review without a self report", () => {
  const base = agent({
    attentionReason: "finished",
    metadata: { "ciayn.summary": { state: "needs-review", source: "tail" } },
  });
  assert.equal(badge(base, true), "Idle");
  assert.equal(badge(base, false), "Review needed");
  assert.equal(
    badge(
      agent({
        metadata: {
          "ciayn.summary": { state: "needs-review", source: "self" },
        },
      }),
      true,
    ),
    "Review needed",
  );
  assert.equal(
    badge(agent({ attentionReason: "permission" }), true),
    "Approval needed",
  );
  assert.equal(badge(agent({ status: "error" }), true), "Error");
});
test("discard malformed tail fragments observed in real rows", () => {
  for (const text of [
    "ploy.enabled and candidate/review enabled toggles…",
    "atomic replace). It never stores `error.output`…",
    "closes). One side effect: a bold-only line such as `**Note**`…",
  ])
    assert.equal(
      tailSummary(
        [{ turnId: "t", item: { type: "assistant_message", text } }],
        "t",
        "idle",
        null,
      )?.line,
      "",
    );
});

test("urgent background child from another project is lifted in its own project", () => {
  const regular = ws({ ref: { key: "w" }, project: { key: "p1" } }),
    background = ws({
      ref: { key: "bg" },
      background: true,
      project: { key: "p2" },
    });
  const parent = agent(),
    child = agent({
      ref: { key: "child" },
      workspace: { key: "bg" },
      parentAgent: { key: "a" },
      metadata: { "ciayn.summary": { state: "needs-review", source: "self" } },
    });
  const r = backgroundGroups([regular, background], [parent, child]);
  assert.deepEqual(
    r.lifted.map((a) => a.ref.key),
    ["child"],
  );
});
