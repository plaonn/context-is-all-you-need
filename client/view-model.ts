export type TreeNode = { id: string; parent: string | null; title: string };
export type Signal = {
  node: string;
  waiting: boolean;
  error: boolean;
  running: boolean;
};
export function selectActive(nodes: TreeNode[], signals: Signal[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const active = new Set(
    signals.map((s) => s.node).filter((id) => byId.has(id)),
  );
  const path = new Set(active);
  for (const id of active) {
    let n = byId.get(id);
    const seen = new Set<string>();
    while (n?.parent && !seen.has(n.parent)) {
      seen.add(n.parent);
      n = byId.get(n.parent);
      if (n) path.add(n.id);
    }
  }
  const visible = new Set(path);
  for (const n of nodes)
    if (n.parent && active.has(n.parent)) visible.add(n.id);
  const hidden = new Map<string | null, number>();
  for (const n of nodes)
    if (!visible.has(n.id) && (n.parent === null || path.has(n.parent)))
      hidden.set(n.parent, (hidden.get(n.parent) ?? 0) + 1);
  return { active, visible, hidden };
}
export function priority(signals: Signal[]) {
  return signals.some((s) => s.waiting)
    ? 0
    : signals.some((s) => s.error)
      ? 1
      : signals.some((s) => s.running)
        ? 2
        : 3;
}
export function orderedNodes<T extends TreeNode>(nodes: T[]) {
  return [...nodes].sort(
    (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  );
}
