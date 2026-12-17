import {
  readFile,
  readdir,
  writeFile,
  mkdir,
  realpath,
  unlink,
} from "node:fs/promises";
import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { parse, stringify } from "yaml";
import { ulid } from "ulid";
import {
  node as nodeSchema,
  project as projectSchema,
  type status as statusSchema,
} from "../shared/contracts";
import type { z } from "zod";
const execFile = promisify(execFileCb);
type Status = z.infer<typeof statusSchema>;
export type Node = z.infer<typeof nodeSchema>;
export type Project = z.infer<typeof projectSchema>;
const safe = (s: string) => {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(s)) throw Error("Invalid identifier");
  return s;
};
const git = async (cwd: string, ...args: string[]) =>
  (
    await execFile("git", ["-C", cwd, ...args], { maxBuffer: 1024 * 1024 })
  ).stdout.trim();
export function parseNode(
  text: string,
): Node & { extra: Record<string, unknown> } {
  const m = /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!m) throw Error("Invalid node front matter");
  const data: unknown = parse(m[1]);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw Error("Invalid node metadata");
  const object = data as Record<string, unknown>;
  const parsed = nodeSchema.parse({
    ...object,
    notes: m[2].replace(/^\r?\n/, ""),
  });
  return { ...parsed, extra: object };
}
export function writeNode(
  n: Node,
  extra: Record<string, unknown> = {},
): string {
  const { notes, ...fields } = n;
  return `---\n${stringify({ ...extra, ...fields })}---\n\n${notes}`;
}
export function normalizeRemote(remote: string): string {
  let s = remote
    .trim()
    .replace(/^[^@/]+@([^:]+):/, "$1/")
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/^[^@/]+@/, "")
    .replace(/\.git\/?$/, "")
    .replace(/\/+$/, "");
  return s.toLowerCase();
}
export function matchProject(
  projects: Project[],
  root: string,
  remote: string | null,
): string | null {
  const normalized = remote ? normalizeRemote(remote) : null;
  const matches = projects.filter(
    (p) =>
      p.match.paths.includes(root) ||
      (normalized &&
        p.match.remotes.some((r) => normalizeRemote(r) === normalized)),
  );
  return matches.length === 1 ? matches[0].key : null;
}
export class MapStore {
  constructor(public root: string) {}
  async validate() {
    if (!path.isAbsolute(this.root))
      throw Error("Configure an absolute map repository path");
    const root = await realpath(this.root);
    if (root !== (await git(root, "rev-parse", "--show-toplevel")))
      throw Error("Map path must be the git repository root");
    const config = JSON.parse(
      await readFile(path.join(root, "ciayn.json"), "utf8"),
    );
    if (config.format !== 1) throw Error("Unsupported map format");
    this.root = root;
  }
  async list(): Promise<Project[]> {
    await this.validate();
    if (await git(this.root, "diff", "--name-only", "--diff-filter=U"))
      throw Error("Map repository has merge conflicts; resolve them with git");
    const dir = path.join(this.root, "projects");
    let keys: string[];
    try {
      keys = (await readdir(dir, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch (e: any) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
    const projects: Project[] = [];
    for (const key of keys) {
      safe(key);
      const base = path.join(dir, key);
      const raw = JSON.parse(
        await readFile(path.join(base, "project.json"), "utf8"),
      );
      if (raw.key !== key) throw Error("Project key does not match directory");
      let files: string[];
      try {
        files = await readdir(path.join(base, "nodes"));
      } catch (e: any) {
        if (e.code === "ENOENT") files = [];
        else throw e;
      }
      const nodes: Node[] = [];
      for (const file of files.filter((f) => f.endsWith(".md"))) {
        const id = safe(file.slice(0, -3));
        const n = parseNode(
          await readFile(path.join(base, "nodes", file), "utf8"),
        );
        if (n.id !== id) throw Error("Node id does not match filename");
        const { extra, ...rest } = n;
        nodes.push(rest);
      }
      projects.push(projectSchema.parse({ ...raw, nodes }));
    }
    return projects;
  }
  async match(paths: string[]): Promise<Record<string, string | null>> {
    const projects = await this.list();
    const result: Record<string, string | null> = {};
    for (const p of paths) {
      let root = p,
        remote: string | null = null;
      try {
        root = await git(p, "rev-parse", "--show-toplevel");
        remote = await git(p, "remote", "get-url", "origin");
      } catch {}
      result[p] = matchProject(projects, root, remote);
    }
    return result;
  }
  async identities(paths: string[]) {
    const projects = await this.list();
    const result: Record<
      string,
      { key: string; remote: string | null; root: string }
    > = {};
    for (const source of paths) {
      let root = source,
        remote: string | null = null;
      try {
        root = await git(source, "rev-parse", "--show-toplevel");
        remote = normalizeRemote(
          await git(root, "remote", "get-url", "origin"),
        );
      } catch {}
      const existing = matchProject(projects, root, remote);
      const key =
        existing ??
        (remote ?? root)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
      result[source] = { key: safe(key), remote, root };
    }
    return result;
  }
  async save(input: {
    project: string;
    source?: { title: string; path: string };
    id?: string;
    parent: string | null;
    title: string;
    status: Status;
    links: { label: string; url: string }[];
    notes: string;
  }): Promise<Node> {
    const all = await this.list();
    let p = all.find((p) => p.key === safe(input.project));
    let projectFile: string | null = null;
    if (!p) {
      if (!input.source || input.id || input.parent)
        throw Error("Project not found");
      const identity = (await this.identities([input.source.path]))[
        input.source.path
      ];
      if (identity.key !== input.project)
        throw Error("Project identity changed");
      p = {
        key: identity.key,
        title: input.source.title,
        match: {
          remotes: identity.remote ? [identity.remote] : [],
          paths: identity.remote ? [] : [identity.root],
        },
        nodes: [],
      };
      projectFile = path.join(this.root, "projects", p.key, "project.json");
      await this.assertWritable(projectFile);
    }
    const id = input.id ? safe(input.id) : ulid();
    const old = p.nodes.find((n) => n.id === id);
    if (input.id && !old) throw Error("Node not found");
    if (input.parent && !p.nodes.some((n) => n.id === input.parent))
      throw Error("Parent not found");
    let ancestor = input.parent;
    const seen = new Set<string>();
    while (ancestor) {
      if (ancestor === id || seen.has(ancestor)) throw Error("Parent cycle");
      seen.add(ancestor);
      ancestor = p.nodes.find((n) => n.id === ancestor)?.parent ?? null;
    }
    const filename = path.join(
      this.root,
      "projects",
      p.key,
      "nodes",
      `${id}.md`,
    );
    let extra: Record<string, unknown> = {};
    if (old) extra = parseNode(await readFile(filename, "utf8")).extra;
    const now = new Date().toISOString();
    const n = nodeSchema.parse({
      id,
      title: input.title,
      parent: input.parent,
      status: input.status,
      links: input.links,
      created: old?.created ?? now,
      updated: now,
      notes: input.notes,
    });
    await this.assertWritable(filename);
    await mkdir(path.dirname(filename), { recursive: true });
    if (projectFile)
      await writeFile(
        projectFile,
        JSON.stringify(
          { key: p.key, title: p.title, match: p.match },
          null,
          2,
        ) + "\n",
        { flag: "wx" },
      );
    await writeFile(filename, writeNode(n, extra), "utf8");
    const files = [filename, ...(projectFile ? [projectFile] : [])].map(
      (file) => path.relative(this.root, file),
    );
    await git(this.root, "add", "--", ...files);
    await git(
      this.root,
      "commit",
      "--only",
      "-m",
      !old
        ? "Add map node"
        : old.parent !== n.parent
          ? "Move map node"
          : "Update map node",
      "--",
      ...files,
    );
    return n;
  }
  /**
   * Delete a node. Its children move up to its parent (or the top level), so
   * nothing below it is lost. Workspace links are left as they are; a link to
   * a missing node shows as an unlinked workspace. One local commit.
   */
  async remove(input: {
    project: string;
    id: string;
  }): Promise<{ deleted: string; lifted: string[] }> {
    const p = (await this.list()).find((p) => p.key === safe(input.project));
    const id = safe(input.id);
    const old = p?.nodes.find((n) => n.id === id);
    if (!p || !old) throw Error("Node not found");
    const dir = path.join(this.root, "projects", p.key, "nodes");
    const file = (node: string) => path.join(dir, `${safe(node)}.md`);
    const children = p.nodes.filter((n) => n.parent === id);
    for (const f of [id, ...children.map((n) => n.id)])
      await this.assertWritable(file(f));
    const now = new Date().toISOString();
    for (const child of children) {
      const parsed = parseNode(await readFile(file(child.id), "utf8"));
      const { extra, ...rest } = parsed;
      await writeFile(
        file(child.id),
        writeNode({ ...rest, parent: old.parent, updated: now }, extra),
        "utf8",
      );
    }
    await unlink(file(id));
    const files = [id, ...children.map((n) => n.id)].map((f) =>
      path.relative(this.root, file(f)),
    );
    await git(this.root, "add", "-A", "--", ...files);
    await git(
      this.root,
      "commit",
      "--only",
      "-m",
      "Delete map node",
      "--",
      ...files,
    );
    return { deleted: id, lifted: children.map((n) => n.id) };
  }
  async assertWritable(file: string) {
    const rel = path.relative(this.root, file);
    const s = await git(this.root, "status", "--porcelain", "--", rel);
    if (s)
      throw Error(
        "Map file has uncommitted changes or a conflict; resolve it first",
      );
  }
  async addProject(title: string, source: string): Promise<string> {
    await this.validate();
    const root = await git(source, "rev-parse", "--show-toplevel");
    let remote: string | null = null;
    try {
      remote = normalizeRemote(await git(root, "remote", "get-url", "origin"));
    } catch {}
    const key = (remote ?? path.basename(root))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    safe(key);
    const existing = await this.list();
    if (existing.some((p) => p.key === key))
      throw Error("Project key already exists");
    const file = path.join(this.root, "projects", key, "project.json");
    await this.assertWritable(file);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(
      file,
      JSON.stringify(
        {
          key,
          title,
          match: {
            remotes: remote ? [remote] : [],
            paths: remote ? [] : [root],
          },
        },
        null,
        2,
      ) + "\n",
      { flag: "wx" },
    );
    await git(this.root, "add", "--", path.relative(this.root, file));
    await git(
      this.root,
      "commit",
      "--only",
      "-m",
      "Add map project",
      "--",
      path.relative(this.root, file),
    );
    return key;
  }
}
