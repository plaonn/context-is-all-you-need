import {
  defineAgentTool,
  type PluginHookContext,
  type PluginServerContext,
} from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  settings,
  mapRpc,
  identityRpc,
  matchRpc,
  saveRpc,
  deleteRpc,
  projectRpc,
  acceptRpc,
  gitRpc,
  link,
  status,
} from "./shared/contracts";
import { MapStore } from "./server/map";
import { tailSummary } from "./server/summary";
import { readAll, readProject, readWork } from "./server/git";
export default function contribute(server: PluginServerContext) {
  const config = server.registerSettings(settings);
  const starts = new Map<string, number>();
  let writeQueue: Promise<unknown> = Promise.resolve();
  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const next = writeQueue.then(operation, operation);
    writeQueue = next.catch(() => {});
    return next;
  }
  async function store() {
    const state = await config.read();
    if (state.status !== "ready") throw Error(state.error);
    if (!state.values.path)
      throw Error("Set the map repository path in plugin settings");
    return new MapStore(state.values.path);
  }
  const find = async (project: string, node: string) => {
    const p = (await (await store()).list()).find((p) => p.key === project);
    const n = p?.nodes.find((n) => n.id === node);
    if (!n) throw Error("Node not found");
    return n;
  };
  server.handle(mapRpc, async () => ({
    projects: await (await store()).list(),
  }));
  server.handle(identityRpc, async ({ paths }) =>
    (await store()).identities(paths),
  );
  // Needs no map repository: git alone is enough to show where work stands.
  server.handle(gitRpc, async ({ projects, workspaces }) => ({
    projects: await readAll(projects, readProject),
    workspaces: await readAll(workspaces, readWork),
  }));
  server.handle(matchRpc, async ({ paths }) => (await store()).match(paths));
  server.handle(saveRpc, async (input) =>
    serialize(async () => (await store()).save(input)),
  );
  server.handle(deleteRpc, async (input) =>
    serialize(async () => (await store()).remove(input)),
  );
  server.handle(projectRpc, async ({ title, path }) =>
    serialize(async () => (await store()).addProject(title, path)),
  );
  server.handle(
    acceptRpc,
    async ({ workspaceId, project, node }, { paseo }) => {
      await find(project, node);
      await paseo.workspaces.ref(workspaceId).setMetadata({
        "ciayn.node": { project, node },
        "ciayn.proposal": null,
      });
      return { ok: true };
    },
  );
  const target = z.object({ project: z.string(), node: z.string() });
  const update = z.object({
    project: z.string(),
    node: z.string(),
    title: z.string().min(1).optional(),
    status: status.optional(),
    links: z.array(link).optional(),
    notes: z.string().optional(),
  });
  const tools = [
    defineAgentTool({
      name: "ciayn_list",
      description: "List map projects and their nodes.",
      input: z.object({ project: z.string().optional() }),
      async execute({ project }) {
        const all = await (await store()).list();
        return {
          structuredContent: project
            ? all.filter((p) => p.key === project)
            : all,
        };
      },
    }),
    defineAgentTool({
      name: "ciayn_get",
      description: "Read a node, including notes and links.",
      input: target,
      async execute({ project, node }) {
        return { structuredContent: await find(project, node) };
      },
    }),
    defineAgentTool({
      name: "ciayn_add",
      description: "Create a map node under a parent, or at root.",
      input: z.object({
        project: z.string(),
        parent: z.string().nullable(),
        title: z.string().min(1),
        status: status.default("idea"),
        links: z.array(link).default([]),
        notes: z.string().default(""),
      }),
      async execute(input, { agent }) {
        return {
          structuredContent: await serialize(async () =>
            (await store()).save({
              ...input,
              source: {
                title: agent.cwd.split("/").filter(Boolean).at(-1) ?? "Project",
                path: agent.cwd,
              },
            }),
          ),
        };
      },
    }),
    defineAgentTool({
      name: "ciayn_update",
      description: "Update a node title, status, links or notes.",
      input: update,
      async execute({ project, node, ...changes }) {
        return {
          structuredContent: await serialize(async () => {
            const old = await find(project, node);
            return (await store()).save({
              ...old,
              ...changes,
              project,
              id: node,
            });
          }),
        };
      },
    }),
    defineAgentTool({
      name: "ciayn_attach",
      description:
        "Link this agent workspace to a node only when the user explicitly requests it.",
      input: target,
      async execute(input, { agent, paseo }) {
        await find(input.project, input.node);
        if (!agent.workspaceId) throw Error("Agent has no workspace");
        await paseo.workspaces
          .ref(agent.workspaceId)
          .setMetadata({ "ciayn.node": input });
        return { text: "Attached." };
      },
    }),
    defineAgentTool({
      name: "ciayn_propose",
      description:
        "Suggest a node for this workspace; the user must accept it.",
      input: z.union([
        target,
        z.object({
          project: z.string(),
          title: z.string().min(1),
          parent: z.string().nullable(),
        }),
      ]),
      async execute(input, { agent, paseo }) {
        if ("node" in input) await find(input.project, input.node);
        else if (input.parent) await find(input.project, input.parent);
        if (!agent.workspaceId) throw Error("Agent has no workspace");
        await paseo.workspaces
          .ref(agent.workspaceId)
          .setMetadata({ "ciayn.proposal": input });
        return { text: "Proposal saved for user review." };
      },
    }),
    defineAgentTool({
      name: "ciayn_report",
      description:
        "Report the current thread state and one-line user-facing summary.",
      input: z.object({
        state: z.enum([
          "needs-decision",
          "needs-review",
          "in-progress",
          "done",
          "idle",
        ]),
        line: z.string().min(1).max(240),
      }),
      async execute(input, { agent, paseo }) {
        await paseo.agents.ref(agent.id).setMetadata({
          "ciayn.summary": {
            ...input,
            source: "self",
            at: new Date().toISOString(),
          },
        });
        return { text: "Summary saved." };
      },
    }),
  ];
  // Background agents and agents in background workspaces are automation.
  // They get no map tools: nobody answers a tool prompt there. If the
  // workspace cannot be read, leave the tools out.
  async function automation(
    request: { background: boolean; workspaceId?: string | null },
    paseo: PluginHookContext["paseo"] | undefined,
  ) {
    if (request.background) return true;
    if (!request.workspaceId) return true;
    try {
      const workspace = await paseo!.workspaces
        .ref(request.workspaceId)
        .refresh();
      return !workspace || workspace.background !== false;
    } catch (error) {
      console.warn(
        "ciayn: workspace unavailable",
        error instanceof Error ? error.message : String(error),
      );
      return true;
    }
  }
  server.addHook("agent.open.before", async ({ request }, context) =>
    (await automation(request, context?.paseo))
      ? undefined
      : {
          ...request,
          tools: [...request.tools, ...tools],
          appendSystemPrompt: [
            ...(request.appendSystemPrompt ?? []),
            "Use ciayn_report to summarize what the user needs to know at the end of a turn. Its arguments are state (one of needs-decision, needs-review, in-progress, done, idle) and line (one sentence, at most 240 characters), for example ciayn_report({ state: \"needs-decision\", line: \"Pick one of two layouts\" }). Use ciayn_attach only when the user asks to attach this agent; otherwise use ciayn_propose.",
          ],
        },
  );
  server.addHook("agent.turn.before", async ({ agent, turnId }) => {
    if (turnId) starts.set(`${agent.id}:${turnId}`, Date.now());
  });
  server.addHook(
    "agent.turn.after",
    async ({ agent, turnId, outcome }, { paseo }) => {
      const key = `${agent.id}:${turnId}`;
      const start = starts.get(key);
      starts.delete(key);
      if (
        agent.background ||
        !turnId ||
        start === undefined ||
        outcome.kind !== "completed"
      )
        return;
      try {
        const handle = paseo.agents.ref(agent.id);
        const page = await handle.timeline.refetch({
          direction: "tail",
          limit: 1,
          wholeTurns: true,
        });
        const current = (await handle.refresh())?.agent;
        if (!current) return;
        const self = current.metadata?.["ciayn.summary"];
        if (
          self &&
          typeof self === "object" &&
          !Array.isArray(self) &&
          self.source === "self" &&
          typeof self.at === "string" &&
          start !== undefined &&
          Date.parse(self.at) >= start
        )
          return;
        const attention = current.requiresAttention
          ? (current.attentionReason ?? null)
          : null;
        const summary = tailSummary(
          page.entries,
          turnId,
          current.status,
          attention,
        );
        if (summary) await handle.setMetadata({ "ciayn.summary": summary });
      } catch (error) {
        console.warn(
          "ciayn: summary unavailable",
          error instanceof Error ? error.message : String(error),
        );
      }
    },
  );
  return () => {};
}
