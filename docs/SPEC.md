# Specification (draft)

Status: MVP implementation. The scope and limits below describe the plugin.

## 1. Problem

A developer who runs several AI coding agents in parallel becomes the only
place where the threads connect. Each thread holds its own state, so deciding
what to do next means opening threads one by one and reloading their context.
The cost grows with the number of threads.

Existing tools cover parts of this. Parallel-agent managers list sessions and
their state, and branching-chat canvases draw conversations as a tree. Neither
links an idea hierarchy to the live agent threads that implement it. A 2026
study of parallel AI coding (ParallelPilot, arXiv 2609.33113) found that a live
dashboard and a dependency-aware plan view reduced tracking effort and context
switching.

## 2. Goal

Let the user decide priorities from one map, without entering any thread.

## 3. Requirements

- **R1 Macro view.** Every node shows, without opening a thread: why it exists
  (its place in the tree), its state, and what it needs from the user. Child
  state rolls up to parents ("2 threads wait for you").
- **R2 The map is the source of truth.** A node can carry any number of links
  (URLs) to external tools. No feature requires a specific task, issue or note
  product.
- **R3 Plain files in git.** The map is a directory of text files in a git
  repository the user owns. Syncing between machines is optional and uses git.
- **R4 Grouped by project, not by machine.** Projects can be seen together
  (multi-project view) or one at a time (single-project view). Agents attached to a node are
  shown under that node whichever host they run on. Unattached agents on other
  hosts are shown per host until Paseo can call a plugin on a chosen host
  (see section 13).
- **R5 Operable by LLMs.** Agents in Paseo get tools to read and change the
  map. The file format is documented so any other tool can read and write it.
- **R6 Low upkeep.** Projects, workspaces and agents appear without any setup,
  because the plugin reads them from Paseo. The user only adds idea nodes and
  links a workspace to a node; a workspace created from a node is linked to it
  automatically. Agents may propose ideas and links; the user decides.
- **R7 Public-safe.** This repository holds no user data (see `AGENTS.md`).
- **R8 Return at a glance (in part).** When the user opens a project after time
  away, the map shows without text to read: how far each idea got, whose turn
  it is, what is blocked, what exists on one machine only, and what changed
  since the user last looked. Only the last decision needs words, in the
  project node's detail panel (section 7, Returning to a project).
- **R9 Works from what exists (in part).** The project's git repository alone is
  enough for a useful map. Every other source is an optional, read-only
  adapter. The plugin depends on no instruction set, agent convention or
  particular tracker. Tools that want a more accurate map write the plugin's
  own record format (section 5, Handoff record); nothing else has to know about
  them.
- **R10 Recorded or inferred (in part).** A state that comes from a record is drawn
  solid; a state the plugin worked out is drawn outlined. When it cannot tell,
  it draws nothing. The detail panel names the source and date.

## 4. Concepts

Paseo already holds a tree: project → workspace → agent → child agent. The
plugin shows that tree as it is and lets the user put idea nodes above the
workspaces.

| Term | Meaning |
| --- | --- |
| Project | A Paseo project. Recognized automatically; no registration. Across hosts, projects with the same normalized git remote are the same project. |
| Workspace | A Paseo workspace, usually one unit of work. The unit that links to an idea. |
| Agent | A Paseo agent in a workspace. Child agents stay under their parent. |
| Idea node | An idea, outcome or task the user (or an agent) writes down. Idea nodes form a tree inside a project and can sit above workspaces. Stored in the map repository. |
| Map repository | A git repository that holds one user's idea nodes. Configured per host. |
| Link | A labeled URL on an idea node (issue tracker, task app, document, PR). |
| Workspace link | The relation "this workspace works on this idea node". Stored on the workspace. |
| Summary | One line that says what an agent needs from the user. Stored on the agent. |

## 5. Map repository format (v1)

```text
<map-repo>/
  ciayn.json                       # {"format": 1}
  projects/
    <project-key>/
      project.json
      nodes/
        <node-id>.md
```

### project.json

