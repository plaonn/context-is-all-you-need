# Context is all you need

A Paseo plugin for a git-backed idea map and the agent threads working on it.
The map repository stays separate from this plugin. See [the specification](docs/SPEC.md)
for the format, tool interface, and cross-host behavior.

Install the plugin from this checkout on a compatible Paseo host. In **Settings →
Plugins → Idea map**, set the absolute path of a format 1 map repository on that
host. Open **Context Map** from the sidebar. Paseo projects, workspaces and agents
appear without setup. Add idea nodes to a project, then create a workspace from
an idea or link an existing workspace to it. Node edits are committed locally;
the plugin does not pull or push.

The multi-project view shows the live part of every project as a tree. The
single-project view shows one project as a graph you can drag, pan and zoom.
Agents can report a summary or propose ideas and links using the provided
tools. The user accepts proposals.

When you come back to a project, the map marks what changed since you last
left it on this device and work that exists only in a local checkout. Select
the project node for why it exists, how far it got and what is blocked, read
from the map and the project's git repository.

Requires Paseo 0.18.2 or later, Git, and a separate map repository. The server
reads the configured checkout and project remotes and writes local map commits.
Workspace links, proposals and summaries are stored as Paseo metadata. No model
calls or network synchronization are made by this plugin.

For development, run `npm install`, `npm run typecheck`, and `npm test`.
