// Stands in for `@getpaseo/plugin/client` and its UI kit in the preview build.
import { useEffect, useMemo, useState } from "react";
import { Text } from "react-native";
import { projects, identityKey } from "./fixture";

const at = new Date(Date.now() - 20 * 60_000).toISOString();
const byPath = new Map(projects.map((p) => [`/fixture/${p.key}`, p]));
const paseoProjects = projects.map((p) => ({
  ref: { key: p.key },
  hostId: "preview",
  rootPath: `/fixture/${p.key}`,
  displayName: p.title,
}));
const threads = projects.flatMap((p) =>
  p.threads.map((thread, i) => ({ ...thread, project: p.key, id: p.key + i })),
);
const workspaces = threads.map((t) => ({
  ref: { key: "w" + t.id },
  project: { key: t.project },
  name: t.title,
  title: t.title,
  lastPromptAt: at,
  metadata: { "ciayn.node": { project: t.project, node: t.node } },
}));
const agents = threads.map((t) => ({
  ref: { key: "a" + t.id },
  id: "a" + t.id,
  hostId: "preview",
  workspace: { key: "w" + t.id },
  title: t.title,
  status: t.status,
  lastActivityAt: at,
  metadata: {
    "ciayn.summary": {
      state: t.state,
      line: t.line,
      source: t.source ?? "self",
    },
  },
}));
const answers: Record<string, (input: { paths: string[] }) => unknown> = {
  "map.read": () => ({
    projects: projects.map((p) => ({
      key: p.key,
      title: p.title,
      nodes: p.nodes.map(([id, parent, title, status]) => ({
        id,
        parent,
        title,
        status,
        links: [],
        created: at,
        updated: at,
        notes: "Illustrative fixture note.",
      })),
    })),
  }),
  "project.identities": ({ paths }) =>
    Object.fromEntries(
      paths.map((path) => {
        const { key } = byPath.get(path)!;
        const remote = identityKey(key).slice("remote:".length);
        return [path, { key, remote, root: path }];
      }),
    ),
};
export const useRpc = (rpc: { name: string }) =>
  useMemo(
    () => async (input: { paths: string[] }) => {
      // `?broken`: the map cannot be read.
      if ((globalThis as any).location.search === "?broken")
        throw new Error("Fixture map read failure");
      const answer = answers[rpc.name];
      if (!answer) throw new Error("The preview is read-only");
      return answer(input);
    },
    [rpc.name],
  );
const refs = <T extends { ref: unknown }>(list: T[]) => {
  const result = list.map((x) => x.ref);
  return () => result;
};
const find =
  <T extends { ref: { key: string } }>(list: T[]) =>
  (ref: { key: string }) =>
    list.find((x) => x.ref.key === ref.key) ?? null;
export const useProjects = refs(paseoProjects),
  useProject = find(paseoProjects),
  useWorkspaces = refs(workspaces),
  useWorkspace = find(workspaces),
  useAgents = refs(agents),
  useAgent = find(agents);
export const usePaseo = () => ({});

// Device settings kept in the preview page's own localStorage.
const key = "ciayn-preview/map-layout";
export function useSettings() {
  const read = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const [raw, setRaw] = useState(read);
  const values = useMemo(() => (raw ? JSON.parse(raw) : { pins: {} }), [raw]);
  return {
    status: "ready" as const,
    revision: raw ?? "missing",
    values,
    saving: false,
    saveError: null,
    reload: async () => setRaw(read()),
    save: async (next: unknown) => {
      const text = JSON.stringify(next);
      try {
        localStorage.setItem(key, text);
      } catch {
        return false;
      }
      setRaw(text);
      return true;
    },
  };
}
export const defineTranslations = (x: {
  resources: { en: Record<string, string>; ko: Record<string, string> };
}) => ({ ...x.resources, message: (k: string) => k });
export const useTranslation = (m: {
  en: Record<string, string>;
  ko: Record<string, string>;
}) => {
  const table = (globalThis as any).location.hash === "#ko" ? m.ko : m.en;
  return { t: (k: string) => table[k] ?? k };
};
const glyphs: Record<string, string> = {
  LayoutGrid: "▦",
  Plus: "＋",
  ZoomIn: "🔍+",
  ZoomOut: "🔍−",
  Maximize: "⛶",
};
export const Icon = ({ name, color }: { name: string; color: string }) => (
  <Text style={{ color }}>{glyphs[name] ?? name}</Text>
);
export const openExternalUrl = () => {};

// `__focus(false)` stands for another route covering this screen.
export function useActionScope(_name: string, { active }: { active: boolean }) {
  const [focused, setFocused] = useState(true);
  useEffect(() => {
    Object.assign(globalThis, { __focus: setFocused });
  }, []);
  return active && focused ? {} : null;
}