```json
{
  "key": "github.com-acme-app",
  "title": "acme/app",
  "match": {
    "remotes": ["github.com/acme/app"],
    "paths": []
  }
}
```

- The plugin writes `project.json` when the first idea node of a project is
  created. A project without idea nodes needs no file.
- `key` is a directory-safe slug. The default is derived from the normalized
  git remote (`host/owner/repo`).
- `match.remotes` holds normalized remotes; `match.paths` holds absolute paths
  for projects without a remote. Paths are machine-specific, so prefer remotes.

### Node file

Markdown with YAML front matter. One file per node keeps git merges simple:
two machines conflict only when they edit the same node.

```markdown
---
id: 01JF3Z8Q4M7V2K9N5T6W8X1Y2C
title: Retry failed uploads
parent: 01JF3Z7A1B2C3D4E5F6G7H8J9K
status: active
links:
  - label: issue
    url: https://tracker.example.com/issues/42
created: 2026-12-04T10:00:00Z
updated: 2026-12-04T11:30:00Z
---

Free-form notes for humans and agents.
```

- `id`: ULID, so ids sort by time and do not collide across machines.
- `parent`: a node id in the same project, or `null` for a root node.
- `status`: `idea` | `active` | `blocked` | `done` | `dropped`.
- Unknown front-matter keys are preserved on write.

### Handoff record (optional, next)

A node's front matter may carry a `handoff` block: the latest outcome and whose
turn it is.

```yaml
handoff:
  outcome: First screen works with fixture data      # in the user's words
  turn: user                                         # user | agent | none
  ask: Decide whether to build a standalone service  # only when turn is user
  at: 2026-12-14T09:00:00Z
  by: agent                                          # user | agent | a tool name
```

- Any person or tool can write it, inside Paseo or not. Readers that do not
  know the block keep it, because unknown keys are preserved on write.
- It is a dated claim, not the truth: commits or thread activity after `at`
  still show as changed (section 7).
- Unlike the agent summary in section 6, it outlives the agent that wrote it.

## 6. Workspace link and agent summary

Stored as Paseo metadata, not in the map repository. Workspace and agent ids
are host-local and short-lived; the map stays stable and portable.

Workspace metadata:

```json
{ "ciayn.node": { "project": "github.com-acme-app", "node": "01JF3Z8Q..." } }
```

- Every agent in the workspace, and every child agent, belongs to that node.
- An agent may carry its own `ciayn.node` to override its workspace's link, for
  the rare workspace that serves two ideas.

Agent metadata:

```json
{
  "ciayn.summary": {
    "state": "needs-decision",
    "line": "Choose between retry with backoff or a dead-letter queue",
    "at": "2026-12-04T11:31:00Z",
    "source": "self"
  }
}
```

- `state`: `needs-decision` | `needs-review` | `in-progress` | `done` | `idle`.
- `source: "self"`: the agent reported it with the `ciayn_report` tool.
- `source: "tail"`: fallback. After a turn without a self report, the plugin
  takes the end of the last assistant message (`agent.turn.after` plus a
  timeline read) and sets `state` from Paseo's attention data.
- No extra model calls in v1.

## 7. Views

The map overview is the default, because AI-assisted work usually runs several
projects at once. The multi-project list and the single-project graph remain.

### Map overview

- One root per project, showing its title. The map format has no project goal,
  so none is shown.
- Under a root: the ideas the map marks `active`, with their ancestors as dashed
  context. At most three per project (two on compact layouts); the rest are
  counted. The map has no review state, so no idea is shown as in review.
- The root badge counts threads that explicitly ask for the owner: a permission
  prompt, or a self report of `needs-decision` or `needs-review` from a thread
  that is not running. A turn that merely ended and the tail summary do not
  count. Failed threads are counted separately.
- Projects with no idea and no such thread fold into a count.
- Projects are ordered by title. The overview geometry is computed from the
  hierarchy and stores nothing.
- A root or idea opens the single-project view. Its header holds only a way back
  to the overview, that project's title and its own badge. Both it and the toolbar's all-projects button
  return to the overview, including for a project opened from the project list.
