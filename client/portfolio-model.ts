import { orderedNodes, type TreeNode } from "./view-model";

/**
 * Prototype only. The map format has neither a task workflow state nor a
 * project goal, so both are supplied by the caller and never derived.
 */
export type TaskState = "in_progress" | "in_review";
export type PortfolioFacts = {
  goals: Record<string, string>;
  tasks: Record<string, TaskState>;
};

/**
 * The overview branches of one project: the first `limit` tasks in tree order
 * with their ancestors. Everything else is only counted.
 */
export function branches<T extends TreeNode>(
  nodes: T[],
  tasks: PortfolioFacts["tasks"],
  limit: number,
) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const tree: { node: T; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (node: T, depth: number) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    tree.push({ node, depth });
    for (const child of orderedNodes(nodes))
      if (child.parent === node.id) walk(child, depth + 1);
  };
  for (const n of orderedNodes(nodes))
    if (!n.parent || !byId.has(n.parent)) walk(n, 0);
  const active = tree.filter((row) => tasks[row.node.id]);
  const shown = new Set<string>();
  for (const { node } of active.slice(0, limit)) {
    let n: T | undefined = node;
    while (n && !shown.has(n.id)) {
      shown.add(n.id);
      n = n.parent ? byId.get(n.parent) : undefined;
    }
  }
  const rows = tree.filter((row) => shown.has(row.node.id));
  const more = active.filter((row) => !shown.has(row.node.id)).length;
  return { rows, more, collapsed: nodes.length - rows.length - more };
}

export const cardHeight = 44;
export const rootHeight = 90;
const rowGap = 8;
const indent = 24;
const columnGap = 28;
const columnMinimum = 300;

/**
 * Fixed overview geometry, computed from the hierarchy alone. It never reads or
 * writes the dragged positions of a focused project.
 */
export function overviewLayout(rowCounts: number[][], width: number) {
  const columns = Math.max(
    1,
    Math.min(rowCounts.length, Math.floor(width / columnMinimum)),
  );
  const columnWidth = Math.min(
    380,
    (width - columnGap * (columns - 1)) / columns,
  );
  let top = 0,
    tallest = 0;
  const projects = rowCounts.map((depths, i) => {
    if (i % columns === 0 && i) {
      top += tallest + columnGap;
      tallest = 0;
    }
    const x = (i % columns) * (columnWidth + columnGap);
    const root = { x, y: top, width: columnWidth, height: rootHeight };
    const rows = depths.map((depth, row) => {
      const inset = indent * (Math.min(depth, 4) + 1);
      return {
        x: x + inset,
        y: top + rootHeight + rowGap + row * (cardHeight + rowGap),
        width: columnWidth - inset,
        height: cardHeight,
      };
    });
    // One more line under the branches holds the collapsed counts.
    const footer = top + rootHeight + rowGap + rows.length * (cardHeight + rowGap);
    const height = footer - top + 28;
    tallest = Math.max(tallest, height);
    return { root, rows, footer: { x: x + indent, y: footer } };
  });
  return {
    projects,
    width: columns * columnWidth + columnGap * (columns - 1),
    height: top + tallest,
  };
}
