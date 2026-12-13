import { defineSettings } from "@getpaseo/plugin";
import type { SettingsState } from "@getpaseo/plugin/client";
import { z } from "zod";

// World coordinates stay within a few thousand; the bound only rejects garbage.
const coordinate = z.number().min(-1e6).max(1e6);
const position = z.object({ x: coordinate, y: coordinate });
const schema = z.object({ pins: z.record(z.string(), position).default({}) });

/** Manually placed graph nodes, stored on this device only. */
export const layoutSettings = defineSettings({
  id: "map-layout",
  scope: "device",
  version: 1,
  schema,
});

export type Pin = z.infer<typeof position>;
export type Pins = Record<string, Pin>;
export type LayoutState = SettingsState<typeof schema>;

/** Keeps the document far below the per-item limits of device storage. */
export const maxPins = 2000;
const maxFailures = 3;

const pinKey = (project: string, node: string) =>
  JSON.stringify([project, node]);

/** Lays moves over stored pins; the least recently moved pins drop first. */
function merge(stored: Pins, moves: Map<string, Pin>): Pins {
  const entries = new Map(Object.entries(stored));
  for (const [key, value] of moves) {
    entries.delete(key);
    entries.set(key, value);
  }
  return Object.fromEntries(Array.from(entries).slice(-maxPins));
}

/**
 * Moves wait here until device storage confirms them. Only one write runs at a
 * time, and each write applies the waiting moves to the latest stored revision.
 */
export function createLayoutStore() {
  const pending = new Map<string, Pin>();
  let writing = false;
  let written: string | null = null;
  let failures = 0;
  return {
    /** Writes have failed repeatedly; the next move tries again. */
    stuck: () => failures >= maxFailures,
    move(project: string, node: string, { x, y }: Pin) {
      const value = position.safeParse({ x, y });
      if (!value.success) return;
      pending.delete(pinKey(project, node));
      pending.set(pinKey(project, node), value.data);
      failures = 0;
    },
    /** Pins of one project by node id, including moves not yet stored. */
    pins(project: string, state: LayoutState): Pins {
      const stored = state.status === "ready" ? state.values.pins : {};
      const result: Pins = {};
      for (const [key, value] of Object.entries(merge(stored, pending))) {
        const [owner, node] = JSON.parse(key) as [string, string];
        if (owner === project) result[node] = value;
      }
      return result;
    },
    /**
     * Call after every render and every move. Returns the running write, or
     * null when there is nothing to do or storage is not safe to write.
     */
    flush(state: LayoutState): Promise<void> | null {
      if (
        state.status !== "ready" ||
        state.saving ||
        writing ||
        !pending.size ||
        failures >= maxFailures ||
        // The result of the previous write has not reached this state yet.
        state.revision === written
      )
        return null;
      const stored = state.values.pins;
      for (const [key, value] of pending)
        if (stored[key]?.x === value.x && stored[key]?.y === value.y)
          pending.delete(key);
      if (!pending.size) return null;
      const batch = new Map(pending);
      const { revision, save, reload } = state;
      writing = true;
      return (async () => {
        try {
          if (await save({ pins: merge(stored, batch) }, revision)) {
            written = revision;
            failures = 0;
            for (const [key, value] of batch)
              if (pending.get(key) === value) pending.delete(key);
          } else {
            // Usually another window wrote first: read again, then retry.
            failures++;
            await reload();
          }
        } catch {
          failures++;
        } finally {
          writing = false;
        }
      })();
    },
  };
}
