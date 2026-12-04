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
  const request = { background: false, tools: [], appendSystemPrompt: [] };
  const out = await hooks.get("agent.open.before")!({ request });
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
