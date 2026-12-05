import { summaryLine } from "../shared/summary-text";
import { Graph } from "./graph";
import {
  badge as baseBadge,
  badgeOrder,
  urgent as baseUrgent,
  nodeLink,
  backgroundGroups,
  projectIdentity,
  relativeTime,
  liveIdeaPaths,
  type Badge,
} from "./projection";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
  useAgent,
  useAgents,
  useWorkspace,
  useProject,
  useProjects,
  useWorkspaces,
  usePaseo,
  useRpc,
  useSettings,
  type AgentRef,
  type WorkspaceRef,
  type ProjectRef,
  type PluginScreenProps,
} from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import {
  settings,
  mapRpc,
  identityRpc,
  saveRpc,
  type node,
} from "../shared/contracts";
import type { z } from "zod";
import type {
  PluginAgentSnapshot as Agent,
  PluginWorkspaceSnapshot as Workspace,
  PluginProjectSnapshot as PaseoProject,
} from "@getpaseo/plugin";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
type Node = z.infer<typeof node>;
function AgentObserver({
  refId,
  report,
}: {
  refId: AgentRef;
  report: (id: string, value: Agent | null) => void;
}) {
  const value = useAgent(refId);
  useEffect(() => {
    report(refId.key, value);
    return () => report(refId.key, null);
  }, [value, refId.key, report]);
  return null;
}
function WorkspaceObserver({
  refId,
  report,
}: {
  refId: WorkspaceRef;
  report: (id: string, value: Workspace | null) => void;
}) {
  const value = useWorkspace(refId);
  useEffect(() => {
    report(refId.key, value);
    return () => report(refId.key, null);
  }, [value, refId.key, report]);
  return null;
}
function ProjectObserver({
  refId,
  report,
}: {
  refId: ProjectRef;
  report: (id: string, value: PaseoProject | null) => void;
}) {
  const value = useProject(refId);
  useEffect(() => {
    report(refId.key, value);
    return () => report(refId.key, null);
  }, [value, refId.key, report]);
  return null;
}
function object(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}
export function MapSettings({ theme }: PluginSurfaceProps) {
  const s = useSettings(settings);
  const [path, setPath] = useState("");
  useEffect(() => {
    if (s.status === "ready") setPath(s.values.path);
  }, [s.status, s.status === "ready" ? s.revision : ""]);
  return (
    <View
      style={{
        padding: 20,
        backgroundColor: theme.colors.surface0,
        flex: 1,
        gap: 12,
      }}
    >
      <Text style={{ color: theme.colors.foreground }}>
        Map repository path on this host
      </Text>
      <TextInput
        value={path}
        onChangeText={setPath}
        autoCapitalize="none"
        style={{
          color: theme.colors.foreground,
          borderWidth: 1,
          borderColor: theme.colors.border,
          padding: 8,
        }}
      />
      <Pressable
        onPress={() => {
          if (s.status === "ready") void s.save({ path }, s.revision);
        }}
      >
        <Text style={{ color: theme.colors.accent }}>Save</Text>
      </Pressable>
      {s.saveError && (
        <Text style={{ color: theme.colors.statusDanger }}>{s.saveError}</Text>
      )}
    </View>
  );
}
type Group = {
  key: string;
  title: string;
  projects: PaseoProject[];
  nodes: Node[];
  workspaces: Workspace[];
  mapKey: string | null;
};
export function MapScreen(props: PluginScreenProps) {
  const c = props.theme.colors,
    paseo = usePaseo(),
    read = useRpc(mapRpc),
    identify = useRpc(identityRpc),
    save = useRpc(saveRpc);
  const agentRefs = useAgents({ where: (a) => a.status !== "closed" }),
    wsRefs = useWorkspaces({ where: (w) => !w.archivingAt }),
    projectRefs = useProjects();
  const [agents, setAgents] = useState<Record<string, Agent>>({}),
    [workspaces, setWorkspaces] = useState<Record<string, Workspace>>({}),
    [projects, setProjects] = useState<Record<string, PaseoProject>>({});
  const updateAgent = useCallback(
    (id: string, v: Agent | null) =>
      setAgents((old) => {
        if (old[id] === v || (!v && !old[id])) return old;
        const n = { ...old };
        if (v) n[id] = v;
        else delete n[id];
        return n;
      }),
    [],
  );
  const updateWs = useCallback(
    (id: string, v: Workspace | null) =>
      setWorkspaces((old) => {
        if (old[id] === v || (!v && !old[id])) return old;
        const n = { ...old };
        if (v) n[id] = v;
        else delete n[id];
        return n;
      }),
    [],
  );
  const updateProject = useCallback(
    (id: string, v: PaseoProject | null) =>
      setProjects((old) => {
        if (old[id] === v || (!v && !old[id])) return old;
        const n = { ...old };
        if (v) n[id] = v;
        else delete n[id];
        return n;
      }),
    [],
  );
  const result = useQuery({
    queryKey: ["ciayn", "map", props.host.id],
    queryFn: () => read({}),
  });
  const paths = useMemo(
    () =>
      Array.from(
        new Set(
          Object.values(projects)
            .filter((p) => p.hostId === props.host.id)
            .map((p) => p.rootPath),
        ),
      ).sort(),
    [projects, props.host.id],
  );
  const identities = useQuery({
    queryKey: ["ciayn", "identities", props.host.id, paths],
    queryFn: () => identify({ paths }),
    enabled: result.isSuccess && paths.length > 0,
  });
  const [filter, setFilter] = useState<string | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [collapsed, setCollapsed] = useState<Record<string, boolean>>({}),
    [error, setError] = useState(""),
    [absoluteTime, setAbsoluteTime] = useState(""),
    [showQuiet, setShowQuiet] = useState(false);
  const [editing, setEditing] = useState<{
    project: string;
    id?: string;
    parent: string | null;
    source?: { title: string; path: string };
  } | null>(null);
  const [title, setTitle] = useState(""),
    [notes, setNotes] = useState(""),
    [links, setLinks] = useState("[]"),
    [status, setStatus] = useState<Node["status"]>("idea");
  const badge = (a: Agent) =>
    baseBadge(a, !!workspaces[a.workspace.key]?.background);
  const urgent = (items: Agent[]) =>
    baseUrgent(items, (a) => !!workspaces[a.workspace.key]?.background);
  const list = Object.values(agents),
    allWs = Object.values(workspaces);
  const groups: Group[] = [];
  for (const p of Object.values(projects)) {
    const id = projectIdentity(p, props.host.id, identities.data ?? {});
    let g = groups.find((x) => x.key === id);
    if (!g) {
      g = {
        key: id,
        title: p.displayName,
        projects: [],
        nodes: [],
        workspaces: [],
        mapKey: null,
      };
      groups.push(g);
    }
    g.projects.push(p);
    if (p.hostId === props.host.id) {
      const info = identities.data?.[p.rootPath];
      if (info) {
        g.mapKey = info.key;
        g.nodes =
          result.data?.projects.find((x) => x.key === info.key)?.nodes ?? [];
      }
    }
  }
  for (const g of groups)
    g.workspaces = allWs.filter((w) =>
      g.projects.some((p) => p.ref.key === w.project.key),
    );
  const forWs = (w: Workspace) =>
    list.filter((a) => a.workspace.key === w.ref.key);
  const visibleAgents = (g: Group) =>
    list.filter((a) => g.workspaces.some((w) => w.ref.key === a.workspace.key));
  const live = (w: Workspace) => forWs(w).length > 0;
  function edit(
    g: Group,
    n?: Node,
    parent: string | null = null,
    copy = false,
  ) {
    const local = g.projects.find((p) => p.hostId === props.host.id);
    if (!g.mapKey || !local) {
      setError("This project has no identity on the selected host");
      return;
    }
    setEditing({
      project: g.mapKey,
      id: copy ? undefined : n?.id,
      parent: copy ? parent : (n?.parent ?? parent),
      source: { title: local.displayName, path: local.rootPath },
    });
    setTitle(n?.title ?? "");
    setNotes(n?.notes ?? "");
    setLinks(JSON.stringify(n?.links ?? [], null, 2));
    setStatus(n?.status ?? "idea");
  }
  async function action(fn: () => Promise<unknown>) {
    try {
      setError("");
      await fn();
      await result.refetch();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  const text = { color: c.foreground },
    muted = { color: c.foregroundMuted },
    input = {
      color: c.foreground,
      borderColor: c.border,
      borderWidth: 1,
      padding: 6,
    };
  const button = (label: string, fn: () => void) => (
    <Pressable accessibilityRole="button" onPress={fn} style={{ padding: 5 }}>
      <Text style={text}>{label}</Text>
    </Pressable>
  );
  function chip(value: Badge) {
    const color: Record<Badge, string> = {
      Error: c.statusDanger,
      "Approval needed": c.statusWarning,
      "Decision needed": c.statusWarning,
      "Review needed": c.statusWarning,
      Running: c.accent,
      Done: c.statusSuccess,
      Idle: c.foregroundMuted,
    };
    return (
      <View
        accessibilityLabel={value}
        accessibilityRole="image"
        style={{
          width: 9,
          height: 9,
          borderRadius: 3,
          backgroundColor: color[value],
          marginRight: 6,
          alignSelf: "center",
        }}
      />
    );
  }
  function agentRow(
    a: Agent,
    depth = 0,
    workspaceName?: string,
  ): React.ReactNode {
    const children = list.filter((x) => x.parentAgent?.key === a.ref.key);
    const descendants: Agent[] = [];
    const visited = new Set([a.ref.key]);
    const collect = (parent: Agent) => {
      for (const child of list.filter(
        (x) => x.parentAgent?.key === parent.ref.key,
      )) {
        if (visited.has(child.ref.key)) continue;
        visited.add(child.ref.key);
        descendants.push(child);
        collect(child);
      }
    };
    collect(a);
    const top = urgent(descendants);
    const key = "agent:" + a.ref.key;
    const summary = object(a.metadata["ciayn.summary"]);
    return (
      <View
        key={a.ref.key}
        style={{
          marginLeft: depth * 16,
          opacity:
            a.status === "idle" &&
            Date.now() - Date.parse(a.lastActivityAt) > 3 * 86400000
              ? 0.45
              : 1,
          padding: 4,
        }}
      >
        <Pressable
          onPress={() =>
            props.navigation?.openAgent({ agentId: a.id, serverId: a.hostId })
          }
          onLongPress={() =>
            setAbsoluteTime(new Date(a.lastActivityAt).toLocaleString())
          }
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {chip(badge(a))}
            <Text numberOfLines={1} style={{ ...text, flex: 1 }}>
              {workspaceName ? `${workspaceName} · ` : ""}
              {a.title ?? "Agent"} · {relativeTime(a.lastActivityAt)}
            </Text>
          </View>
          <Text numberOfLines={2} style={muted}>
            {summaryLine(summary)}
          </Text>
        </Pressable>
        {children.length > 0 &&
          button(
            `${collapsed[key] !== false ? "▸" : "▾"} ${children.length} children · ${top ? badge(top) : "Idle"}`,
            () => setCollapsed((s) => ({ ...s, [key]: s[key] === false })),
          )}
        {collapsed[key] === false &&
          children.map((x) => agentRow(x, depth + 1))}
      </View>
    );
  }
  function wsRow(g: Group, w: Workspace, idea?: string): React.ReactNode {
    const a = forWs(w).filter(
        (agent) =>
          !idea ||
          (nodeLink(w, agent)?.project === g.mapKey &&
            nodeLink(w, agent)?.node === idea),
      ),
      first = urgent(a),
      key = "ws:" + w.ref.key,
      rootAgents = a.filter(
        (x) =>
          !x.parentAgent || !a.some((p) => p.ref.key === x.parentAgent?.key),
      );
    const proposal = object(w.metadata["ciayn.proposal"]);
    return (
      <View
        key={w.ref.key}
        style={{
          marginLeft: 14,
          borderLeftWidth: 1,
          borderStyle: nodeLink(w) ? "solid" : "dashed",
          borderColor: c.foregroundMuted,
          paddingLeft: 8,
        }}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            top: 15,
            width: 8,
            borderTopWidth: 1,
            borderStyle: nodeLink(w) ? "solid" : "dashed",
            borderColor: c.foregroundMuted,
          }}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (filter !== g.key) {
              setFilter(g.key);
              setSelected("ws:" + w.ref.key);
            } else setCollapsed((s) => ({ ...s, [key]: s[key] === false }));
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {chip(first ? badge(first) : "Idle")}
            <Text style={{ ...text, flex: 1 }}>
              {w.title ?? w.name} ·{" "}
              {relativeTime(first?.lastActivityAt ?? w.lastPromptAt)}{" "}
              {a.length > 1
                ? badgeOrder
                    .map((b) => {
                      const n = a.filter((x) => badge(x) === b).length;
                      return n ? `${b} ${n}` : "";
                    })
                    .filter(Boolean)
                    .join(" / ")
                : ""}
            </Text>
          </View>
          <Text style={muted} numberOfLines={2}>
            {summaryLine(first?.metadata["ciayn.summary"])}
          </Text>
        </Pressable>
        {filter === g.key &&
          !nodeLink(w) &&
          button("Link to idea", () => setSelected("ws:" + w.ref.key))}
        {proposal.project === g.mapKey &&
          typeof proposal.node === "string" &&
          g.nodes.some((n) => n.id === proposal.node) &&
          button(
            "Accept idea proposal",
            () =>
              void action(() =>
                paseo.workspaces.ref(w.ref).setMetadata({
                  "ciayn.node": {
                    project: g.mapKey!,
                    node: String(proposal.node),
                  },
                  "ciayn.proposal": null,
                }),
              ),
          )}
        {proposal.project === g.mapKey &&
          typeof proposal.title === "string" &&
          button(
            `Accept new idea: ${proposal.title}`,
            () =>
              void action(async () => {
                const local = g.projects.find(
                  (p) => p.hostId === props.host.id,
                );
                if (!local || !g.mapKey)
                  throw Error("Project identity unavailable");
                const node = await save({
                  project: g.mapKey,
                  source: { title: local.displayName, path: local.rootPath },
                  parent:
                    typeof proposal.parent === "string"
                      ? proposal.parent
                      : null,
                  title: String(proposal.title),
                  status: "idea",
                  notes: "",
                  links: [],
                });
                try {
                  await paseo.workspaces.ref(w.ref).setMetadata({
                    "ciayn.node": { project: g.mapKey, node: node.id },
                    "ciayn.proposal": null,
                  });
                } catch (error) {
                  throw Error(
                    `Idea ${node.id} was created, but linking failed: ${String(error)}`,
                  );
                }
              }),
          )}
        {collapsed[key] === false && rootAgents.map((a) => agentRow(a, 1))}
      </View>
    );
  }
  function descendants(g: Group, id: string) {
    const ids = new Set([id]);
    for (let changed = true; changed; ) {
      changed = false;
      for (const n of g.nodes)
        if (n.parent && ids.has(n.parent) && !ids.has(n.id)) {
          ids.add(n.id);
          changed = true;
        }
    }
    return ids;
  }
  function ideaAgents(g: Group, id: string) {
    const ids = descendants(g, id);
    return visibleAgents(g).filter((a) => {
      const w = workspaces[a.workspace.key];
      const l = w && nodeLink(w, a);
      return l?.project === g.mapKey && ids.has(l.node);
    });
  }
  function attached(g: Group, id: string) {
    return g.workspaces.filter(
      (w) =>
        !w.background &&
        [nodeLink(w), ...forWs(w).map((a) => nodeLink(w, a))].some(
          (link) => link?.project === g.mapKey && link.node === id,
        ),
    );
  }
  function ideaRow(
    g: Group,
    n: Node,
    depth: number,
    visible: Set<string>,
    hidden: Map<string | null, number>,
    compact = false,
  ): React.ReactNode {
    const key = "idea:" + n.id,
      down = g.nodes
        .filter((x) => x.parent === n.id && visible.has(x.id))
        .sort((a, b) => a.title.localeCompare(b.title)),
      ag = ideaAgents(g, n.id),
      first = urgent(ag),
      ids = descendants(g, n.id),
      ws = g.workspaces.filter((w) => {
        const l = nodeLink(w);
        return l?.project === g.mapKey && ids.has(l.node);
      });
    return (
      <View
        key={n.id}
        style={{
          marginLeft: 14,
          padding: 4,
          paddingLeft: 10,
          borderLeftWidth: 1,
          borderColor: c.foregroundMuted,
          opacity: ["done", "dropped"].includes(n.status) ? 0.5 : 1,
        }}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            top: 15,
            width: 9,
            borderTopWidth: 1,
            borderColor: c.foregroundMuted,
          }}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setFilter(g.key);
            setSelected(n.id);
          }}
        >
          <Text style={text}>
            {n.status} · {n.title} · links {n.links.length} · ideas{" "}
            {ids.size - 1} · workspaces {ws.length} · agents {ag.length}
          </Text>
          <Text style={muted} numberOfLines={2}>
            {summaryLine(first?.metadata["ciayn.summary"])}
          </Text>
        </Pressable>
        {compact &&
          down.length > 0 &&
          button(collapsed[key] ? "▸" : "▾", () =>
            setCollapsed((s) => ({ ...s, [key]: !s[key] })),
          )}
        {attached(g, n.id)
          .filter((w) => filter || live(w))
          .map((w) => wsRow(g, w, n.id))}
        {!collapsed[key] &&
          down.map((x) => ideaRow(g, x, depth + 1, visible, hidden, compact))}
        {!compact && (hidden.get(n.id) ?? 0) > 0 && (
          <Text style={muted}>+{hidden.get(n.id)}</Text>
        )}
      </View>
    );
  }
  function projectBody(g: Group) {
    const ws = g.workspaces.filter((w) => !w.background),
      liveWs = ws.filter(live),
      bgAll = backgroundGroups(allWs, list),
      bg = {
        count: g.workspaces.filter((w) => w.background).length,
        waiting: visibleAgents(g).filter(
          (a) =>
            g.workspaces.some(
              (w) => w.background && w.ref.key === a.workspace.key,
            ) &&
            [
              "Error",
              "Approval needed",
              "Decision needed",
              "Review needed",
            ].includes(badge(a)),
        ).length,
        lifted: bgAll.lifted.filter((a) =>
          g.workspaces.some((w) => w.ref.key === a.workspace.key),
        ),
      },
      isSingle = filter === g.key;
    const direct = new Set(
      (isSingle ? ws : liveWs)
        .map((w) => nodeLink(w))
        .filter((x) => x?.project === g.mapKey)
        .map((x) => x!.node),
    );
    for (const w of isSingle ? ws : liveWs)
      for (const a of forWs(w)) {
        const link = nodeLink(w, a);
        if (link?.project === g.mapKey) direct.add(link.node);
      }
    const scoped = liveIdeaPaths(g.nodes, direct);
    const visible = isSingle
      ? new Set(g.nodes.map((n) => n.id))
      : scoped.visible;
    const hidden = isSingle ? new Map<string | null, number>() : scoped.hidden;
    const roots = g.nodes
      .filter((n) => visible.has(n.id) && (!n.parent || !visible.has(n.parent)))
      .sort((a, b) => a.title.localeCompare(b.title));
    const unattached = (isSingle ? ws : liveWs).filter(
      (w) =>
        !nodeLink(w) ||
        !g.nodes.some(
          (n) =>
            n.id === nodeLink(w)?.node && nodeLink(w)?.project === g.mapKey,
        ),
    );
    const chosen = g.nodes.find((n) => n.id === selected);
    const graphWs = g.workspaces.filter(
      (w) =>
        !w.background ||
        (nodeLink(w)?.project === g.mapKey &&
          g.nodes.some((n) => n.id === nodeLink(w)?.node)),
    );
    const chosenWs = graphWs.find((w) => "ws:" + w.ref.key === selected);
    const projectRoot = "project:" + g.key;
    const graphNodes = [
      { id: projectRoot, title: g.title, parent: null, status: "project" },
      ...g.nodes.map((n) => ({
        id: n.id,
        title: n.title,
        parent: n.parent ?? projectRoot,
        status: n.status,
      })),
      ...graphWs.map((w) => {
        const link = nodeLink(w);
        const linked =
          link?.project === g.mapKey && g.nodes.some((n) => n.id === link.node);
        return {
          id: "ws:" + w.ref.key,
          title: `${w.title ?? w.name} · ${relativeTime(urgent(forWs(w))?.lastActivityAt ?? w.lastPromptAt)}`,
          badge: urgent(forWs(w))
            ? badge(urgent(forWs(w))!)
            : ("Idle" as const),
          detail: [
            forWs(w).length > 1
              ? badgeOrder
                  .map((b) => {
                    const count = forWs(w).filter((a) => badge(a) === b).length;
                    return count ? `${b} ${count}` : "";
                  })
                  .filter(Boolean)
                  .join(" / ")
              : "",
            summaryLine(urgent(forWs(w))?.metadata["ciayn.summary"]),
          ]
            .filter(Boolean)
            .join(" · "),
          parent: linked ? link!.node : projectRoot,
          status: linked ? "workspace" : "unlinked workspace",
        };
      }),
      ...graphWs.flatMap((w) =>
        forWs(w).map((a) => ({
          id: "agent:" + a.ref.key,
          title: `${a.title ?? "Agent"} · ${relativeTime(a.lastActivityAt)}`,
          badge: badge(a),
          detail: summaryLine(a.metadata["ciayn.summary"]),
          parent:
            a.parentAgent &&
            list.some(
              (p) =>
                p.ref.key === a.parentAgent?.key &&
                graphWs.some((w) => w.ref.key === p.workspace.key),
            )
              ? "agent:" + a.parentAgent.key
              : nodeLink(w, a)?.node !== nodeLink(w)?.node &&
                  nodeLink(w, a)?.project === g.mapKey
                ? nodeLink(w, a)!.node
                : "ws:" + w.ref.key,
          status: badge(a),
        })),
      ),
    ];
    const first = urgent(visibleAgents(g));
    return (
      <View key={g.key} style={{ gap: 5 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flex: 1,
            }}
          >
            {chip(first ? badge(first) : "Idle")}
            <Text
              style={{
                ...text,
                fontWeight: "600",
                fontSize: 16,
                flexShrink: 1,
              }}
            >
              {g.title}
              {g.projects.every((p) => p.hostId !== props.host.id)
                ? ` (${g.projects[0].hostId})`
                : ""}{" "}
              ·{" "}
              {badgeOrder
                .map((b) => {
                  const n = visibleAgents(g).filter(
                    (a) => badge(a) === b,
                  ).length;
                  return n ? `${b} ${n}` : "";
                })
                .filter(Boolean)
                .join(" / ")}{" "}
              · background {bg.count}
              {bg.waiting ? ` (waiting ${bg.waiting})` : ""}
            </Text>
          </View>
          {!isSingle &&
            button(`ideas ${g.nodes.length - direct.size}`, () => {
              setFilter(g.key);
              setSelected(null);
            })}
        </View>
        {isSingle && button("Add root idea", () => edit(g))}
        {isSingle && !props.layout.compact ? (
          <Graph
            project={g.key}
            nodes={graphNodes}
            selected={selected}
            onSelect={(id) => {
              if (id.startsWith("agent:")) {
                const a = list.find((a) => "agent:" + a.ref.key === id);
                if (a)
                  props.navigation?.openAgent({
                    agentId: a.id,
                    serverId: a.hostId,
                  });
              } else setSelected(id);
            }}
            colors={c}
            counts={Object.fromEntries(
              graphNodes.map((n) => [
                n.id,
                n.id.startsWith("ws:") ||
                n.id.startsWith("agent:") ||
                n.id.startsWith("project:")
                  ? ""
                  : `${ideaAgents(g, n.id).length} agents`,
              ]),
            )}
          />
        ) : (
          <>
            {roots.map((n) => ideaRow(g, n, 0, visible, hidden, isSingle))}
            {(hidden.get(null) ?? 0) > 0 && (
              <Text style={muted}>+{hidden.get(null)}</Text>
            )}
            {unattached.map((w) => wsRow(g, w))}
          </>
        )}
        {isSingle && chosen && (
          <View style={{ borderWidth: 1, borderColor: c.border, padding: 8 }}>
            <Text style={text}>
              {chosen.title} · {chosen.status} · {chosen.links.length} links
            </Text>
            <Text style={muted}>{chosen.notes}</Text>
            {chosen.links.map((l) => (
              <Text key={l.url} style={muted}>
                {l.label}: {l.url}
              </Text>
            ))}
            {attached(g, chosen.id).map((w) => wsRow(g, w, chosen.id))}
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {button("Edit", () => edit(g, chosen))}
              {button("Add child", () => edit(g, undefined, chosen.id))}
              {button("Branch: sibling copy", () =>
                edit(g, chosen, chosen.parent, true),
              )}
              {button("Branch: child alternative", () =>
                edit(g, chosen, chosen.id, true),
              )}
              {button(
                "New workspace",
                () =>
                  void action(async () => {
                    const p =
                      g.projects.find((x) => x.hostId === props.host.id) ??
                      g.projects[0];
                    const w = await paseo.projects.ref(p.ref).createWorkspace();
                    try {
                      await w.setMetadata({
                        "ciayn.node": { project: g.mapKey!, node: chosen.id },
                      });
                    } catch (error) {
                      throw Error(
                        `Workspace ${w.id} was created, but linking failed: ${String(error)}`,
                      );
                    }
                  }),
              )}
            </View>
          </View>
        )}
        {isSingle && chosenWs && (
          <View>
            <Text style={text}>{chosenWs.title ?? chosenWs.name}</Text>
            {wsRow(g, chosenWs)}
            {!nodeLink(chosenWs) &&
              g.nodes.map((n) => (
                <View key={n.id}>
                  {button(
                    `Link to idea: ${n.title}`,
                    () =>
                      void action(() =>
                        paseo.workspaces.ref(chosenWs.ref).setMetadata({
                          "ciayn.node": { project: g.mapKey!, node: n.id },
                        }),
                      ),
                  )}
                </View>
              ))}
          </View>
        )}
        {bg.lifted.map((a) => (
          <View
            key={a.ref.key}
            style={{
              marginLeft: 14,
              paddingLeft: 9,
              borderLeftWidth: 1,
              borderColor: c.foregroundMuted,
            }}
          >
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                top: 15,
                width: 9,
                borderTopWidth: 1,
                borderColor: c.foregroundMuted,
              }}
            />
            {agentRow(
              a,
              0,
              workspaces[a.workspace.key]?.title ??
                workspaces[a.workspace.key]?.name,
            )}
          </View>
        ))}
      </View>
    );
  }
  const liveGroups = groups.filter((g) => g.workspaces.some(live)),
    quiet = groups.filter((g) => !g.workspaces.some(live));
  liveGroups.sort((a, b) => {
    const rank = (g: Group) => {
      const badges = visibleAgents(g).map(badge);
      return badges.some((b) =>
        ["Approval needed", "Decision needed", "Review needed"].includes(b),
      )
        ? 0
        : badges.includes("Error")
          ? 1
          : badges.includes("Running")
            ? 2
            : 3;
    };
    return rank(a) - rank(b) || a.title.localeCompare(b.title);
  });
  return (
    <ScrollView
      style={{ backgroundColor: c.surface0, flex: 1 }}
      contentContainerStyle={{
        padding: props.layout.compact ? 12 : 20,
        gap: 12,
      }}
    >
      {agentRefs.map((r) => (
        <AgentObserver key={r.key} refId={r} report={updateAgent} />
      ))}
      {wsRefs.map((r) => (
        <WorkspaceObserver key={r.key} refId={r} report={updateWs} />
      ))}
      {projectRefs.map((r) => (
        <ProjectObserver key={r.key} refId={r} report={updateProject} />
      ))}
      <Text style={{ ...text, fontSize: 20 }}>Idea map</Text>
      {result.isError && (
        <Text style={{ color: c.statusDanger }}>{String(result.error)}</Text>
      )}
      {error !== "" && <Text style={{ color: c.statusDanger }}>{error}</Text>}
      {absoluteTime !== "" && <Text style={muted}>{absoluteTime}</Text>}
      {button("All projects", () => {
        setFilter(null);
        setSelected(null);
      })}
      {button("Refresh", () => void result.refetch())}
      {filter ? (
        groups.filter((g) => g.key === filter).map(projectBody)
      ) : (
        <>
          {liveGroups.map(projectBody)}
          {button(`quiet projects ${quiet.length}`, () =>
            setShowQuiet((x) => !x),
          )}
          {showQuiet && quiet.map(projectBody)}
        </>
      )}
      {editing && (
        <View
          style={{ borderWidth: 1, borderColor: c.border, padding: 10, gap: 6 }}
        >
          <Text style={text}>{editing.id ? "Edit idea" : "New idea"}</Text>
          <TextInput
            placeholder="Title"
            placeholderTextColor={c.foregroundMuted}
            value={title}
            onChangeText={setTitle}
            style={input}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {(["idea", "active", "blocked", "done", "dropped"] as const).map(
              (s) => (
                <View key={s}>
                  {button((status === s ? "✓ " : "") + s, () => setStatus(s))}
                </View>
              ),
            )}
          </View>
          <Text style={muted}>Links as JSON array of label and url</Text>
          <TextInput
            multiline
            value={links}
            onChangeText={setLinks}
            style={input}
          />
          <TextInput
            multiline
            placeholder="Notes"
            placeholderTextColor={c.foregroundMuted}
            value={notes}
            onChangeText={setNotes}
            style={input}
          />
          {button(
            "Save idea",
            () =>
              void action(async () => {
                await save({
                  ...editing,
                  title,
                  status,
                  links: JSON.parse(links),
                  notes,
                });
                setEditing(null);
              }),
          )}
          {button("Cancel", () => setEditing(null))}
        </View>
      )}
    </ScrollView>
  );
}