- On Android, the system Back press does the same while the focused project is
  on the open route; on the overview it is left to the app. It relies on
  `useActionScope` (Paseo after 0.19.2) to know that the screen is in front, and
  does nothing without it.
- **Project list** opens the multi-project view; **Map overview** returns.

### Multi-project view (decide what to do next)

- Shows every Paseo project, but only its live part: workspaces with a
  non-archived agent, and the idea path above each of them (the full ancestor
  path to the root). Agents whose last activity is older than a threshold
  (default 3 days) are dimmed.
- Laid out as a tree, not free-form: project → idea path → workspace → agents.
- A workspace that is linked to no idea hangs directly from its project with a
  dashed line.
- Idea siblings outside the live paths collapse into a count ("+4").
- Projects are ordered by need: waiting for the user, then error, then running,
  then the rest.
- Each project row ends with the count of idea nodes that have no live
  workspace ("ideas 12"). Selecting it opens the single-project view.

### Single-project view (grow ideas and start work)

- A force-directed graph of one project: idea nodes, linked workspaces and their
  agents. The user can drag nodes and pan and zoom.
- The project is the main node: pinned at the center, drawn larger than any
  other node, and showing the project's badge and counts. Ideas sit on the first
  ring around it, workspaces further out and agents at the edge, so edges run
  outward and rarely cross.
- A dragged node stays where it is dropped for the rest of the app session.
- Workspaces linked to no idea are drawn with dashed edges to the project and
  pushed to the outside of the graph, so the idea structure stays in front.
- Positions are not stored in the map repository. Within one app session the
  layout restarts from the previous positions so it does not jump on refresh.
- Selecting an idea node shows its workspaces, agents and summary lines, and
  offers: edit, add child idea, branch (either copy it as a sibling idea, or add
  an alternative under it), move, delete, and **New workspace**. New workspace creates a Paseo workspace
  in this project with `ciayn.node` set, so it is linked from the start.
- **Edit** changes title, status, notes and links. Links are edited as rows of
  an optional label and a URL, with a button to add a row and one to remove
  each. Empty rows are dropped, a blank label becomes the URL's host, and an
  invalid URL is marked on its row and blocks saving.
- **Move** lists where the idea can go: the project's top level and every idea
  of the same project except the idea itself and its descendants, so a cycle
  cannot be chosen. The current parent is checked. The server also refuses a
  parent that would make a cycle. Moving keeps the idea's id, children and
  workspace links.
- **Delete** asks for a second tap and names how many child ideas move up. The
  children move to the deleted idea's parent (or the top level), so nothing
  below it is lost. Workspace links to the deleted idea are left as they are; such a
  workspace shows as an unlinked workspace and can be linked again. The
  deleted file stays in the map repository's git history.
- Selecting an unlinked workspace offers **Link to idea**.
- Done and dropped ideas are dimmed or folded.
- On compact layouts (phones) the view falls back to a collapsible list.

### Visual language

The single-project view reads like a mind map, not a set of cards.

- **Central topic:** the project, a large rounded shape at the center.
- **Branches:** each top-level idea starts a branch with its own color, taken
  from the theme. Everything under that idea uses the branch color. Edges are
  curved and get thinner away from the center.
- **Idea nodes** are short labels on their branch, without a box. Status shows
  only as a small tag when it is not `active`.
- **Work nodes** (a workspace, or a workspace and its single agent shown as one)
  are small pills: a status dot and the title. A workspace with several agents
  shows one dot per agent.
- **No summary text inside the graph.** Selecting a node opens a detail panel
  (beside the graph on wide layouts, a bottom sheet on compact ones) with the
  summary, agents, links and actions. The most urgent nodes get a halo so they
  stand out without text.
- **Screen layout:** the graph fills the screen. Controls are a small floating
  icon toolbar (all projects, add idea, zoom in, zoom out, fit). No list under
  the graph.
- **No repetition:** a workspace with one agent is one node and one row,
  titled with the workspace title (the agent title appears only in the detail
  panel when it differs).
- **Words:** UI text follows the app language (Korean and English in the MVP).
  Rows and headers use badges and counts, not sentences joined with dots.

