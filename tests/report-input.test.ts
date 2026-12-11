import { test } from "node:test";
import { strict as assert } from "node:assert";
import contribute from "../index.server";

// Some providers call plugin tools through a generic wrapper and do not see
// the tool schema. They then guess the arguments from the injected
// instruction, which names the tool but not its arguments.
async function openHook() {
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
  return hooks.get("agent.open.before")!(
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
}

test("guessed report arguments fail validation", async () => {
  const out = await openHook();
  const report = out.tools.find(
    (t: { name: string }) => t.name === "ciayn_report",
  );
  for (const guess of [
    { summary: "Review done, waiting for a decision" },
    { line: "Review done, waiting for a decision" },
  ]) {
    const result = report.input.safeParse(guess);
    assert.equal(result.success, false);
    assert.ok(
      result.error.issues.some((i: { path: string[] }) => i.path[0] === "state"),
    );
  }
});

test("injected instruction states the report arguments", async () => {
  const out = await openHook();
  const prompt = out.appendSystemPrompt.join("\n");
  assert.match(prompt, /\bstate\b/);
  assert.match(prompt, /\bline\b/);
  for (const state of [
    "needs-decision",
    "needs-review",
    "in-progress",
    "done",
    "idle",
  ])
    assert.ok(prompt.includes(state), `prompt names state ${state}`);
});
