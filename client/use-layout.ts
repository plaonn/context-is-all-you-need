import { useSettings } from "@getpaseo/plugin/client";
import { useEffect, useRef, useState } from "react";
import { createLayoutStore, layoutSettings, type Pin } from "./layout";

// Outlives the screen, so a move made just before leaving it is not forgotten.
const store = createLayoutStore();
// A storage read that never answers must not leave the map empty.
const readTimeoutMs = 1500;

export function useLayout() {
  const state = useSettings(layoutSettings);
  const latest = useRef(state);
  latest.current = state;
  const [, setRevision] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const handle = setTimeout(() => setTimedOut(true), readTimeoutMs);
    return () => clearTimeout(handle);
  }, []);
  const flush = () => {
    void store.flush(latest.current)?.then(() => setRevision((n) => n + 1));
  };
  useEffect(flush);
  return {
    ready: state.status !== "loading" || timedOut,
    unavailable:
      state.status === "invalid" ||
      state.status === "error" ||
      (state.status === "loading" && timedOut) ||
      store.stuck(),
    pins: (project: string) => store.pins(project, latest.current),
    move(project: string, node: string, position: Pin) {
      store.move(project, node, position);
      setRevision((n) => n + 1);
    },
  };
}