### Returning to a project

Coming back to a project after days away is where the user most needs the map
(R8). The same data serves the single-project view and the overview's project
roots.

Implemented from git and the map repository: the local mark, changed dots from
node `updated` and work commits, the changed count on the project node and on
the overview's project roots, the last look, and the detail panel's why, how far
and blocked by lines. Whose turn, last decision, handoff records, agent activity
as a change, and the task app and execution tracker sources are next.

| Question | On the map | Comes from |
| --- | --- | --- |
| Why does it exist | The idea's place in the tree | Map repository |
| How far did it get | Idea status tag; done ideas dimmed | Node `status`, `handoff.outcome` |
| Whose turn | Status badge and halo; `handoff.turn: user` shows **Decision needed** even with no live agent | `handoff`, agent summary, attention |
| What is blocked | `blocked` tag | Node `status` |
| Only on one machine | **local** mark (outlined) on a work node whose checkout has commits that no remote branch contains | Project git repository |
| What changed while away | **changed** dot on nodes that changed since the last look; the project node shows the count ("3 changed") | Node `updated`, the work checkout's head commit date; next: `handoff.at`, agent activity |
| Last decision | Text in the project node's detail panel | `handoff.outcome`, idea notes |

- Recorded states are drawn solid and inferred ones outlined (R10), for badges,
  the local mark and status tags alike.
- The last look is kept per device and project (section 10). It moves forward
  when the user leaves the single-project view. A first visit shows no changed
  dots.
- **Project node detail panel:** selecting the project node opens five lines in
  a fixed order: why, how far, last decision, whose turn, blocked by. Each ends
  with its source and date, says "inferred" when inferred, and selects its idea
  when it has one. A line with nothing behind it is dropped. The same lines can
  be produced outside the map, for a chat or a notification. Blocked by lists
  the blocked ideas, newest first, three by name and the rest as a count.
- Git is read only for the selected host's projects and their non-background
  workspaces. A project on another host shows no git lines, marks or commit
  changes; if the selected host cannot read a project's repository, the panel
  says so.

Only the project's git repository is required (R9). The other sources are
read-only adapters. If one fails, what it would draw is left out and the project
node names the source that could not be read. When two sources disagree, the
newest dated record wins.

| Source | Gives |
| --- | --- |
| Project git repository (required) | Default branch head, its date and recent commit dates; README opening; per work checkout, its branch, head and commits on no remote |
| Map repository | Ideas, their status and notes; handoff records |
| Paseo | Live threads, attention reasons, agent summaries |
| Task app, through a node link | The user's own notes and decisions on the linked item |
| Execution tracker, through a node link | Outcome lines and markers that the user must act |

When nothing is recorded, the plugin infers:

- **How far:** the default branch's latest commit, and how many first-parent
  commits it gained since the last look. The default branch is the remote's
  default (`origin/HEAD`), else `main` or `master`, else the checked-out branch;
  of the local and `origin` copies, the newer head is used. A work checkout with
  commits that no remote branch contains gets the local mark; one with no
  remote at all gets none, since nothing could be compared.
- **Whose turn:** the user's if a linked agent waits on a permission prompt or
  its last turn ended with a question (tail summary, section 6); an agent's if
  one is running; otherwise nothing is drawn.
- **Why:** the notes of the nearest active idea; without one, the first
  paragraph of the project README.

### What is shown

Both views use the same rules and the same rows for workspaces and agents. They
differ only in layout (tree or graph) and scope (the multi-project view keeps
the live part only).

- Archived workspaces and agents are hidden.
- **Background workspaces** (Paseo `background`) hold automation and are folded
  into one count per project ("background 23 (waiting 1)"). A background agent
  that waits for the user or failed is lifted out and shown, even when its
  parent is in a regular workspace. Other background children of regular agents
  are folded under their parent.
- Child agents fold under their parent with a count and their most urgent state.
- Agents idle for more than 3 days are dimmed.
- Projects with nothing live fold into "quiet projects N" at the bottom of the
  multi-project view.

### Status badge

