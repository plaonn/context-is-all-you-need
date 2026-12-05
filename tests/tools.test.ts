import { test } from "node:test";
import { strict as assert } from "node:assert";
import contribute from "../index.server";
test("open hook supplies map tools and report writes caller metadata", async () => {
  const hooks = new Map<string, Function>();
  const writes: unknown[] = [];
  const server = {
    registerSettings: () => ({
      read: async () => ({ status: "ready", values: { path: "" } }),
    }),
    handle: () => {},
    addHook: (name: string, fn: Function) => {
      hooks.set(name, fn);
      return () => {};
    },
  };
  contribute(server as never);
  const request = {
    background: false,
    workspaceId: "workspace-1",
    tools: [],
    appendSystemPrompt: [],
  };
  const out = await hooks.get("agent.open.before")!(
    { request },
    {
      paseo: {
        workspaces: {
          ref: () => ({ refresh: async () => ({ background: false }) }),
        },
      },
    },
  );
  assert.deepEqual(
    out.tools.map((t: { name: string }) => t.name),
    [
      "ciayn_list",
      "ciayn_get",
      "ciayn_add",
      "ciayn_update",
      "ciayn_attach",
      "ciayn_propose",
      "ciayn_report",
    ],
  );
  const report = out.tools.find(
    (t: { name: string }) => t.name === "ciayn_report",
  );
  await report.execute(
    { state: "needs-review", line: "Review change" },
    {
      agent: { id: "agent-1" },
      paseo: {
        agents: {
          ref: () => ({ setMetadata: async (v: unknown) => writes.push(v) }),
        },
      },
    },
  );
  assert.deepEqual(Object.keys(writes[0] as object), ["ciayn.summary"]);
  assert.equal((writes[0] as any)["ciayn.summary"].source, "self");
});
test("attach and proposal write workspace metadata, never agent metadata", async () => {
  const { mkdtemp, writeFile, mkdir, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { default: path } = await import("node:path");
  const { execFileSync } = await import("node:child_process");
  const dir = await mkdtemp(path.join(tmpdir(), "ciayn-tools-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, ...args], { stdio: "pipe" });
  try {
    git("init");
    git("config", "user.name", "Example");
    git("config", "user.email", "test@example.com");
    await writeFile(path.join(dir, "ciayn.json"), '{"format":1}\n');
    await mkdir(path.join(dir, "projects", "a", "nodes"), { recursive: true });
    await writeFile(
      path.join(dir, "projects", "a", "project.json"),
      JSON.stringify({
        key: "a",
        title: "Example",
        match: { remotes: [], paths: [] },
      }),
    );
    await writeFile(
      path.join(dir, "projects", "a", "nodes", "node-1.md"),
      "---\nid: node-1\ntitle: Example\nparent: null\nstatus: idea\nlinks: []\ncreated: 2026-01-01\nupdated: 2026-01-01\n---\n",
    );
    git("add", ".");
    git("commit", "-m", "Initial");
    const hooks = new Map<string, Function>();
    const writes: unknown[] = [];
    contribute({
      registerSettings: () => ({
        read: async () => ({ status: "ready", values: { path: dir } }),
      }),
      handle: () => {},
      addHook: (name: string, fn: Function) => {
        hooks.set(name, fn);
        return () => {};
      },
    } as never);
    const out = await hooks.get("agent.open.before")!(
      {
        request: {
          background: false,
          workspaceId: "workspace-1",
          tools: [],
          appendSystemPrompt: [],
        },
      },
      {
        paseo: {
          workspaces: {
            ref: () => ({ refresh: async () => ({ background: false }) }),
          },
        },
      },
    );
    const ctx = {
      agent: { id: "agent-1", workspaceId: "workspace-1" },
      paseo: {
        workspaces: {
          ref: (id: string) => {
            assert.equal(id, "workspace-1");
            return { setMetadata: async (v: unknown) => writes.push(v) };
          },
        },
        agents: {
          ref: () => {
            throw Error("agent metadata must not be written");
          },
        },
      },
    };
    await out.tools
      .find((t: { name: string }) => t.name === "ciayn_attach")
      .execute({ project: "a", node: "node-1" }, ctx);
    await out.tools
      .find((t: { name: string }) => t.name === "ciayn_propose")
      .execute({ project: "a", node: "node-1" }, ctx);
    assert.deepEqual(writes, [
      { "ciayn.node": { project: "a", node: "node-1" } },
      { "ciayn.proposal": { project: "a", node: "node-1" } },
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("open hook leaves tools out of background agents and background workspaces", async () => {
  const hooks = new Map<string, Function>();
  contribute({
    registerSettings: () => ({
      read: async () => ({ status: "ready", values: { path: "" } }),
    }),
    handle: () => {},
    addHook: (name: string, fn: Function) => {
      hooks.set(name, fn);
      return () => {};
    },
  } as never);
  const open = hooks.get("agent.open.before")!;
  const context = (refresh: () => Promise<unknown>) => ({
    paseo: { workspaces: { ref: () => ({ refresh }) } },
  });
  const request = (workspaceId: string | null, background = false) => ({
    background,
    workspaceId,
    tools: [],
    appendSystemPrompt: [],
  });
  assert.equal(await open({ request: request(null, true) }), undefined);
  assert.equal(await open({ request: request(null) }), undefined);
  assert.equal(
    await open(
      { request: request("workspace-1") },
      context(async () => ({})),
    ),
    undefined,
  );
  assert.equal(await open({ request: request("workspace-1") }), undefined);
  assert.equal(
    await open(
      { request: request("workspace-1") },
      context(async () => ({ background: true })),
    ),
    undefined,
  );
  assert.equal(
    await open(
      { request: request("workspace-1") },
      context(async () => {
        throw Error("unavailable");
      }),
    ),
    undefined,
  );
  assert.equal(
    await open(
      { request: request("workspace-1") },
      context(async () => null),
    ),
    undefined,
  );
  const regular = await open(
    { request: request("workspace-1") },
    context(async () => ({ background: false })),
  );
  assert.equal(regular.tools.length, 7);
  const existing = {
    background: false,
    workspaceId: "workspace-1",
    tools: [{ name: "other" }],
    appendSystemPrompt: ["existing"],
  };
  const unchanged = await open(
    { request: existing },
    context(async () => ({ background: true })),
  );
  assert.equal(unchanged, undefined);
  assert.deepEqual(existing.tools, [{ name: "other" }]);
  assert.deepEqual(existing.appendSystemPrompt, ["existing"]);
  const attached = await open(
    { request: existing },
    context(async () => ({ background: false })),
  );
  assert.equal(attached.tools[0].name, "other");
  assert.equal(attached.appendSystemPrompt[0], "existing");
});
