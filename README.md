# Context is all you need

A Paseo plugin for a git-backed idea map and the agent threads working on it.
The map repository stays separate from this plugin. See [the specification](docs/SPEC.md)
for the format, tool interface, and cross-host behavior.

Install the plugin from this checkout on a compatible Paseo host. In **Settings →
Plugins → Idea map**, set the absolute path of a format 1 map repository on that
host. Open **Idea map** from the sidebar, add a project from a local checkout,
and add nodes. A project can also be created directly using the documented file
format. Node edits are committed locally; the plugin does not pull or push.

The map screen shows agents from connected hosts. Attached agents use their
metadata to appear under nodes; other remote agents remain in host-level
Unsorted buckets. Start an agent from a node by selecting a local workspace and
provider, and optionally supplying its first prompt. Agents can report a summary
or propose an attachment using the provided tools. The user accepts proposals.

Requires Paseo 0.18.2 or later, Git, and a separate map repository. The server
reads the configured checkout and project remotes and writes local map commits.
Agent attachment, proposal, and summary metadata are stored by Paseo. No model
calls or network synchronization are made by this plugin.

For development, run `npm install`, `npm run typecheck`, and `npm test`.
