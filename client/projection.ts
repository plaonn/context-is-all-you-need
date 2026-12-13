import type {
  PluginAgentSnapshot as Agent,
  PluginWorkspaceSnapshot as Workspace,
  PluginProjectSnapshot as PaseoProject,
} from "@getpaseo/plugin";
export type Badge =
  | "Error"
  | "Approval needed"
  | "Decision needed"
  | "Review needed"
  | "Running"
  | "Done"
  | "Idle";
export const badgeOrder: Badge[] = [
  "Error",
  "Approval needed",
  "Decision needed",
  "Review needed",
  "Running",
  "Done",
  "Idle",
];
export const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
export function badge(
  a: Pick<Agent, "status" | "attentionReason" | "metadata">,
  background = false,
): Badge {
  const s = object(a.metadata["ciayn.summary"]);
  if (a.status === "error") return "Error";
  if (a.attentionReason === "permission") return "Approval needed";
  if (s.state === "needs-decision" && (!background || s.source === "self"))
    return "Decision needed";
  if (
    (s.state === "needs-review" && (!background || s.source === "self")) ||
    (!background && a.attentionReason === "finished" && s.source !== "self")
  )
    return "Review needed";
  if (a.status === "running") return "Running";
  if (s.state === "done") return "Done";
  return "Idle";
}
/**
 * Whether a thread explicitly asks for the owner: a permission prompt, or its
 * own report asking for a decision or review. A turn that merely ended, idle
 * time and the automatic tail summary never count. A report is out of date
 * while the thread runs again.
 */
export function ownerInput(
  a: Pick<Agent, "status" | "attentionReason" | "metadata">,
) {
  if (a.attentionReason === "permission") return true;
  const s = object(a.metadata["ciayn.summary"]);
  return (
    a.status !== "running" &&
    s.source === "self" &&
    (s.state === "needs-decision" || s.state === "needs-review")
  );
}
export function attention(
  agents: Pick<Agent, "status" | "attentionReason" | "metadata">[],
) {
  return {
    waiting: agents.filter(ownerInput).length,
    errors: agents.filter((a) => a.status === "error").length,
  };
}
export function urgent(
  agents: Agent[],
  isBackground: (a: Agent) => boolean = () => false,
) {
  return [...agents].sort(
    (a, b) =>
      badgeOrder.indexOf(badge(a, isBackground(a))) -
        badgeOrder.indexOf(badge(b, isBackground(b))) ||
      b.lastActivityAt.localeCompare(a.lastActivityAt),
  )[0];
}
export function nodeLink(w: Workspace, a?: Agent) {
  const override = object(a?.metadata["ciayn.node"]);
  const link =
    typeof override.project === "string" && typeof override.node === "string"
      ? override
      : object(w.metadata["ciayn.node"]);
  return typeof link.project === "string" && typeof link.node === "string"
    ? { project: link.project, node: link.node }
    : null;
}
export function projectIdentity(
  p: PaseoProject,
  hostId: string,
  identities: Record<
    string,
    { key: string; remote: string | null; root: string }
  >,
) {
  const found = p.hostId === hostId ? identities[p.rootPath] : undefined;
  return found?.remote
    ? `remote:${found.remote}`
    : `host:${p.hostId}:${p.rootPath}`;
}
export function backgroundGroups(workspaces: Workspace[], agents: Agent[]) {
  const regular = new Set(
    workspaces.filter((w) => !w.background).map((w) => w.ref.key),
  );
  const normalAgents = new Set(
    agents.filter((a) => regular.has(a.workspace.key)).map((a) => a.ref.key),
  );
  const backgrounds = workspaces.filter((w) => w.background);
  const attached = new Set(
    agents
      .filter((a) => {
        if (!a.parentAgent || !normalAgents.has(a.parentAgent.key))
          return false;
        const parent = agents.find((x) => x.ref.key === a.parentAgent?.key);
        const aw = workspaces.find((w) => w.ref.key === a.workspace.key),
          pw = workspaces.find((w) => w.ref.key === parent?.workspace.key);
        return !!aw && !!pw && aw.project.key === pw.project.key;
      })
      .map((a) => a.ref.key),
  );
  const lifted = agents.filter(
    (a) =>
      backgrounds.some((w) => w.ref.key === a.workspace.key) &&
      ["Error", "Approval needed", "Decision needed", "Review needed"].includes(
        badge(a, true),
      ),
  );
  return { count: backgrounds.length, lifted, attached };
}
export function relativeTime(at: string | null, now = Date.now()): string {
  if (!at) return "";
  const delta = Math.max(0, now - Date.parse(at));
  if (!Number.isFinite(delta)) return "";
  if (delta < 60000) return "now";
  if (delta < 3600000) return `${Math.floor(delta / 60000)}m ago`;
  if (delta < 86400000) return `${Math.floor(delta / 3600000)}h ago`;
  return `${Math.floor(delta / 86400000)}d ago`;
}
export function liveIdeaPaths(
  nodes: { id: string; parent: string | null }[],
  direct: Set<string>,
) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const visible = new Set<string>();
  for (const id of direct) {
    let node = byId.get(id);
    const visited = new Set<string>();
    while (node && !visited.has(node.id)) {
      visible.add(node.id);
      visited.add(node.id);
      node = node.parent ? byId.get(node.parent) : undefined;
    }
  }
  const hidden = new Map<string | null, number>();
  for (const node of nodes)
    if (
      !visible.has(node.id) &&
      (node.parent === null || visible.has(node.parent))
    )
      hidden.set(node.parent, (hidden.get(node.parent) ?? 0) + 1);
  return { visible, hidden };
}
