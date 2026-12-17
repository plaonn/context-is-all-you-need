import { readFile } from "node:fs/promises";
import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import type { z } from "zod";
import type {
  projectGit as projectGitSchema,
  workGit as workGitSchema,
} from "../shared/contracts";
const execFile = promisify(execFileCb);
export type Commit = { id: string; at: string; subject: string };
export type WorkGit = z.infer<typeof workGitSchema>;
export type ProjectGit = z.infer<typeof projectGitSchema>;

/**
 * Read-only plumbing only. Commands that inspect the work tree (`status`,
 * `diff`) are avoided: they can run a repository's fsmonitor hook, and the
 * plugin reads repositories it did not create.
 */
const git = async (cwd: string, ...args: string[]) =>
  (
    await execFile("git", ["--no-optional-locks", "-C", cwd, ...args], {
      maxBuffer: 1024 * 1024,
      timeout: 10000,
    })
  ).stdout.trim();
const optional = (promise: Promise<string>) =>
  promise.then(
    (value) => value || null,
    () => null,
  );
const commitFormat = "--format=%H%x00%cI%x00%s";
function parseCommit(line: string | null): Commit | null {
  const [id, at, subject] = (line ?? "").split("\0");
  return id && at ? { id, at, subject: subject ?? "" } : null;
}
const lastCommit = async (cwd: string, ref: string) =>
  parseCommit(
    await optional(git(cwd, "log", "-1", commitFormat, ref, "--")),
  );

/**
 * One work checkout: its branch, last commit and how many commits on it are
 * on no remote. The count uses the remote-tracking refs as they are; the
 * plugin never fetches, so it can be out of date. It is null when the
 * repository has no remote at all, because then nothing could be pushed.
 */
export async function readWork(directory: string): Promise<WorkGit | null> {
  if (!path.isAbsolute(directory)) return null;
  try {
    const head = await lastCommit(directory, "HEAD");
    if (!head) return null;
    const branch = await optional(
      git(directory, "symbolic-ref", "--quiet", "--short", "HEAD"),
    );
    const remotes = (await git(directory, "remote")).split("\n").filter(Boolean);
    const unpushed = remotes.length
      ? Number(
          await git(directory, "rev-list", "--count", "HEAD", "--not", "--remotes"),
        )
      : null;
    return {
      branch,
      head,
      unpushed: Number.isInteger(unpushed) ? unpushed : null,
    };
  } catch {
    return null;
  }
}

/**
 * The default branch: the one `origin/HEAD` names, else `main` or `master`,
 * else the checked-out branch. Of its local and remote-tracking refs, the one
 * with the newer last commit is used.
 */
async function defaultBranch(root: string) {
  const remoteHead = await optional(
    git(root, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"),
  );
  const names = [
    remoteHead?.replace(/^origin\//, ""),
    "main",
    "master",
    await optional(git(root, "symbolic-ref", "--quiet", "--short", "HEAD")),
  ].filter((name): name is string => !!name);
  for (const name of names) {
    const candidates = (
      await Promise.all(
        [`refs/heads/${name}`, `refs/remotes/origin/${name}`].map(
          async (ref) => ({ ref, head: await lastCommit(root, ref) }),
        ),
      )
    ).filter((c): c is { ref: string; head: Commit } => !!c.head);
    if (!candidates.length) continue;
    candidates.sort((a, b) => Date.parse(b.head.at) - Date.parse(a.head.at));
    return { name, ...candidates[0] };
  }
  return null;
}

/** At most this many recent commit dates are returned per project. */
export const recentLimit = 200;

/**
 * The project repository: the default branch with its last commit and the
 * dates of its recent first-parent commits, and the opening paragraph of the
 * README with the date of its last commit.
 */
export async function readProject(root: string): Promise<ProjectGit | null> {
  if (!path.isAbsolute(root)) return null;
  try {
    const top = await git(root, "rev-parse", "--show-toplevel");
    const found = await defaultBranch(top);
    const branch = found
      ? {
          name: found.name,
          head: found.head,
          recent: (
            await git(
              top,
              "log",
              "-n",
              String(recentLimit),
              "--first-parent",
              "--format=%cI",
              found.ref,
              "--",
            )
          )
            .split("\n")
            .filter(Boolean),
        }
      : null;
    let readme: ProjectGit["readme"] = null;
    for (const name of ["README.md", "README", "readme.md", "Readme.md"]) {
      const text = await readFile(path.join(top, name), "utf8").catch(
        () => null,
      );
      const intro = text === null ? null : readmeIntro(text);
      if (!intro) continue;
      readme = {
        text: intro,
        at:
          parseCommit(
            await optional(
              git(top, "log", "-1", commitFormat, "HEAD", "--", name),
            ),
          )?.at ?? null,
      };
      break;
    }
    return { branch, readme };
  } catch {
    return null;
  }
}

/**
 * The first paragraph of prose in a README, without headings, badges, HTML,
 * code blocks or Markdown markup, cut to `max` characters on a word boundary.
 */
export function readmeIntro(text: string, max = 280): string | null {
  const body = text
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "");
  for (const paragraph of body.split(/\n\s*\n/)) {
    const lines = paragraph
      .split("\n")
      .map((line) => line.trim())
      .filter(
        (line) =>
          line &&
          !/^#{1,6}\s/.test(line) &&
          !/^(!\[|\[!\[|<)/.test(line) &&
          !/^([-=*_]\s*){3,}$/.test(line) &&
          !/^[|>]/.test(line),
      );
    if (!lines.length || /^([-*+]|\d+\.)\s/.test(lines[0])) continue;
    const plain = lines
      .join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/(\*\*|__)(.*?)\1/g, "$2")
      .replace(/(^|\W)[*_](\S[^*_]*?)[*_](?=\W|$)/g, "$1$2")
      .replace(/\s+/g, " ")
      .trim();
    if (!plain) continue;
    if (plain.length <= max) return plain;
    const cut = plain.slice(0, max - 1);
    const space = cut.lastIndexOf(" ");
    return (space > max / 2 ? cut.slice(0, space) : cut).trimEnd() + "…";
  }
  return null;
}

/** Reads every path, a few at a time; a path that cannot be read is null. */
export async function readAll<T>(
  paths: string[],
  read: (path: string) => Promise<T | null>,
  limit = 4,
): Promise<Record<string, T | null>> {
  const unique = Array.from(new Set(paths));
  const result: Record<string, T | null> = {};
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, unique.length) }, async () => {
      while (next < unique.length) {
        const p = unique[next++];
        result[p] = await read(p).catch(() => null);
      }
    }),
  );
  return result;
}
