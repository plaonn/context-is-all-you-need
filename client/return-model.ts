import { branches } from "./portfolio-model";

/**
 * Whether something dated `at` happened after the last look. Without a last
 * look (first visit, or a document that cannot be read) nothing has changed,
 * so nothing is guessed.
 */
export function after(
  at: string | null | undefined,
  look: string | null | undefined,
) {
  if (!at || !look) return false;
  const a = Date.parse(at),
    b = Date.parse(look);
  return Number.isFinite(a) && Number.isFinite(b) && a > b;
}

/** Ids of the items dated after the last look. */
export function changedIds(
  items: { id: string; at: string | null | undefined }[],
  look: string | null | undefined,
) {
  return new Set(items.filter((i) => after(i.at, look)).map((i) => i.id));
}

/** Commits among `recent` made after the last look, or null without one. */
export function commitsSince(
  recent: string[],
  look: string | null | undefined,
): number | null {
  if (!look) return null;
  return recent.filter((at) => after(at, look)).length;
}

/** A work node has the local mark when its branch has commits on no remote. */
export const isLocal = (git: { unpushed: number | null } | null | undefined) =>
  !!git && git.unpushed !== null && git.unpushed > 0;

export type Idea = {
  id: string;
  parent: string | null;
  title: string;
  status: string;
  notes: string;
  updated: string;
};
export type ProjectGitFacts = {
  branch: {
    name: string;
    head: { id: string; at: string; subject: string };
    recent: string[];
  } | null;
  readme: { text: string; at: string | null } | null;
};
export type DetailLine = {
  kind: "why" | "howFar" | "blocked" | "unreadable";
  text: string;
  source: { kind: "idea" | "readme" | "git" | "map"; label: string };
  at: string | null;
  /** The idea that the line opens, if any. */
  node: string | null;
  /** Worked out by the plugin rather than read from a record. */
  inferred: boolean;
  /** For how far: commits on the default branch since the last look. */
  since?: number | null;
};

/** The first paragraph of `text` on one line, cut to `max` characters. */
export function firstParagraph(text: string, max = 280) {
  const paragraph =
    text
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .find(Boolean) ?? "";
  return paragraph.length <= max
    ? paragraph
    : paragraph.slice(0, max - 1).trimEnd() + "…";
}

/**
 * The lines of the project node's detail panel that git and the map can fill:
 * why, how far and blocked by, in that order. A line with nothing behind it is
 * left out. `git` is undefined while it loads and null when it could not be
 * read; the latter names git as unreadable instead of drawing its lines.
 */
export function projectLines({
  nodes,
  git,
  look,
}: {
  nodes: Idea[];
  git: ProjectGitFacts | null | undefined;
  look: string | null | undefined;
}): DetailLine[] {
  const lines: DetailLine[] = [];
  const ordered = branches(nodes, Number.POSITIVE_INFINITY).rows.map(
    (row) => row.node,
  );
  const reason = ordered.find(
    (n) => n.status === "active" && n.notes.trim() !== "",
  );
  if (reason)
    lines.push({
      kind: "why",
      text: firstParagraph(reason.notes),
      source: { kind: "idea", label: reason.title },
      at: reason.updated,
      node: reason.id,
      inferred: true,
    });
  else if (git?.readme)
    lines.push({
      kind: "why",
      text: git.readme.text,
      source: { kind: "readme", label: "README" },
      at: git.readme.at,
      node: null,
      inferred: true,
    });
  if (git?.branch)
    lines.push({
      kind: "howFar",
      text: git.branch.head.subject,
      source: { kind: "git", label: git.branch.name },
      at: git.branch.head.at,
      node: null,
      inferred: true,
      since: commitsSince(git.branch.recent, look),
    });
  const blocked = nodes
    .filter((n) => n.status === "blocked")
    .sort(
      (a, b) =>
        b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title),
    );
  if (blocked.length)
    lines.push({
      kind: "blocked",
      text:
        blocked
          .slice(0, 3)
          .map((n) => n.title)
          .join(", ") + (blocked.length > 3 ? ` +${blocked.length - 3}` : ""),
      source: { kind: "map", label: "" },
      at: blocked[0].updated,
      node: blocked[0].id,
      inferred: false,
    });
  if (git === null)
    lines.push({
      kind: "unreadable",
      text: "",
      source: { kind: "git", label: "" },
      at: null,
      node: null,
      inferred: false,
    });
  return lines;
}
