// Illustrative data only. None of this comes from a real map or project, and
// the projects have no real or implied dependencies on each other.
import type { PortfolioFacts, TaskState } from "../client/portfolio-model";

type Thread = {
  node: string;
  title: string;
  line: string;
  state: "needs-decision" | "needs-review" | "in-progress";
  status: "idle" | "running";
};
type Project = {
  key: string;
  title: string;
  goal: string;
  nodes: [
    id: string,
    parent: string | null,
    title: string,
    status: "idea" | "active" | "done",
    task?: TaskState,
  ][];
  threads: Thread[];
};

export const projects: Project[] = [
  {
    key: "ciayn",
    title: "CIAYN",
    goal: "Decide what to do next from one map, without opening threads.",
    nodes: [
      ["c1", null, "First screen", "active"],
      ["c2", "c1", "Portfolio overview", "active", "in_progress"],
      ["c3", null, "Saved node layout", "active", "in_review"],
      ["c4", null, "Conflict handling", "idea"],
      ["c5", null, "Tool contract", "done"],
    ],
    threads: [
      {
        node: "c2",
        title: "Overview sketch",
        line: "Drawing the overview cards",
        state: "in-progress",
        status: "running",
      },
      {
        node: "c3",
        title: "Layout check",
        line: "Please review the saved layout change",
        state: "needs-review",
        status: "idle",
      },
    ],
  },
  {
    key: "sc",
    title: "SC",
    goal: "Run approved work unattended and report only what needs a person.",
    nodes: [
      ["s1", null, "Dispatch", "active"],
      ["s2", "s1", "Retry rules", "idea"],
      ["s3", "s2", "Back-off timing", "active", "in_progress"],
      ["s4", null, "Review queue", "active", "in_review"],
      ["s5", null, "Status digest", "active", "in_progress"],
      ["s6", null, "Workspace cleanup", "active", "in_progress"],
      ["s7", null, "Usage report", "idea"],
      ["s8", null, "Setup guide", "done"],
    ],
    threads: [
      {
        node: "s3",
        title: "Timing trial",
        line: "Choose a fixed or growing delay",
        state: "needs-decision",
        status: "idle",
      },
      {
        node: "s4",
        title: "Queue review",
        line: "Queue change is ready to read",
        state: "needs-review",
        status: "idle",
      },
    ],
  },
  {
    key: "mcp",
    title: "Paseo MCP",
    goal: "Let agents use Paseo through small, predictable tools.",
    nodes: [
      ["m1", null, "Tool catalog", "idea"],
      ["m2", "m1", "Host routing", "idea"],
      ["m3", null, "Error messages", "done"],
    ],
    threads: [
      {
        node: "m2",
        title: "Routing note",
        line: "Which host should answer by default?",
        state: "needs-decision",
        status: "idle",
      },
    ],
  },
];

export const identityKey = (project: string) =>
  `remote:example.com/fixture/${project}`;

export const facts: PortfolioFacts = {
  goals: Object.fromEntries(
    projects.map((p) => [identityKey(p.key), p.goal]),
  ),
  tasks: Object.fromEntries(
    projects.flatMap((p) =>
      p.nodes.flatMap(([id, , , , task]) => (task ? [[id, task]] : [])),
    ),
  ),
};
