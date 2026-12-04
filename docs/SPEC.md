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
- **R6 Low upkeep.** Agents started from a node are linked to it automatically.
  Unlinked agents appear in an "Unsorted" bucket. Agents may propose where a
  thread belongs; the user decides.
- **R7 Public-safe.** This repository holds no user data (see `AGENTS.md`).

## 4. Concepts

| Term | Meaning |
| --- | --- |
| Map repository | A git repository that holds one user's map. Configured per host. |
| Project | A group of nodes that belongs to one code project. |
| Node | An idea, outcome or task. Nodes form a tree inside a project. |
| Link | A labeled URL on a node (issue tracker, task app, document, PR). |
| Attachment | The relation "this agent works on this node". Stored on the agent. |
| Summary | One line that says what a thread needs from the user. Stored on the agent. |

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

## 6. Agent attachment and summary

Stored as Paseo agent metadata, not in the map repository. Agent ids are
host-local and short-lived; the map stays stable and portable.

```json
{
  "ciayn.node": { "project": "github.com-acme-app", "node": "01JF3Z8Q..." },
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

Two views. The multi-project view is the default, because AI-assisted work
usually runs several projects at once.

### Multi-project view (decide what to do next)

- Shows only the active part of every project: nodes with an attached,
  non-archived agent, plus their neighborhood. Agents whose last activity is
  older than a threshold (default 3 days) are dimmed.
- Neighborhood: the full ancestor path to the root (why the work exists) and
  the direct children. Siblings outside the path collapse into a count ("+4").
- Laid out as a tree, not free-form: project, then the path, then the node and
  its agents.
- Projects are ordered by need: waiting for the user, then error, then running,
  then the rest.
- Each project row ends with the count of nodes that have no active agent
  ("ideas 12"). Selecting it opens the single-project view.
- Unattached agents are listed under the project's "Unsorted" bucket.

### Single-project view (grow and see the structure)

- A force-directed graph of one project's nodes, which the user can drag and
  pan, similar to a note-linking graph.
- Positions are not stored in the map repository. Within one app session the
  layout restarts from the previous positions so it does not jump on refresh.
- Each node shows its status and rolled-up counts (waiting for user, running,
  error). Selecting a node shows its agents with summary lines, and lets the
  user edit the node, add a child or start an agent.
- Done and dropped branches are dimmed or folded.
- On compact layouts (phones) the view falls back to a collapsible list.

### Shared rules

- Selecting a node in the multi-project view opens the single-project view
  centered on it. Selecting an agent opens the agent.
- Agent rows show the summary, Paseo status, attention reason and last activity.
- **Project of an agent:** an attached agent uses `ciayn.node.project`. An
  unattached agent on the selected host: workspace → project root path → git
  remote → `project.json` match. Agents that match no project go to a host-level
  "Unsorted".
- **Multiple hosts:** the map is read from the selected host's checkout of the
  map repository (git sync keeps checkouts alike). Agents come from every
  connected host. Attached agents on other hosts join their node. Unattached
  agents on other hosts go to "Unsorted (<host>)", because plugin RPCs reach
  only the selected host in Paseo 0.18.2.

## 8. LLM interface

Agent tools, injected through `agent.open.before`. Every write goes through the
plugin server, which edits the files and commits locally.

| Tool | Effect |
| --- | --- |
| `ciayn_list` | List projects and the node tree of one project |
| `ciayn_get` | Read one node with its links and notes |
| `ciayn_add` | Create a node under a parent |
| `ciayn_update` | Change title, status, links or notes of a node |
| `ciayn_attach` | Attach the calling agent to a node, only when the user asked for it |
| `ciayn_propose` | Suggest a node for the calling agent; shown in the UI for the user to accept |
| `ciayn_report` | Set the calling agent's summary (`state`, `line`) |

Outside Paseo, tools read and write the files directly using section 5.

## 9. Git behavior

- Each change is a local commit with a short generated message.
- The plugin does not pull or push. The user may sync the map repository manually.
- When a node has uncommitted changes or a conflict, the plugin refuses to
  overwrite it. Resolve the conflict with git before editing that node.

## 10. Configuration

A host-scoped settings document holds the path of the local map repository
checkout. Sync is manual in the MVP.

## 11. MVP scope

In:

- Multi-project view and single-project graph view (section 7).
- Create and edit nodes in the UI.
- Start an agent from a node with automatic attachment.
- `ciayn_report` with the tail fallback; the read and write tools in section 8.
- Local commits.

Out (later):

- Automatic pull and push.
- A dedicated conflict-resolution interface.
- Stored node positions or manual layout.
- Integrations that read external tools beyond plain links.
- More than one map repository per host.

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
