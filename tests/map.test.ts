import { test } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  MapStore,
  parseNode,
  writeNode,
  normalizeRemote,
  matchProject,
} from "../server/map";
import { tailSummary } from "../server/summary";
const example = {
  id: "01JF3Z8Q4M7V2K9N5T6W8X1Y2C",
  title: "Example",
  parent: null,
  status: "idea" as const,
  links: [],
  created: "2026-01-01T00:00:00Z",
  updated: "2026-01-01T00:00:00Z",
  notes: "Notes\n",
};
test("node round trip preserves unknown metadata and notes", () => {
  const parsed = parseNode(writeNode(example, { custom: { foo: "bar" } }));
  assert.deepEqual(parsed.extra.custom, { foo: "bar" });
  assert.equal(parsed.notes, example.notes);
  assert.equal(parsed.title, example.title);
});
test("remote normalization and ambiguous matching", () => {
  assert.equal(
    normalizeRemote(["git", "github.com:acme/app.git"].join("@")),
    "github.com/acme/app",
  );
  const p = {
    key: "a",
    title: "A",
    match: { remotes: ["github.com/acme/app"], paths: [] },
    nodes: [],
  };
  assert.equal(matchProject([p], "/x", "https://github.com/acme/app.git"), "a");
  assert.equal(
    matchProject(
      [p, { ...p, key: "b" }],
      "/x",
      ["git", "github.com:acme/app.git"].join("@"),
    ),
    null,
  );
});
test("summary uses the last assistant message of the requested turn", () => {
  const x = tailSummary(
    [
      { turnId: "a", item: { type: "assistant_message", text: "Hello" } },
      { turnId: "b", item: { type: "assistant_message", text: "other" } },
    ],
    "a",
    "idle",
    "finished",
  );
  assert.equal(x?.line, "Hello");
  assert.equal(x?.state, "needs-review");
  assert.equal(tailSummary([], "a", "idle", null), null);
});
test("writes and commits only the target node; refuses dirty updates", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ciayn-test-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
  try {
    git("init");
    git("config", "user.name", "Example");
    git("config", "user.email", "test@example.com");
    await writeFile(path.join(dir, "ciayn.json"), '{"format":1}\n');
    await mkdir(path.join(dir, "projects", "a"), { recursive: true });
    await writeFile(path.join(dir, "projects", ".gitkeep"), "");
    await writeFile(
      path.join(dir, "projects", "a", "project.json"),
      JSON.stringify({
        key: "a",
        title: "A",
        match: { remotes: [], paths: [] },
      }),
    );
    git("add", ".");
    git("commit", "-m", "Initial");
    const store = new MapStore(dir);
    const n = await store.save({
      project: "a",
      title: "Test",
      parent: null,
      status: "idea",
      links: [],
      notes: "Some notes",
    });
    assert.equal((await store.list())[0].nodes[0].id, n.id);
    assert.match(git("log", "-1", "--format=%s").toString(), /Add map node/);
    const file = path.join(dir, "projects", "a", "nodes", n.id + ".md");
    await writeFile(file, (await readFile(file, "utf8")) + "dirty");
    await assert.rejects(
      store.save({ ...n, project: "a", id: n.id }),
      /uncommitted/,
    );
    assert.match(await readFile(file, "utf8"), /dirty$/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("first idea creates its project metadata in the same local commit", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ciayn-first-"));
  const source = await mkdtemp(path.join(tmpdir(), "ciayn-source-"));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-C", cwd, ...args], { stdio: "pipe" });
  try {
    git(dir, "init");
    git(dir, "config", "user.name", "Example");
    git(dir, "config", "user.email", "test@example.com");
    await writeFile(path.join(dir, "ciayn.json"), '{"format":1}\n');
    git(dir, "add", ".");
    git(dir, "commit", "-m", "Initial");
    git(source, "init");
    git(source, "remote", "add", "origin", "https://example.com/acme/app.git");
    const store = new MapStore(dir);
    const identity = (await store.identities([source]))[source];
    assert.equal(identity.remote, "example.com/acme/app");
    assert.deepEqual(await store.list(), []);
    const node = await store.save({
      project: identity.key,
      source: { title: "Example", path: source },
      title: "First",
      parent: null,
      status: "idea",
      links: [],
      notes: "",
    });
    const projects = await store.list();
    assert.equal(projects[0].nodes[0].id, node.id);
    const changed = git(
      dir,
      "show",
      "--format=",
      "--name-only",
      "HEAD",
    ).toString();
    assert.match(changed, /project\.json/);
    assert.match(changed, new RegExp(node.id));
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(source, { recursive: true, force: true });
  }
});
test("move commits a new parent and refuses a cycle", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ciayn-move-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
  try {
    git("init");
    git("config", "user.name", "Example");
    git("config", "user.email", "test@example.com");
    await writeFile(path.join(dir, "ciayn.json"), '{"format":1}\n');
    await mkdir(path.join(dir, "projects", "a"), { recursive: true });
    await writeFile(
      path.join(dir, "projects", "a", "project.json"),
      JSON.stringify({ key: "a", title: "A", match: { remotes: [], paths: [] } }),
    );
    git("add", ".");
    git("commit", "-m", "Initial");
    const store = new MapStore(dir);
    const base = { project: "a", status: "idea" as const, links: [], notes: "" };
    const a = await store.save({ ...base, title: "A", parent: null });
    const b = await store.save({ ...base, title: "B", parent: a.id });
    const c = await store.save({ ...base, title: "C", parent: null });
    await store.save({ ...b, project: "a", id: b.id, parent: c.id });
    assert.match(git("log", "-1", "--format=%s").toString(), /Move map node/);
    const moved = (await store.list())[0].nodes.find((n) => n.id === b.id);
    assert.equal(moved?.parent, c.id);
    await assert.rejects(
      store.save({ ...c, project: "a", id: c.id, parent: b.id }),
      /Parent cycle/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("delete lifts children to the parent in one commit and keeps extra keys", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ciayn-delete-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
  try {
    git("init");
    git("config", "user.name", "Example");
    git("config", "user.email", "test@example.com");
    await writeFile(path.join(dir, "ciayn.json"), '{"format":1}\n');
    await mkdir(path.join(dir, "projects", "a"), { recursive: true });
    await writeFile(
      path.join(dir, "projects", "a", "project.json"),
      JSON.stringify({ key: "a", title: "A", match: { remotes: [], paths: [] } }),
    );
    git("add", ".");
    git("commit", "-m", "Initial");
    const store = new MapStore(dir);
    const base = { project: "a", status: "idea" as const, links: [], notes: "" };
    const root = await store.save({ ...base, title: "Root", parent: null });
    const mid = await store.save({ ...base, title: "Mid", parent: root.id });
    const x = await store.save({ ...base, title: "X", parent: mid.id });
    const y = await store.save({ ...base, title: "Y", parent: mid.id });
    const yFile = path.join(dir, "projects", "a", "nodes", y.id + ".md");
    await writeFile(
      yFile,
      (await readFile(yFile, "utf8")).replace("---\n", "---\ncustom: kept\n"),
    );
    git("commit", "-am", "Custom key");
    const before = git("rev-list", "--count", "HEAD").toString().trim();
    const result = await store.remove({ project: "a", id: mid.id });
    assert.deepEqual(result.lifted.sort(), [x.id, y.id].sort());
    const nodes = (await store.list())[0].nodes;
    assert.equal(nodes.some((n) => n.id === mid.id), false);
    for (const id of [x.id, y.id])
      assert.equal(nodes.find((n) => n.id === id)?.parent, root.id);
    assert.equal(parseNode(await readFile(yFile, "utf8")).extra.custom, "kept");
    assert.equal(
      Number(git("rev-list", "--count", "HEAD").toString()),
      Number(before) + 1,
    );
    assert.match(git("log", "-1", "--format=%s").toString(), /Delete map node/);
    assert.equal(git("status", "--porcelain").toString(), "");
    const clean = await readFile(yFile, "utf8");
    await writeFile(yFile, clean + "dirty");
    await assert.rejects(
      store.remove({ project: "a", id: root.id }),
      /uncommitted/,
    );
    assert.equal(
      (await store.list())[0].nodes.some((n) => n.id === root.id),
      true,
    );
    await writeFile(yFile, clean);
    await store.remove({ project: "a", id: root.id });
    for (const id of [x.id, y.id])
      assert.equal(
        (await store.list())[0].nodes.find((n) => n.id === id)?.parent,
        null,
      );
    await assert.rejects(store.remove({ project: "a", id: root.id }), /not found/);
    await writeFile(yFile, (await readFile(yFile, "utf8")) + "dirty");
    await assert.rejects(store.remove({ project: "a", id: y.id }), /uncommitted/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