Each row shows one badge, the most urgent that applies:

| Badge | Condition |
| --- | --- |
| Error | agent `status` is `error` |
| Approval needed | `attentionReason` is `permission` |
| Decision needed | summary `state` is `needs-decision` |
| Review needed | summary `state` is `needs-review`, or the turn ended (`finished`) without a self report. In a background workspace only a self report counts, because automation ends turns without waiting for the user. Agents there have no `ciayn_report`, so a self report can come only from metadata written another way. |
| Running | `status` is `running` |
| Done | summary `state` is `done` |
| Idle | none of the above |

### Rows

- **Agent:** badge, title (one line), summary (up to 2 lines), relative time of
  last activity (absolute on long press), and folded child count with the most
  urgent child state. Not shown: provider, model, thinking, mode, path, raw
  Paseo status text.
- **Summary text:** a self report is shown as is. The tail fallback takes the
  last paragraph of the last assistant message, removes code blocks and JSON,
  and cuts it to 140 characters. If nothing readable remains, the line stays
  empty (no "No summary" text).
- **Workspace:** badge (most urgent agent), Paseo title, relative time, counts
  per state when it has more than one agent, and the summary of its most urgent
  agent (newest on ties). Expanding shows its agent rows. Not shown: branch,
  isolation, path.
- **Idea node:** status tag, title, link count, rolled-up counts of the
  workspaces and agents below and of child ideas, and the summary of the most
  urgent agent below. Notes and links appear when the node is selected.
- **Project (multi-project view):** name (with the host name for a project seen
  only on another host), counts per state, ideas without a live workspace
  ("ideas 4"), and the background count.

### Shared rules

- Selecting an idea or workspace in the multi-project view opens the
  single-project view centered on it. Selecting an agent opens the agent.
- Agent rows show the summary, Paseo status, attention reason and last activity.
- **Project identity:** the plugin reads Paseo projects and the git remote of
  each project root. Projects with the same normalized remote merge across
  hosts; a project without a remote is its own project on its host.
- **Multiple hosts:** idea nodes are read from the selected host's checkout of
  the map repository (git sync keeps checkouts alike). Projects, workspaces and
  agents come from every connected host. Workspaces and agents linked to a node
  join it whichever host they run on. Projects on other hosts whose remote
  cannot be read are shown per host, because plugin RPCs reach only the
  selected host in Paseo 0.18.2.

## 8. LLM interface

Agent tools, injected through `agent.open.before`. Every write goes through the
plugin server, which edits the files and commits locally.

Background agents and agents in a background workspace are automation and get
no tools or instructions: nobody answers a tool prompt there. If the workspace
cannot be read, its background flag is missing, or no workspace is identified,
the tools are left out.

| Tool | Effect |
| --- | --- |
| `ciayn_list` | List projects and the node tree of one project |
| `ciayn_get` | Read one node with its links and notes |
| `ciayn_add` | Create a node under a parent |
| `ciayn_update` | Change title, status, links or notes of a node |
| `ciayn_attach` | Link the calling agent's workspace to a node, only when the user asked for it |
| `ciayn_propose` | Suggest a node (new or existing) for the calling agent's workspace; shown in the UI for the user to accept |
| `ciayn_report` | Set the calling agent's summary (`state`, `line`) |

The instruction added to each agent that gets the tools names the arguments of
`ciayn_report` and the allowed `state` values. Some providers call plugin tools
through a generic wrapper without seeing the tool schema, and guess the
arguments from this instruction.

Outside Paseo, tools read and write the files directly using section 5.

Next: `ciayn_report` also writes the handoff record (section 5) on the linked
node when the calling workspace has a `ciayn.node`, so the outcome outlives the
agent. `needs-decision` and `needs-review` become `turn: user` with the line as
`ask`, `in-progress` becomes `turn: agent`, and `done` becomes `turn: none`
with the line as `outcome`.

## 9. Git behavior

