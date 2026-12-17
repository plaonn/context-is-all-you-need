import { link } from "../shared/contracts";

/** One row of the link form, as typed. */
export type LinkRow = { label: string; url: string };
type Tree = { id: string; parent: string | null; title: string };

export const toRows = (links: { label: string; url: string }[]): LinkRow[] =>
  links.map((l) => ({ label: l.label, url: l.url }));

/**
 * Turn link form rows into node links. Empty rows are dropped; a blank label
 * becomes the URL's host. A row whose URL is not valid has error "url" and
 * nothing is saved until it is fixed.
 */
export function rowsToLinks(rows: LinkRow[]): {
  links: { label: string; url: string }[];
  errors: ("url" | null)[];
} {
  const links: { label: string; url: string }[] = [];
  const errors = rows.map((row) => {
    const url = row.url.trim(),
      label = row.label.trim();
    if (!url && !label) return null;
    const parsed = link.shape.url.safeParse(url);
    if (!parsed.success) return "url" as const;
    let host = "";
    try {
      host = new URL(url).host;
    } catch {}
    links.push({ label: label || host || url, url });
    return null;
  });
  return { links, errors };
}

/** The node and every node below it. */
export function subtree(nodes: Tree[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of nodes)
      if (n.parent && out.has(n.parent) && !out.has(n.id)) {
        out.add(n.id);
        grew = true;
      }
  }
  return out;
}

/**
 * Where a node can move: every idea of the project except the node itself and
 * its descendants, in tree order (titles sorted per level). The current parent
 * is included and marked. Moving to the top level is offered separately.
 */
export function moveTargets(
  nodes: Tree[],
  id: string,
): { id: string; title: string; depth: number; current: boolean }[] {
  const blocked = subtree(nodes, id);
  const self = nodes.find((n) => n.id === id);
  const ids = new Set(nodes.map((n) => n.id));
  const out: { id: string; title: string; depth: number; current: boolean }[] =
    [];
  const visit = (parent: string | null, depth: number) => {
    for (const n of nodes
      .filter(
        (n) =>
          (parent === null
            ? !n.parent || !ids.has(n.parent)
            : n.parent === parent) && !blocked.has(n.id),
      )
      .sort((a, b) => a.title.localeCompare(b.title))) {
      out.push({
        id: n.id,
        title: n.title,
        depth,
        current: self?.parent === n.id,
      });
      visit(n.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

/** Children that move up to the deleted node's parent. */
export const liftedChildren = (nodes: Tree[], id: string) =>
  nodes.filter((n) => n.parent === id).map((n) => n.id);
