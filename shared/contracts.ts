import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
export const settings = defineSettings({
  id: "map",
  scope: "host",
  version: 1,
  schema: z.object({ path: z.string().default("") }),
});
export const link = z.object({ label: z.string().min(1), url: z.url() });
export const status = z.enum(["idea", "active", "blocked", "done", "dropped"]);
export const node = z.object({
  id: z.string(),
  title: z.string(),
  parent: z.string().nullable(),
  status,
  links: z.array(link),
  created: z.string(),
  updated: z.string(),
  notes: z.string(),
});
export const project = z.object({
  key: z.string(),
  title: z.string(),
  match: z.object({ remotes: z.array(z.string()), paths: z.array(z.string()) }),
  nodes: z.array(node),
});
export const mapRpc = defineRpc({
  name: "map.read",
  input: z.object({}),
  output: z.object({ projects: z.array(project) }),
});
export const matchRpc = defineRpc({
  name: "map.match",
  input: z.object({ paths: z.array(z.string()) }),
  output: z.record(z.string(), z.string().nullable()),
});
export const identityRpc = defineRpc({
  name: "project.identities",
  input: z.object({ paths: z.array(z.string()) }),
  output: z.record(
    z.string(),
    z.object({
      key: z.string(),
      remote: z.string().nullable(),
      root: z.string(),
    }),
  ),
});
export const saveRpc = defineRpc({
  name: "node.save",
  input: z.object({
    project: z.string(),
    source: z.object({ title: z.string(), path: z.string() }).optional(),
    id: z.string().optional(),
    parent: z.string().nullable(),
    title: z.string().min(1),
    status,
    links: z.array(link),
    notes: z.string(),
  }),
  output: node,
});
export const projectRpc = defineRpc({
  name: "project.add",
  input: z.object({ title: z.string().min(1), path: z.string().min(1) }),
  output: z.string(),
});
export const acceptRpc = defineRpc({
  name: "proposal.accept",
  input: z.object({
    workspaceId: z.string(),
    project: z.string(),
    node: z.string(),
  }),
  output: z.object({ ok: z.boolean() }),
});
