import { Graph } from "./graph";
import {
  orderedNodes,
  priority,
  selectActive,
  type Signal,
} from "./view-model";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
  useAgent,
  useAgents,
  useWorkspace,
  useWorkspaces,
  usePaseo,
  useRpc,
  useSettings,
  getPaseoClient,
  type AgentRef,
  type WorkspaceRef,
  type PluginScreenProps,
} from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import {
  settings,
  mapRpc,
  matchRpc,
  saveRpc,
  projectRpc,
  type node,
  type project,
} from "../shared/contracts";
import type { z } from "zod";
import type {
  PluginAgentSnapshot as Agent,
  PluginWorkspaceSnapshot as Workspace,
} from "@getpaseo/plugin";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
type Node = z.infer<typeof node>;
type Project = z.infer<typeof project>;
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
export function MapScreen(props: PluginScreenProps) {
  const c = props.theme.colors;
  const paseo = usePaseo();
  const read = useRpc(mapRpc),
    match = useRpc(matchRpc),
    save = useRpc(saveRpc),
    addProject = useRpc(projectRpc);
  const refs = useAgents({
    where: (a) => !a.background && a.status !== "closed",
  });
  const wsrefs = useWorkspaces();
  const [agents, setAgents] = useState<Record<string, Agent>>({});
  const [workspaces, setWorkspaces] = useState<Record<string, Workspace>>({});
  const reportAgent = useCallback(
    (id: string, v: Agent | null) =>
      setAgents((prev) => {
        if (prev[id] === v || (!v && !prev[id])) return prev;
        const next = { ...prev };
        if (v) next[id] = v;
        else delete next[id];
        return next;
      }),
    [],
  );
  const reportWorkspace = useCallback(
    (id: string, v: Workspace | null) =>
      setWorkspaces((prev) => {
        if (prev[id] === v || (!v && !prev[id])) return prev;
        const next = { ...prev };
        if (v) next[id] = v;
        else delete next[id];
        return next;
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
          Object.values(workspaces)
            .filter((w) => w.hostId === props.host.id)
            .map((w) => w.projectRootPath),
        ),
      ).sort(),
    [workspaces, props.host.id],
  );
  const matches = useQuery({
    queryKey: ["ciayn", "match", props.host.id, paths],
    queryFn: () => match({ paths }),
    enabled: result.isSuccess && paths.length > 0,
  });
  const [filter, setFilter] = useState("all"),
    [collapsed, setCollapsed] = useState<Record<string, boolean>>({}),
    [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    project: string;
    id?: string;
    parent: string | null;
  } | null>(null);
  const [title, setTitle] = useState(""),
    [notes, setNotes] = useState(""),
    [links, setLinks] = useState("[]"),
    [state, setState] = useState<Node["status"]>("idea");
  const [projectTitle, setProjectTitle] = useState(""),
    [projectPath, setProjectPath] = useState("");
  const [workspaceId, setWorkspaceId] = useState(""),
    [provider, setProvider] = useState("codex"),
    [prompt, setPrompt] = useState("");
  const projects = result.data?.projects ?? [];
  const agentList = Object.values(agents);
  const localWorkspaces = Object.values(workspaces).filter(
    (w) => w.hostId === props.host.id,
  );
  function edit(project: string, n?: Node, parent: string | null = null) {
    setEditing({ project, id: n?.id, parent: n?.parent ?? parent });
    setTitle(n?.title ?? "");
    setNotes(n?.notes ?? "");
    setLinks(JSON.stringify(n?.links ?? [], null, 2));
    setState(n?.status ?? "idea");
    setError("");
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
  const button = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ padding: 5 }}
    >
      <Text style={{ color: c.foreground }}>{label}</Text>
    </Pressable>
  );
  function agentRow(a: Agent) {
    const summary = object(a.metadata["ciayn.summary"]);
    const proposal = object(a.metadata["ciayn.proposal"]);
    const target = projects
      .find((p) => p.key === proposal.project)
      ?.nodes.find((n) => n.id === proposal.node);
    return (
      <View
        key={a.ref.key}
        style={{
          marginLeft: 16,
          paddingVertical: 4,
          opacity:
            Date.now() - Date.parse(a.lastActivityAt) > 3 * 86400000 ? 0.45 : 1,
        }}
      >
        <Pressable
          onPress={() =>
            props.navigation?.openAgent({ agentId: a.id, serverId: a.hostId })
          }
        >
          <Text style={text}>
            {a.title ?? a.id} · {a.status} ·{" "}
            {a.attentionReason ?? "no attention"}
          </Text>
          <Text style={muted}>
            {String(summary.line ?? "No summary")} ·{" "}
            {new Date(a.lastActivityAt).toLocaleString()}
          </Text>
        </Pressable>
        {target &&
          button(
            `Accept proposal: ${target.title}`,
            () =>
              void action(() =>
                getPaseoClient(a.hostId)
                  .agents.ref(a.id)
                  .setMetadata({
                    "ciayn.node": {
                      project: String(proposal.project),
                      node: String(proposal.node),
                    },
                    "ciayn.proposal": null,
                  }),
              ),
          )}
      </View>
    );
  }
  function signals(p: Project): Signal[] {
    return agentList.flatMap((a) => {
      const x = object(a.metadata["ciayn.node"]);
      if (x.project !== p.key || typeof x.node !== "string") return [];
      return [
        {
          node: x.node,
          waiting:
            (!!a.requiresAttention && a.attentionReason !== "error") ||
            ["needs-review", "needs-decision"].includes(
              String(object(a.metadata["ciayn.summary"]).state),
            ),
          error: a.status === "error" || a.attentionReason === "error",
          running: a.status === "running",
        },
      ];
    });
  }
  function attached(p: Project, id: string) {
    return agentList.filter((a) => {
      const x = object(a.metadata["ciayn.node"]);
      return x.project === p.key && x.node === id;
    });
  }
  function counts(p: Project, id: string) {
    const descendants = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of p.nodes)
        if (n.parent && descendants.has(n.parent) && !descendants.has(n.id)) {
          descendants.add(n.id);
          changed = true;
        }
    }
    const all = signals(p).filter((s) => descendants.has(s.node));
    return `waiting ${all.filter((s) => s.waiting).length} / running ${all.filter((s) => s.running).length} / error ${all.filter((s) => s.error).length}`;
  }
  function openNode(p: Project, id: string) {
    setFilter(p.key);
    setSelected(id);
    setEditing(null);
  }
  function renderNode(
    p: Project,
    n: Node,
    depth: number,
    visible: Set<string>,
    hidden: Map<string | null, number>,
    compact = false,
  ): React.ReactNode {
    const key = p.key + "/" + n.id;
    const children = orderedNodes(
      p.nodes.filter((x) => x.parent === n.id && visible.has(x.id)),
    );
    const closed = !!collapsed[key];
    return (
      <View
        key={key}
        style={{
          marginLeft: depth ? 16 : 0,
          borderLeftWidth: depth ? 1 : 0,
          borderColor: c.border,
          paddingLeft: 8,
          paddingVertical: 4,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          {compact &&
            children.length > 0 &&
            button(closed ? "▸" : "▾", () =>
              setCollapsed((v) => ({ ...v, [key]: !v[key] })),
            )}
          <Pressable
            accessibilityRole="button"
            onPress={() => (compact ? setSelected(n.id) : openNode(p, n.id))}
          >
            <Text
              style={{
                ...text,
                opacity: ["done", "dropped"].includes(n.status) ? 0.45 : 1,
              }}
            >
              {n.title} · {n.status} · {counts(p, n.id)}
            </Text>
          </Pressable>
        </View>
        {!compact && attached(p, n.id).map(agentRow)}
        {!closed &&
          children.map((k) =>
            renderNode(p, k, depth + 1, visible, hidden, compact),
          )}
        {!compact && (hidden.get(n.id) ?? 0) > 0 && (
          <Text style={muted}>+{hidden.get(n.id)}</Text>
        )}
      </View>
    );
  }
  function unsortedFor(p: Project) {
    return agentList.filter((a) => {
      const attachment = object(a.metadata["ciayn.node"]);
      if (attachment.node) return false;
      if (a.hostId !== props.host.id) return false;
      const w = workspaces[a.workspace.key];
      return w && matches.data?.[w.projectRootPath] === p.key;
    });
  }
  const loose = agentList.filter((a) => {
    const x = object(a.metadata["ciayn.node"]);
    if (typeof x.node === "string") {
      return !projects.some(
        (p) => p.key === x.project && p.nodes.some((n) => n.id === x.node),
      );
    }
    if (a.hostId !== props.host.id) return true;
    const w = workspaces[a.workspace.key];
    return !w || !matches.data?.[w.projectRootPath];
  });
  return (
    <ScrollView
      style={{ backgroundColor: c.surface0, flex: 1 }}
      contentContainerStyle={{
        padding: props.layout.compact ? 12 : 20,
        gap: 10,
      }}
    >
      {refs.map((r) => (
        <AgentObserver key={r.key} refId={r} report={reportAgent} />
      ))}
      {wsrefs.map((r) => (
        <WorkspaceObserver key={r.key} refId={r} report={reportWorkspace} />
      ))}
      <Text style={{ ...text, fontSize: 20 }}>Idea map</Text>
      {result.isError && (
        <Text style={{ color: c.statusDanger }}>{String(result.error)}</Text>
      )}
      {error !== "" && <Text style={{ color: c.statusDanger }}>{error}</Text>}
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {button("All projects", () => {
          setFilter("all");
          setSelected(null);
          setEditing(null);
        })}
        {button("Refresh", () => void result.refetch())}
      </View>
      {filter === "all" ? (
        <>
          {[...projects]
            .sort(
              (a, b) =>
                priority([
                  ...signals(a),
                  ...unsortedFor(a).map((a) => ({
                    node: "",
                    waiting:
                      !!a.requiresAttention && a.attentionReason !== "error",
                    error:
                      a.status === "error" || a.attentionReason === "error",
                    running: a.status === "running",
                  })),
                ]) -
                  priority([
                    ...signals(b),
                    ...unsortedFor(b).map((a) => ({
                      node: "",
                      waiting:
                        !!a.requiresAttention && a.attentionReason !== "error",
                      error:
                        a.status === "error" || a.attentionReason === "error",
                      running: a.status === "running",
                    })),
                  ]) || a.title.localeCompare(b.title),
            )
            .map((p) => {
              const view = selectActive(p.nodes, signals(p));
              const roots = orderedNodes(
                p.nodes.filter(
                  (n) =>
                    view.visible.has(n.id) &&
                    (!n.parent || !view.visible.has(n.parent)),
                ),
              );
              return (
                <View key={p.key}>
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ ...text, fontSize: 17, fontWeight: "600" }}>
                      {p.title}
                    </Text>
                    {button(
                      `ideas ${p.nodes.length - view.active.size}`,
                      () => {
                        setFilter(p.key);
                        setSelected(null);
                      },
                    )}
                  </View>
                  {roots.map((n) =>
                    renderNode(p, n, 0, view.visible, view.hidden),
                  )}
                  {(view.hidden.get(null) ?? 0) > 0 && (
                    <Text style={muted}>+{view.hidden.get(null)}</Text>
                  )}
                  <Text style={muted}>Unsorted</Text>
                  {unsortedFor(p).map(agentRow)}
                </View>
              );
            })}
          {Array.from(new Set(loose.map((a) => a.hostId))).map((host) => (
            <View key={host}>
              <Text style={text}>Unsorted ({host})</Text>
              {loose.filter((a) => a.hostId === host).map(agentRow)}
            </View>
          ))}
        </>
      ) : (
        projects
          .filter((p) => p.key === filter)
          .map((p) => {
            const all = new Set(p.nodes.map((n) => n.id));
            const chosen = p.nodes.find((n) => n.id === selected);
            return (
              <View key={p.key} style={{ gap: 8 }}>
                <Text style={{ ...text, fontSize: 17, fontWeight: "600" }}>
                  {p.title}
                </Text>
                {button("Add root node", () => edit(p.key))}
                {props.layout.compact ? (
                  orderedNodes(
                    p.nodes.filter((n) => !n.parent || !all.has(n.parent)),
                  ).map((n) => renderNode(p, n, 0, all, new Map(), true))
                ) : (
                  <Graph
                    project={props.host.id + "/" + p.key}
                    nodes={p.nodes}
                    selected={selected}
                    onSelect={setSelected}
                    colors={c}
                    counts={Object.fromEntries(
                      p.nodes.map((n) => [n.id, counts(p, n.id)]),
                    )}
                  />
                )}
                {chosen && (
                  <View
                    style={{
                      borderWidth: 1,
                      borderColor: c.border,
                      padding: 10,
                      gap: 5,
                    }}
                  >
                    <Text style={text}>
                      {chosen.title} · {chosen.status} · {counts(p, chosen.id)}
                    </Text>
                    <Text style={muted}>{chosen.notes}</Text>
                    {chosen.links.map((l) => (
                      <Text key={l.url} style={muted}>
                        {l.label}: {l.url}
                      </Text>
                    ))}
                    {attached(p, chosen.id).map(agentRow)}
                    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                      {button("Edit", () => edit(p.key, chosen))}
                      {button("Add child", () =>
                        edit(p.key, undefined, chosen.id),
                      )}
                      {button("Start agent", () => {
                        edit(p.key, chosen);
                        setWorkspaceId("");
                        setPrompt("");
                      })}
                    </View>
                  </View>
                )}
                <Text style={muted}>Unsorted</Text>
                {unsortedFor(p).map(agentRow)}
              </View>
            );
          })
      )}
      <Text style={text}>Add project from a local checkout</Text>
      <TextInput
        placeholder="Project title"
        placeholderTextColor={c.foregroundMuted}
        value={projectTitle}
        onChangeText={setProjectTitle}
        style={input}
      />
      <TextInput
        placeholder="Checkout path"
        placeholderTextColor={c.foregroundMuted}
        value={projectPath}
        onChangeText={setProjectPath}
        style={input}
      />
      {button(
        "Add project",
        () =>
          void action(async () => {
            await addProject({ title: projectTitle, path: projectPath });
            setProjectTitle("");
            setProjectPath("");
          }),
      )}
      {editing && (
        <View
          style={{ gap: 7, borderWidth: 1, borderColor: c.border, padding: 10 }}
        >
          <Text style={text}>
            {editing.id ? "Edit node or start agent" : "New node"}
          </Text>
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
                  {button((state === s ? "✓ " : "") + s, () => setState(s))}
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
            "Save node",
            () =>
              void action(async () => {
                await save({
                  ...editing,
                  title,
                  status: state,
                  links: JSON.parse(links),
                  notes,
                });
                setEditing(null);
              }),
          )}
          {editing.id && (
            <>
              <Text style={text}>Start agent in a workspace</Text>
              {localWorkspaces.map((w) => (
                <View key={w.ref.key}>
                  {button((workspaceId === w.id ? "✓ " : "") + w.name, () =>
                    setWorkspaceId(w.id),
                  )}
                </View>
              ))}
              <TextInput
                placeholder="Provider"
                placeholderTextColor={c.foregroundMuted}
                value={provider}
                onChangeText={setProvider}
                style={input}
              />
              <TextInput
                placeholder="Prompt"
                placeholderTextColor={c.foregroundMuted}
                value={prompt}
                onChangeText={setPrompt}
                multiline
                style={input}
              />
              {button(
                "Create agent",
                () =>
                  void action(async () => {
                    if (!workspaceId) throw Error("Select a workspace");
                    const agent = await paseo.workspaces
                      .ref(workspaceId)
                      .agents.create({
                        config: { provider },
                        prompt: prompt || undefined,
                        metadata: {
                          "ciayn.node": {
                            project: editing.project,
                            node: editing.id!,
                          },
                        },
                      });
                    props.navigation?.openAgent({
                      agentId: agent.id,
                      serverId: props.host.id,
                    });
                    setEditing(null);
                  }),
              )}
            </>
          )}
          {button("Cancel", () => setEditing(null))}
        </View>
      )}
    </ScrollView>
  );
}
