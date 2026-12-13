// Illustrative data only. None of this comes from a real map or project, and
// the projects have no real or implied dependencies on each other.
type Thread = {
  node: string;
  title: string;
  line: string;
  state: "needs-decision" | "needs-review" | "in-progress";
  source?: "tail";
  status: "idle" | "running";
};
type Project = {
  key: string;
  title: string;
  nodes: [
    id: string,
    parent: string | null,
    title: string,
    status: "idea" | "active" | "done",
  ][];
  threads: Thread[];
};

const examples: Project[] = [
  {
    key: "ciayn",
    title: "CIAYN",
    nodes: [
      ["c1", null, "First screen", "active"],
      ["c2", "c1", "Portfolio overview", "active"],
      ["c3", null, "Saved node layout", "active"],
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
    nodes: [
      ["s1", null, "Dispatch", "active"],
      ["s2", "s1", "Retry rules", "idea"],
      ["s3", "s2", "Back-off timing", "active"],
      ["s4", null, "Review queue", "active"],
      ["s5", null, "Status digest", "active"],
      ["s6", null, "Workspace cleanup", "active"],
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
  {
    key: "notes",
    title: "Notes app",
    nodes: [],
    threads: [
      {
        node: "none",
        title: "Old run",
        line: "Automatic summary, not a request",
        state: "needs-review",
        source: "tail",
        status: "idle",
      },
    ],
  },
  { key: "tools", title: "Tools", nodes: [], threads: [] },
];

// `?sparse`: the shape of a barely filled map, one project with two flat ideas
// among many projects that have none.
const sparse: Project[] = [
  {
    key: "app",
    title: "Example app",
    nodes: [
      ["a1", null, "First idea", "active"],
      ["a2", null, "Second idea", "active"],
    ],
    threads: [],
  },
  ...Array.from({ length: 25 }, (_, i) => ({
    key: `p${i}`,
    title: `Project ${String(i + 1).padStart(2, "0")}`,
    nodes: [],
    threads: [],
  })),
];
const query: string = (globalThis as any).location?.search ?? "";
export const projects = query === "?sparse" ? sparse : examples;

export const identityKey = (project: string) =>
  `remote:example.com/fixture/${project}`;
