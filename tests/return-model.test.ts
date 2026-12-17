import { test } from "node:test";
import assert from "node:assert/strict";
import {
  after,
  changedIds,
  commitsSince,
  firstParagraph,
  isLocal,
  projectLines,
  type Idea,
} from "../client/return-model";

const look = "2026-12-10T00:00:00Z",
  before = "2026-12-09T00:00:00Z",
  later = "2026-12-11T00:00:00Z";

test("nothing is changed without a last look", () => {
  assert.equal(after(later, look), true);
  assert.equal(after(before, look), false);
  assert.equal(after(later, null), false);
  assert.equal(after(later, undefined), false);
  assert.equal(after(null, look), false);
  assert.equal(after("garbage", look), false);
  assert.deepEqual(
    changedIds(
      [
        { id: "a", at: later },
        { id: "b", at: before },
        { id: "c", at: undefined },
      ],
      look,
    ),
    new Set(["a"]),
  );
  assert.equal(commitsSince([later, later, before], look), 2);
  assert.equal(commitsSince([later], null), null);
});

test("the local mark needs commits on no remote", () => {
  assert.equal(isLocal({ unpushed: 2 }), true);
  assert.equal(isLocal({ unpushed: 0 }), false);
  assert.equal(isLocal({ unpushed: null }), false);
  assert.equal(isLocal(null), false);
  assert.equal(isLocal(undefined), false);
});

const idea = (
  id: string,
  parent: string | null,
  status: string,
  notes = "",
  updated = before,
): Idea => ({ id, parent, title: id.toUpperCase(), status, notes, updated });
const git = {
  branch: {
    name: "main",
    head: { id: "x", at: later, subject: "Ship the overview" },
    recent: [later, later, before],
  },
  readme: { text: "An example app.", at: before },
};

test("project lines come in order, with sources and dates", () => {
  const lines = projectLines({
    nodes: [
      idea("a", null, "active"),
      idea("b", "a", "active", "Users lose uploads.\n\nMore detail."),
      idea("c", null, "blocked", "", later),
      idea("d", null, "blocked"),
    ],
    git,
    look,
  });
  assert.deepEqual(
    lines.map((l) => l.kind),
    ["why", "howFar", "blocked"],
  );
  assert.equal(lines[0].text, "Users lose uploads.");
  assert.equal(lines[0].node, "b");
  assert.equal(lines[0].inferred, true);
  assert.equal(lines[1].text, "Ship the overview");
  assert.equal(lines[1].source.label, "main");
  assert.equal(lines[1].since, 2);
  assert.equal(lines[2].text, "C, D");
  assert.equal(lines[2].node, "c");
  assert.equal(lines[2].inferred, false);
});

test("without active notes, why falls back to the README", () => {
  const lines = projectLines({ nodes: [idea("a", null, "idea", "x")], git, look: null });
  assert.equal(lines[0].kind, "why");
  assert.equal(lines[0].source.kind, "readme");
  assert.equal(lines[1].since, null);
});

test("lines with nothing behind them are dropped; unreadable git is named", () => {
  assert.deepEqual(projectLines({ nodes: [], git: undefined, look }), []);
  assert.deepEqual(
    projectLines({ nodes: [], git: null, look }).map((l) => l.kind),
    ["unreadable"],
  );
  assert.deepEqual(
    projectLines({
      nodes: [],
      git: { branch: null, readme: null },
      look,
    }),
    [],
  );
});

test("blocked ideas beyond three are counted", () => {
  const nodes = ["a", "b", "c", "d", "e"].map((id) => idea(id, null, "blocked"));
  const line = projectLines({ nodes, git: undefined, look })[0];
  assert.equal(line.text, "A, B, C +2");
});

test("first paragraphs are cut", () => {
  assert.equal(firstParagraph("\n\n one\ntwo \n\nthree"), "one two");
  const cut = firstParagraph("x".repeat(300), 10);
  assert.equal(cut.length, 10);
});
