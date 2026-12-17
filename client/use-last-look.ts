import { useSettings } from "@getpaseo/plugin/client";
import { useEffect, useRef, useState } from "react";
import { createLookStore, lastLookSettings } from "./last-look";

// Outlives the screen, so leaving a project just before closing it counts.
const store = createLookStore();

export function useLastLook() {
  const state = useSettings(lastLookSettings);
  const latest = useRef(state);
  latest.current = state;
  const [, setRevision] = useState(0);
  const flush = () => {
    void store.flush(latest.current)?.then(() => setRevision((n) => n + 1));
  };
  useEffect(flush);
  return {
    since: (project: string) => store.since(project, latest.current),
    leave(project: string) {
      store.leave(project);
      setRevision((n) => n + 1);
    },
  };
}
