import { test } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  readAll,
  readProject,
  readWork,
  readmeIntro,
  recentLimit,
} from "../server/git";

const run = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-C", cwd, ...args], { stdio: "pipe" })
    .toString()
    .trim();
async function repo(dir: string) {
  run(dir, "init", "-q", "-b", "main");
  run(dir, "config", "user.name", "Example");
  run(dir, "config", "user.email", "test@example.com");
  run(dir, "config", "commit.gpgsign", "false");
}
async function commit(dir: string, file: string, text: string, message: string) {
  await writeFile(path.join(dir, file), text);
  run(dir, "add", "--", file);
  run(dir, "commit", "-q", "-m", message);
}
async function fixture() {
  const base = await mkdtemp(path.join(tmpdir(), "ciayn-git-"));
  const remote = path.join(base, "remote.git"),
    work = path.join(base, "work");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  execFileSync("git", ["clone", "-q", remote, work], { stdio: "pipe" });
  await repo(work);
  await commit(
    work,
    "README.md",
    "# Example\n\n![badge](https://example.com/b.svg)\n\nAn **example** app for [tests](https://example.com).\nSecond line.\n\nMore.\n",
    "Add readme",
  );
  run(work, "push", "-q", "-u", "origin", "main");
  return { base, remote, work };
}

test("a work checkout counts commits that are on no remote", async () => {
  const { base, work } = await fixture();
  try {
    let facts = await readWork(work);
    assert.equal(facts?.branch, "main");
    assert.equal(facts?.unpushed, 0);
    assert.equal(facts?.head.subject, "Add readme");
    await commit(work, "a.txt", "a", "Local one");
    await commit(work, "b.txt", "b", "Local two");
    facts = await readWork(work);
    assert.equal(facts?.unpushed, 2);
    // A branch without upstream counts only what no remote has.
    run(work, "switch", "-q", "-c", "feature", "origin/main");
    assert.equal((await readWork(work))?.unpushed, 0);
    await commit(work, "c.txt", "c", "Feature work");
    facts = await readWork(work);
    assert.equal(facts?.branch, "feature");
    assert.equal(facts?.unpushed, 1);
    // Detached HEAD has no branch.
    run(work, "switch", "-q", "--detach");
    assert.equal((await readWork(work))?.branch, null);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("without any remote, nothing could be pushed, so the count is unknown", async () => {
  const base = await mkdtemp(path.join(tmpdir(), "ciayn-git-"));
  try {
    await repo(base);
    await commit(base, "a.txt", "a", "Only here");
    assert.equal((await readWork(base))?.unpushed, null);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("paths that are not readable repositories give null", async () => {
  const base = await mkdtemp(path.join(tmpdir(), "ciayn-git-"));
  try {
    assert.equal(await readWork(base), null);
    assert.equal(await readProject(base), null);
    assert.equal(await readWork("relative/path"), null);
    assert.equal(await readProject("relative/path"), null);
    // An empty repository has no commit to show.
    await repo(base);
    assert.equal(await readWork(base), null);
    const all = await readAll([base, base, "relative"], readWork);
    assert.deepEqual(Object.keys(all).sort(), [base, "relative"].sort());
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("a project gives its default branch, recent commits and README opening", async () => {
  const { base, work } = await fixture();
  try {
    await commit(work, "a.txt", "a", "Second");
    run(work, "push", "-q");
    // A feature branch checked out does not change the default branch.
    run(work, "switch", "-q", "-c", "feature");
    await commit(work, "b.txt", "b", "Feature");
    const facts = await readProject(work);
    assert.equal(facts?.branch?.name, "main");
    assert.equal(facts?.branch?.head.subject, "Second");
    assert.equal(facts?.branch?.recent.length, 2);
    assert.equal(facts?.readme?.text, "An example app for tests. Second line.");
    assert.ok(facts?.readme?.at);
    // Local commits on main that are newer than origin/main are used.
    run(work, "switch", "-q", "main");
    await commit(work, "c.txt", "c", "Local main");
    assert.equal((await readProject(work))?.branch?.head.subject, "Local main");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("a project without a remote uses its main branch", async () => {
  const base = await mkdtemp(path.join(tmpdir(), "ciayn-git-"));
  try {
    await repo(base);
    await commit(base, "a.txt", "a", "Start");
    const facts = await readProject(base);
    assert.equal(facts?.branch?.name, "main");
    assert.equal(facts?.readme, null);
    assert.ok(recentLimit >= 1);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

test("README opening skips headings, badges, lists and code", () => {
  assert.equal(
    readmeIntro(
      "<!-- note -->\n# Title\n\n[![ci](x)](y)\n\n```sh\nnpm i\n```\n\n- a list\n- item\n\nThe `tool` does _one_ thing.\n",
    ),
    "The tool does one thing.",
  );
  assert.equal(readmeIntro("# Only a title\n"), null);
  const long = readmeIntro("word ".repeat(100), 40)!;
  assert.ok(long.length <= 40);
  assert.ok(long.endsWith("…"));
});
