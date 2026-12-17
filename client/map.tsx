import { useTranslation } from "@getpaseo/plugin/client";
import { messages } from "./strings";
import { mergeSingleAgent } from "./work-nodes";
import { BadgeChip } from "./badge";
import { summaryLine } from "../shared/summary-text";
import { Graph } from "./graph";
import { useLayout } from "./use-layout";
import { useLastLook } from "./use-last-look";
import {
  after,
  isLocal,
  projectLines,
  type DetailLine,
} from "./return-model";
import { useProjectBack } from "./use-project-back";
import {
  liftedChildren,
  moveTargets,
  rowsToLinks,
  toRows,
  type LinkRow,
} from "./idea-edit";
import { Attention, Portfolio } from "./portfolio";
import {
  badge as baseBadge,
  badgeOrder,
  urgent as baseUrgent,
  nodeLink,
  backgroundGroups,
  projectIdentity,
  attention,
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
  deleteRpc,
  gitRpc,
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
  const { t } = useTranslation(messages);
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
        flexGrow: 1,
      }}
    >
      <Text style={{ color: theme.colors.foreground }}>{t("mapPath")}</Text>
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
        <Text style={{ color: theme.colors.accent }}>{t("saveSettings")}</Text>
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
  const { t } = useTranslation(messages);
  const c = props.theme.colors,
    paseo = usePaseo(),
    read = useRpc(mapRpc),
    identify = useRpc(identityRpc),
    save = useRpc(saveRpc),
    remove = useRpc(deleteRpc),
    readGit = useRpc(gitRpc),
    layout = useLayout(),
    looks = useLastLook();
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
    // Keeps project keys steady while a newly seen project is identified.
    placeholderData: (previous, query) =>
      query?.queryKey[2] === props.host.id ? previous : undefined,
  });
  // Git facts for this host's git projects and their regular workspaces.
  const gitPaths = useMemo(() => {
    const local = (hostId: string) => hostId === props.host.id;
    return {
      projects: Array.from(
        new Set(
          Object.values(projects)
            .filter((p) => local(p.hostId) && p.kind === "git")
            .map((p) => p.rootPath),
        ),
      ).sort(),
      workspaces: Array.from(
        new Set(
          Object.values(workspaces)
            .filter(
              (w) =>
                local(w.hostId) && !w.background && w.projectKind === "git",
            )
            .map((w) => w.directory),
        ),
      ).sort(),
    };
  }, [projects, workspaces, props.host.id]);
  const gitFacts = useQuery({
    queryKey: [
      "ciayn",
      "git",
      props.host.id,
      gitPaths.projects,
      gitPaths.workspaces,
    ],
    queryFn: () => readGit(gitPaths),
    enabled: gitPaths.projects.length + gitPaths.workspaces.length > 0,
    staleTime: 30000,
    placeholderData: (previous, query) =>
      query?.queryKey[2] === props.host.id ? previous : undefined,
  });
  const [filter, setFilter] = useState<string | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [collapsed, setCollapsed] = useState<Record<string, boolean>>({}),
    [error, setError] = useState(""),
    [absoluteTime, setAbsoluteTime] = useState(""),
    [showQuiet, setShowQuiet] = useState(false),
    [view, setView] = useState<"map" | "list">("map"),
    [showOthers, setShowOthers] = useState(false);
  const [editing, setEditing] = useState<{
    project: string;
    id?: string;
    parent: string | null;
    source?: { title: string; path: string };
  } | null>(null);
  const [title, setTitle] = useState(""),
    [notes, setNotes] = useState(""),
    [linkRows, setLinkRows] = useState<LinkRow[]>([]),
    [linkErrors, setLinkErrors] = useState<("url" | null)[]>([]),
    [moving, setMoving] = useState(false),
    [deleting, setDeleting] = useState(false),
    [status, setStatus] = useState<Node["status"]>("idea");
  // Leaving a project always lands on the overview, however it was opened.
  const backToOverview = () => {
    setFilter(null);
    setSelected(null);
    setEditing(null);
    setView("map");
  };
  useProjectBack(props.layout?.platform, filter !== null, backToOverview);
  // Move and delete belong to one selected idea; another selection closes them.
  useEffect(() => {
    setMoving(false);
    setDeleting(false);
  }, [selected, editing]);
  // Leaving a project, to the overview or another project, moves its last look.
  useEffect(() => {
    if (!filter) return;
    void gitFacts.refetch();
    const project = filter;
    return () => looks.leave(project);
  }, [filter]);
  const stateText = (b: Badge) =>
    ({
      Error: t("error"),
      "Approval needed": t("approval"),
      "Decision needed": t("decision"),
      "Review needed": t("review"),
      Running: t("running"),
      Done: t("done"),
      Idle: t("idle"),
    })[b];
  const time = (at: string | null) => {
    const r = relativeTime(at);
    if (r === "now") return t("now");
    return r
      .replace("m ago", ` ${t("minutes")}`)
      .replace("h ago", ` ${t("hours")}`)
      .replace("d ago", ` ${t("days")}`);
  };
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
  /** Undefined while unknown or not readable here; null when git failed. */
  const projectGit = (g: Group) => {
    const local = g.projects.find(
      (p) => p.hostId === props.host.id && p.kind === "git",
    );
    if (!local) return undefined;
    if (gitFacts.isError) return null;
    return gitFacts.data?.projects[local.rootPath];
  };
  const workGit = (w: Workspace) =>
    w.hostId === props.host.id && !w.background && w.projectKind === "git"
      ? (gitFacts.data?.workspaces[w.directory] ?? undefined)
      : undefined;
  /** Graph ids marked changed since the last look, for the graph and roots. */
  const changes = (g: Group, ws: Workspace[]) => {
    const look = looks.since(g.key);
    const ids = new Set<string>();
    for (const n of g.nodes) if (after(n.updated, look)) ids.add(n.id);
    for (const w of ws)
      if (after(workGit(w)?.head.at, look)) ids.add("ws:" + w.ref.key);
    return ids;
  };
  const graphWorkspaces = (g: Group) =>
    g.workspaces.filter(
      (w) =>
        !w.background ||
        (nodeLink(w)?.project === g.mapKey &&
          g.nodes.some((n) => n.id === nodeLink(w)?.node)),
    );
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
    setLinkRows(toRows(n?.links ?? []));
    setLinkErrors([]);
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
    <Pressable
      accessibilityRole="button"
      onPress={fn}
      style={{
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 8,
        backgroundColor: c.surface2,
        margin: 2,
      }}
    >
      <Text style={text}>{label}</Text>
    </Pressable>
  );
  function chip(value: Badge) {
    return <BadgeChip value={value} colors={c} />;
  }
  function agentRow(
    a: Agent,
    depth = 0,
    workspaceName?: string,
    showSummary = true,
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
              {workspaceName && forWs(workspaces[a.workspace.key]).length === 1
                ? workspaceName
                : (a.title ?? t("agents"))}{" "}
              {time(a.lastActivityAt)}
            </Text>
          </View>
          {showSummary && (
            <Text numberOfLines={2} style={muted}>
              {summaryLine(summary)}
            </Text>
          )}
        </Pressable>
        {children.length > 0 &&
          button(
            `${collapsed[key] !== false ? "▸" : "▾"} ${children.length} ${t("children")}  ${top ? stateText(badge(top)) : t("idle")}`,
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
              {w.title ?? w.name}{" "}
              {time(first?.lastActivityAt ?? w.lastPromptAt)}{" "}
              {a.length > 1
                ? badgeOrder
                    .map((b) => {
                      const n = a.filter((x) => badge(x) === b).length;
                      return n ? `${stateText(b)} ${n}` : "";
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
          button(t("link"), () => setSelected("ws:" + w.ref.key))}
        {proposal.project === g.mapKey &&
          typeof proposal.node === "string" &&
          g.nodes.some((n) => n.id === proposal.node) &&
          button(
            t("accept"),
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
            `${t("accept")}: ${proposal.title}`,
            () =>
              void action(async () => {
                const local = g.projects.find(
                  (p) => p.hostId === props.host.id,
                );
                if (!local || !g.mapKey) throw Error(t("identityUnavailable"));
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
        {a.length > 1 &&
          collapsed[key] === false &&
          rootAgents.map((a) => agentRow(a, 1))}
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
            {n.title} {n.status !== "active" ? t(n.status) : ""}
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
  const editor = editing && (
    <View
      style={{ borderWidth: 1, borderColor: c.border, padding: 10, gap: 6 }}
    >
      <Text style={text}>{editing.id ? t("editIdea") : t("newIdea")}</Text>
      <TextInput
        placeholder={t("title")}
        placeholderTextColor={c.foregroundMuted}
        value={title}
        onChangeText={setTitle}
        style={input}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {(["idea", "active", "blocked", "done", "dropped"] as const).map(
          (s) => (
            <View key={s}>
              {button((status === s ? "✓ " : "") + t(s), () => setStatus(s))}
            </View>
          ),
        )}
      </View>
      <Text style={muted}>{t("links")}</Text>
      {linkRows.map((row, i) => (
        <View key={i} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
            <TextInput
              placeholder={t("linkLabel")}
              placeholderTextColor={c.foregroundMuted}
              value={row.label}
              onChangeText={(label) =>
                setLinkRows((rows) =>
                  rows.map((r, j) => (j === i ? { ...r, label } : r)),
                )
              }
              style={{ ...input, flex: 1 }}
            />
            {button("×", () => {
              setLinkRows((rows) => rows.filter((_, j) => j !== i));
              setLinkErrors((errors) => errors.filter((_, j) => j !== i));
            })}
          </View>
          <TextInput
            placeholder={t("linkUrl")}
            placeholderTextColor={c.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            value={row.url}
            onChangeText={(url) =>
              setLinkRows((rows) =>
                rows.map((r, j) => (j === i ? { ...r, url } : r)),
              )
            }
            style={{
              ...input,
              borderColor: linkErrors[i] ? c.statusDanger : c.border,
            }}
          />
          {linkErrors[i] && (
            <Text style={{ color: c.statusDanger }}>{t("badUrl")}</Text>
          )}
        </View>
      ))}
      {button(t("addLink"), () =>
        setLinkRows((rows) => [...rows, { label: "", url: "" }]),
      )}
      <TextInput
        multiline
        placeholder={t("notes")}
        placeholderTextColor={c.foregroundMuted}
        value={notes}
        onChangeText={setNotes}
        style={input}
      />
      {button(
        t("save"),
        () =>
          void action(async () => {
            const form = rowsToLinks(linkRows);
            setLinkErrors(form.errors);
            if (form.errors.some(Boolean)) throw Error(t("badUrl"));
            await save({
              ...editing,
              title,
              status,
              links: form.links,
              notes,
            });
            setEditing(null);
          }),
      )}
      {button(t("cancel"), () => setEditing(null))}
    </View>
  );
  function detailLine(l: DetailLine) {
    if (l.kind === "unreadable")
      return (
        <Text key={l.kind} style={{ color: c.statusDanger }}>
          {t("gitUnavailable")}
        </Text>
      );
    const label = { why: t("why"), howFar: t("howFar"), blocked: t("blockedBy") }[
      l.kind
    ];
    const source =
      l.source.kind === "readme"
        ? t("readme")
        : l.source.kind === "map"
          ? t("mapSource")
          : l.source.kind === "git"
            ? `git ${l.source.label}`
            : l.source.label;
    return (
      <Pressable
        key={l.kind}
        accessibilityRole={l.node ? "button" : undefined}
        disabled={!l.node}
        onPress={() => l.node && setSelected(l.node)}
      >
        <Text style={muted}>{label}</Text>
        <Text style={text}>{l.text}</Text>
        {!!l.since && (
          <Text style={{ color: c.accent }}>
            +{l.since} {t("sinceLook")}
          </Text>
        )}
        <Text style={{ ...muted, fontSize: 11 }}>
          {[source, time(l.at), l.inferred ? t("inferred") : ""]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </Pressable>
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
    const graphWs = graphWorkspaces(g);
    const chosenWs = graphWs.find((w) => "ws:" + w.ref.key === selected);
    const projectRoot = "project:" + g.key;
    const chosenProject = isSingle && selected === projectRoot;
    const changed = isSingle ? changes(g, graphWs) : new Set<string>();
    const lines = chosenProject
      ? projectLines({
          nodes: g.nodes,
          git: projectGit(g),
          look: looks.since(g.key),
        })
      : [];
    const first = urgent(visibleAgents(g));
    const projectCounts = badgeOrder
      .map((b) => {
        const count = visibleAgents(g).filter((a) => badge(a) === b).length;
        return count ? `${stateText(b)} ${count}` : "";
      })
      .filter(Boolean)
      .join(" / ");
    const graphNodes = [
      {
        id: projectRoot,
        title: g.title,
        parent: null,
        status: "project",
        badge: first ? badge(first) : ("Idle" as const),
        detail: projectCounts,
        changedCount: changed.size,
      },
      ...g.nodes.map((n) => ({
        id: n.id,
        title: n.title,
        parent: n.parent ?? projectRoot,
        status: n.status,
        dots: ideaAgents(g, n.id).map((a) => badge(a)),
        changed: changed.has(n.id),
      })),
      ...graphWs.map((w) => {
        const link = nodeLink(w);
        const work = mergeSingleAgent(
          w.ref.key,
          forWs(w).map((a) => a.ref.key),
        );
        const linked =
          link?.project === g.mapKey && g.nodes.some((n) => n.id === link.node);
        return {
          id: "ws:" + w.ref.key,
          title: w.title ?? w.name,
          dots: work.dotAgents.map((id) => badge(agents[id])),
          badge: urgent(forWs(w))
            ? badge(urgent(forWs(w))!)
            : ("Idle" as const),
          detail: [
            forWs(w).length > 1
              ? badgeOrder
                  .map((b) => {
                    const count = forWs(w).filter((a) => badge(a) === b).length;
                    return count ? `${stateText(b)} ${count}` : "";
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
          changed: changed.has("ws:" + w.ref.key),
          local: isLocal(workGit(w)),
        };
      }),
    ];
    return (
      <View key={g.key} style={{ gap: 5, flex: isSingle ? 1 : undefined }}>
        {!isSingle && (
          <View
            style={{ flexDirection: "row", justifyContent: "space-between" }}
          >
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ ...text, fontWeight: "700", fontSize: 17 }}>
                {g.title}
                {g.projects.every((p) => p.hostId !== props.host.id)
                  ? ` (${g.projects[0].hostId})`
                  : ""}
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 6,
                }}
              >
                {badgeOrder.map((b) => {
                  const n = visibleAgents(g).filter(
                    (a) => badge(a) === b,
                  ).length;
                  return n ? (
                    <View
                      key={b}
                      style={{ flexDirection: "row", alignItems: "center" }}
                    >
                      {chip(b)}
                      <Text style={muted}>{n}</Text>
                    </View>
                  ) : null;
                })}
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 10,
                    backgroundColor: c.surface2,
                  }}
                >
                  <Text style={muted}>
                    {t("background")} {bg.count}
                    {bg.waiting ? `  ${t("waiting")} ${bg.waiting}` : ""}
                  </Text>
                </View>
              </View>
            </View>
            {!isSingle &&
              button(`${t("ideas")} ${g.nodes.length - direct.size}`, () => {
                setFilter(g.key);
                setSelected(null);
              })}
          </View>
        )}
        <View
          style={{
            flex: isSingle ? 1 : undefined,
            flexDirection: isSingle && !props.layout.compact ? "row" : "column",
          }}
        >
          {isSingle ? (
            <Graph
              project={g.key}
              pins={layout.pins(g.key)}
              layoutReady={layout.ready}
              layoutUnavailable={layout.unavailable}
              onPin={(id, position) => layout.move(g.key, id, position)}
              onAll={backToOverview}
              onAdd={() => edit(g)}
              nodes={graphNodes}
              selected={selected}
              onSelect={(id) => setSelected(id)}
              colors={c}
              counts={Object.fromEntries(
                graphNodes.map((n) => [
                  n.id,
                  n.id.startsWith("ws:") ||
                  n.id.startsWith("agent:") ||
                  n.id.startsWith("project:")
                    ? ""
                    : `${ideaAgents(g, n.id).length} ${t("agents")}`,
                ]),
              )}
            />
          ) : (
            <>
              {isSingle && (
                <View style={{ flexDirection: "row" }}>
                  {button(t("all"), () => {
                    setFilter(null);
                    setSelected(null);
                  })}
                  {button(t("add"), () => edit(g))}
                </View>
              )}
              {roots.map((n) => ideaRow(g, n, 0, visible, hidden, isSingle))}
              {(hidden.get(null) ?? 0) > 0 && (
                <Text style={muted}>+{hidden.get(null)}</Text>
              )}
              {unattached.map((w) => wsRow(g, w))}
            </>
          )}
          {isSingle && (chosen || chosenWs || chosenProject || editing) && (
            <ScrollView
              style={{
                width: props.layout.compact ? "100%" : 300,
                flexGrow: 0,
                flexShrink: 0,
                maxHeight: props.layout.compact ? 300 : undefined,
                ...(props.layout.compact
                  ? {
                      position: "absolute" as const,
                      bottom: 0,
                      left: 0,
                      right: 0,
                      zIndex: 20,
                    }
                  : {}),
                backgroundColor: c.surface1,
                borderLeftWidth: 1,
                borderColor: c.border,
              }}
              contentContainerStyle={{ padding: 16, gap: 10 }}
            >
              {button(t("close"), () => {
                setSelected(null);
                setEditing(null);
              })}
              {editor}
              {!editing && chosenProject && (
                <View style={{ gap: 10 }}>
                  <Text style={{ ...text, fontWeight: "700" }}>{g.title}</Text>
                  {lines.map((l) => detailLine(l))}
                </View>
              )}
              {!editing && chosen && (
                <View>
                  <Text style={text}>{chosen.title}</Text>
                  <Text style={muted}>{chosen.notes}</Text>
                  {chosen.links.map((l) => (
                    <Text key={l.url} style={muted}>
                      {l.label}: {l.url}
                    </Text>
                  ))}
                  {g.workspaces
                    .filter((w) =>
                      [
                        nodeLink(w),
                        ...forWs(w).map((a) => nodeLink(w, a)),
                      ].some(
                        (link) =>
                          link?.project === g.mapKey && link.node === chosen.id,
                      ),
                    )
                    .map((w) => (
                      <View key={w.ref.key}>
                        {wsRow(g, w, chosen.id)}
                        {forWs(w).length === 1 &&
                          forWs(w)
                            .filter(
                              (a) => a.title && a.title !== (w.title ?? w.name),
                            )
                            .map((a) => agentRow(a, 0, undefined, false))}
                      </View>
                    ))}
                  <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                    {button(t("edit"), () => edit(g, chosen))}
                    {button(t("child"), () => edit(g, undefined, chosen.id))}
                    {button(t("sibling"), () =>
                      edit(g, chosen, chosen.parent, true),
                    )}
                    {button(t("alternative"), () =>
                      edit(g, chosen, chosen.id, true),
                    )}
                    {button(t("move"), () => {
                      setDeleting(false);
                      setMoving((m) => !m);
                    })}
                    {button(t("delete"), () => {
                      setMoving(false);
                      setDeleting((d) => !d);
                    })}
                    {button(
                      t("newWorkspace"),
                      () =>
                        void action(async () => {
                          const p =
                            g.projects.find(
                              (x) => x.hostId === props.host.id,
                            ) ?? g.projects[0];
                          const w = await paseo.projects
                            .ref(p.ref)
                            .createWorkspace();
                          try {
                            await w.setMetadata({
                              "ciayn.node": {
                                project: g.mapKey!,
                                node: chosen.id,
                              },
                            });
                          } catch (error) {
                            throw Error(
                              `${t("linkFailed")}: ${w.id} ${String(error)}`,
                            );
                          }
                        }),
                    )}
                  </View>
                  {moving && (
                    <View style={{ gap: 2 }}>
                      <Text style={muted}>{t("moveTo")}</Text>
                      {[
                        {
                          id: null,
                          title: t("topLevel"),
                          depth: 0,
                          current: chosen.parent === null,
                        },
                        ...moveTargets(g.nodes, chosen.id),
                      ].map((target) => (
                        <View
                          key={target.id ?? "top"}
                          style={{ marginLeft: target.depth * 12 }}
                        >
                          {button(
                            (target.current ? "✓ " : "") + target.title,
                            () =>
                              target.current
                                ? setMoving(false)
                                : void action(async () => {
                                    await save({
                                      project: g.mapKey!,
                                      id: chosen.id,
                                      parent: target.id,
                                      title: chosen.title,
                                      status: chosen.status,
                                      links: chosen.links,
                                      notes: chosen.notes,
                                    });
                                    setMoving(false);
                                  }),
                          )}
                        </View>
                      ))}
                    </View>
                  )}
                  {deleting && (
                    <View style={{ gap: 4 }}>
                      <Text style={text}>
                        {t("deleteConfirm")}: {chosen.title}
                      </Text>
                      {liftedChildren(g.nodes, chosen.id).length > 0 && (
                        <Text style={muted}>
                          {t("childrenMoveUp")}{" "}
                          {liftedChildren(g.nodes, chosen.id).length}
                        </Text>
                      )}
                      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                        {button(t("deleteNow"), () =>
                          void action(async () => {
                            await remove({ project: g.mapKey!, id: chosen.id });
                            setDeleting(false);
                            setSelected(null);
                          }),
                        )}
                        {button(t("cancel"), () => setDeleting(false))}
                      </View>
                    </View>
                  )}
                </View>
              )}
              {!editing && chosenWs && (
                <View>
                  <Text style={text}>{chosenWs.title ?? chosenWs.name}</Text>
                  {wsRow(g, chosenWs)}
                  {forWs(chosenWs)
                    .filter(
                      (a) =>
                        forWs(chosenWs).length > 1 ||
                        (a.title &&
                          a.title !== (chosenWs.title ?? chosenWs.name)),
                    )
                    .map((a) =>
                      agentRow(a, 0, undefined, forWs(chosenWs).length > 1),
                    )}
                  {!nodeLink(chosenWs) &&
                    g.nodes.map((n) => (
                      <View key={n.id}>
                        {button(
                          `${t("link")}: ${n.title}`,
                          () =>
                            void action(() =>
                              paseo.workspaces.ref(chosenWs.ref).setMetadata({
                                "ciayn.node": {
                                  project: g.mapKey!,
                                  node: n.id,
                                },
                              }),
                            ),
                        )}
                      </View>
                    ))}
                </View>
              )}
            </ScrollView>
          )}
        </View>
        {!isSingle &&
          bg.lifted.map((a) => (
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
  const onMap = view === "map";
  const overview = groups
    .map((g) => ({
      key: g.key,
      title: g.projects.some((p) => p.hostId === props.host.id)
        ? g.title
        : `${g.title} (${g.projects[0].hostId})`,
      nodes: g.nodes,
      mapped: g.mapKey !== null,
      attention: attention(visibleAgents(g)),
      changed: changes(g, graphWorkspaces(g)).size,
    }))
    .sort(
      (a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key),
    );
  // Projects without ideas or a request for the owner stay folded.
  const featured = overview.filter(
      (p) => p.nodes.length || p.attention.waiting || p.attention.errors,
    ),
    others = overview.filter((p) => !featured.includes(p));
  const mapFailed = result.isError || identities.isError;
  // Until ideas are matched to projects, "no ideas" would not be true.
  const mapLoading =
    !mapFailed &&
    (!result.isSuccess ||
      Object.keys(projects).length < projectRefs.length ||
      (paths.length > 0 && !identities.data));
  const openProject = (project: string, node?: string) => {
    setFilter(project);
    setSelected(node ?? null);
  };
  const portfolio = (items: typeof overview) => (
    <Portfolio
      projects={items}
      colors={c}
      compact={props.layout.compact}
      onOpen={openProject}
    />
  );
  return (
    <ScrollView
      style={{ backgroundColor: c.surface0, flex: 1 }}
      contentContainerStyle={{
        padding: filter ? 0 : props.layout.compact ? 12 : 20,
        gap: filter ? 0 : 12,
        flexGrow: 1,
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
      {result.isError && (
        <Text style={{ color: c.statusDanger }}>{String(result.error)}</Text>
      )}
      {error !== "" && <Text style={{ color: c.statusDanger }}>{error}</Text>}
      {absoluteTime !== "" && <Text style={muted}>{absoluteTime}</Text>}
      {!filter && !onMap && button(t("mapOverview"), () => setView("map"))}
      {!filter &&
        !onMap &&
        button(t("all"), () => {
          setFilter(null);
          setSelected(null);
        })}
      {!filter &&
        !onMap &&
        button(t("refresh"), () => void result.refetch())}
      {filter && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", padding: 4 }}>
          {button(`← ${t("overview")}`, backToOverview)}
          {overview
            .filter((p) => p.key === filter)
            .map((p) => (
              <View
                key={p.key}
                style={{
                  flexDirection: "row",
                  flexShrink: 1,
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                }}
              >
                <Text
                  accessibilityRole="header"
                  numberOfLines={1}
                  style={[text, { flexShrink: 1, fontWeight: "700" }]}
                >
                  {p.title}
                </Text>
                <Attention counts={p.attention} colors={c} />
              </View>
            ))}
        </View>
      )}
      {!filter && onMap ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {button(t("projectList"), () => setView("list"))}
            {button(t("refresh"), () => {
              void result.refetch();
              void identities.refetch();
            })}
          </View>
          {mapLoading ? (
            <Text style={muted}>{t("loadingMap")}</Text>
          ) : mapFailed ? (
            <Text style={muted}>{t("mapUnavailable")}</Text>
          ) : (
            <>
              <Text style={muted}>{t("overviewNote")}</Text>
              {featured.length > 0 ? (
                portfolio(featured)
              ) : (
                <Text style={text}>{t("nothingToShow")}</Text>
              )}
              {others.length > 0 &&
                button(
                  `${showOthers ? "▾" : "▸"} ${t("otherProjects")} ${others.length}`,
                  () => setShowOthers((x) => !x),
                )}
              {showOthers && portfolio(others)}
            </>
          )}
        </>
      ) : filter ? (
        groups.filter((g) => g.key === filter).map(projectBody)
      ) : (
        <>
          {liveGroups.map(projectBody)}
          {button(`${t("quiet")} ${quiet.length}`, () =>
            setShowQuiet((x) => !x),
          )}
          {showQuiet && quiet.map(projectBody)}
        </>
      )}
    </ScrollView>
  );
}