- Each change is a local commit with a short generated message ("Add map
  node", "Update map node", "Move map node", "Delete map node"). Deleting a
  node and moving its children up is one commit.
- Project repositories are only read, with `git --no-optional-locks` and no
  command that can run repository hooks (no `status` or `diff`). The plugin
  server answers `git.read` with facts for absolute paths the client names, and
  null for a path it cannot read.
- The plugin does not pull or push. The user may sync the map repository manually.
- When a node has uncommitted changes or a conflict, the plugin refuses to
  overwrite it. Resolve the conflict with git before editing that node.

## 10. Configuration

A host-scoped settings document holds the path of the local map repository
checkout. Sync is manual in the MVP.

A separate device-scoped settings document (`map-layout`) holds the positions of
graph nodes the user dragged. It never enters the map repository or a host.

- One entry per project identity and node id, holding world coordinates. Nodes
  that were never dragged, and the project node, are laid out automatically.
- A position is saved once, when a drag is released. Saved positions apply
  before the automatic layout settles.
- Each write applies only the new drags to the latest stored revision, so
  another window's drags survive. An open window shows them after it next saves
  or restarts.
- A project is identified by its normalized remote when the selected host knows
  it, so hosts share its positions on one device. Otherwise it is identified by
  host and path.
- At most 2000 positions are kept; the least recently dragged drop first.
- If the document cannot be read (corrupt, newer version or storage error) or
  cannot be written, the map keeps working, the document is not overwritten
  from an unread state, and nothing is saved elsewhere.

A third device-scoped document (`last-look`) holds, per project identity, when
the user last left that project's single-project view, for the overview or
another project. Like `map-layout` it never enters the map repository or a host,
and writes apply only the new leaves to the latest stored revision. At most 500
projects are kept; the least recently left drop first. If it cannot be read, the
map shows no changed dots instead of guessing.

## 11. MVP scope

In:

- Map overview, multi-project list and single-project graph view (section 7).
- Automatic recognition of Paseo projects, workspaces and agents.
- Create, edit, branch, move and delete idea nodes in the UI.
- New workspace from an idea node with an automatic link; link an existing
  workspace to an idea.
- `ciayn_report` with the tail fallback; the read and write tools in section 8.
- Local commits.

Out (later):

- Automatic pull and push.
- A dedicated conflict-resolution interface.
- Sharing node positions between devices, and undoing or resetting them.
- Integrations that read external tools beyond plain links.
- More than one map repository per host.

Next (returning to a project, R8 to R10):

- Whose turn and last decision in section 7, Returning to a project, from
  Paseo and handoff records; `ciayn_report` writing handoff records.
- Task app and execution tracker sources after that. They read the item behind
  a node link, so no feature requires a specific product.

## 12. Feasibility notes

From a read-only spike on Paseo 0.18.2:

- `useAgents` returns agents from every connected host, with `status`,
  `requiresAttention`, `attentionReason` (`finished` | `error` | `permission`),
  `lastActivityAt`, `labels` and `metadata`.
- An agent that ended its turn with a question and one that finished look the
  same (`finished`). The summary in section 6 exists to tell them apart.
- `status: "error"` can appear without `requiresAttention`; the view must use
  both fields.
- Paseo project snapshots expose `rootPath` but not the git remote; the plugin
  server reads the remote.
- Plugins can create a workspace from a project (`projects.ref().createWorkspace`)
  and write workspace metadata (`setMetadata`, needs a host with `entityMetadata`).
- Plugin RPCs (`useRpc`) reach only the host selected for the plugin screen.
  `getPaseoClient(serverId)` reaches other hosts for regular Paseo calls, but
  not plugin RPCs or files.
- The plugin SDK has metadata writes but no label writes, so all plugin data
  on agents uses metadata.

## 13. Open questions

- The plugin UI kit has no SVG. Graph edges, pan and zoom must be drawn with
  React Native primitives; a spike confirms this before the full view.

- Full R4 for unattached agents on other hosts needs a host-targeted plugin RPC
  in Paseo, or another way to learn a remote project's git remote.

- Whether tool injection behaves the same for every agent provider.
- How to show nodes whose agents run on a host that is offline.
- Whether attachment history (which agents worked on a node) should be kept in
  the map repository.
