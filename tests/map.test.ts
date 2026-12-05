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
