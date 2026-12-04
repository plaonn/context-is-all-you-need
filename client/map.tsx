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
      <Text style={{ color: c.accent }}>{label}</Text>
    </Pressable>
  );
  function agentRow(a: Agent) {
    const summary = object(a.metadata["ciayn.summary"]);
    const proposal = object(a.metadata["ciayn.proposal"]);
    const target = projects
      .find((p) => p.key === proposal.project)
      ?.nodes.find((n) => n.id === proposal.node);
    return (
      <View key={a.ref.key} style={{ marginLeft: 16, paddingVertical: 4 }}>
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
  function renderNode(p: Project, n: Node, depth: number): React.ReactNode {
    const kids = p.nodes.filter((x) => x.parent === n.id);
    const descendants = (id: string, seen = new Set<string>()): Agent[] => {
      if (seen.has(id)) return [];
      seen.add(id);
      return [
        ...agentList.filter((a) => {
          const x = object(a.metadata["ciayn.node"]);
          return x.project === p.key && x.node === id;
        }),
        ...p.nodes
          .filter((x) => x.parent === id)
          .flatMap((x) => descendants(x.id, seen)),
      ];
    };
    const attached = agentList.filter((a) => {
      const x = object(a.metadata["ciayn.node"]);
      return x.project === p.key && x.node === n.id;
    });
    const total = descendants(n.id);
    const waiting = total.filter(
      (a) =>
        a.requiresAttention ||
        ["needs-review", "needs-decision"].includes(
          String(object(a.metadata["ciayn.summary"]).state),
        ),
    ).length;
    const running = total.filter((a) => a.status === "running").length;
    const errors = total.filter(
      (a) => a.status === "error" || a.attentionReason === "error",
    ).length;
    const newest = attached
      .map((a) => object(a.metadata["ciayn.summary"]))
      .filter((s) => typeof s.at === "string")
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    const key = p.key + "/" + n.id;
    return (
      <View
        key={key}
        style={{
          marginLeft: depth ? 14 : 0,
          borderLeftWidth: depth ? 1 : 0,
          borderColor: c.border,
          paddingLeft: 6,
          marginVertical: 4,
        }}
      >
        <Pressable
          onPress={() => setCollapsed((v) => ({ ...v, [key]: !v[key] }))}
        >
          <Text style={text}>
            {collapsed[key] ? "▸" : "▾"} {n.title} · {n.status} · waiting{" "}
            {waiting} / running {running} / error {errors}
          </Text>
          <Text style={muted}>{String(newest?.line ?? "")}</Text>
        </Pressable>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {button("Edit", () => edit(p.key, n))}
          {button("Add child", () => edit(p.key, undefined, n.id))}
          {button("Start agent", () => {
            edit(p.key, n);
            setWorkspaceId("");
            setPrompt("");
          })}
        </View>
        {!collapsed[key] && (
          <>
            {attached.map(agentRow)}
            {kids.map((k) => renderNode(p, k, depth + 1))}
          </>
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
        {button("All projects", () => setFilter("all"))}
        {projects.map((p) => (
          <View key={p.key}>{button(p.title, () => setFilter(p.key))}</View>
        ))}
        {button("Refresh", () => void result.refetch())}
      </View>
      {projects
        .filter((p) => filter === "all" || filter === p.key)
        .map((p) => (
          <View key={p.key}>
            <Text style={{ ...text, fontSize: 17, fontWeight: "600" }}>
              {p.title}
            </Text>
            {button("Add root node", () => edit(p.key))}
            {p.nodes
              .filter(
                (n) => !n.parent || !p.nodes.some((x) => x.id === n.parent),
              )
              .map((n) => renderNode(p, n, 0))}
            <Text style={muted}>Unsorted</Text>
            {unsortedFor(p).map(agentRow)}
          </View>
        ))}
      {Array.from(new Set(loose.map((a) => a.hostId))).map((host) => (
        <View key={host}>
          <Text style={text}>Unsorted ({host})</Text>
          {loose.filter((a) => a.hostId === host).map(agentRow)}
        </View>
      ))}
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
