import { defineSettings } from "@getpaseo/plugin";
import type { SettingsState } from "@getpaseo/plugin/client";
import { z } from "zod";

const time = z.string().refine((s) => Number.isFinite(Date.parse(s)));
const schema = z.object({ looks: z.record(z.string(), time).default({}) });

/**
 * When the user last left each project's single-project view, stored on this
 * device only. It never enters the map repository or a host.
 */
export const lastLookSettings = defineSettings({
  id: "last-look",
  scope: "device",
  version: 1,
  schema,
});

export type Looks = Record<string, string>;
export type LookState = SettingsState<typeof schema>;

/** Keeps the document small; the least recently left projects drop first. */
export const maxLooks = 500;
const maxFailures = 3;

function merge(stored: Looks, leaves: Map<string, string>): Looks {
  const entries = new Map(Object.entries(stored));
  for (const [key, value] of leaves) {
    entries.delete(key);
    entries.set(key, value);
  }
  return Object.fromEntries(Array.from(entries).slice(-maxLooks));
}

/**
 * Leaves wait here until device storage confirms them. Only one write runs at
 * a time, and each write applies the waiting leaves to the latest stored
 * revision, so another window's looks survive.
 */
export function createLookStore() {
  const pending = new Map<string, string>();
  let writing = false;
  let written: string | null = null;
  let failures = 0;
  return {
    /** Writes have failed repeatedly; the next leave tries again. */
    stuck: () => failures >= maxFailures,
    leave(project: string, at = new Date().toISOString()) {
      if (!time.safeParse(at).success) return;
      pending.delete(project);
      pending.set(project, at);
      failures = 0;
    },
    /**
     * When the user last left `project`: null on a first visit, undefined when
     * the document cannot be read, so that nothing is guessed.
     */
    since(project: string, state: LookState): string | null | undefined {
      if (pending.has(project)) return pending.get(project);
      if (state.status !== "ready") return undefined;
      return state.values.looks[project] ?? null;
    },
    /**
     * Call after every render. Returns the running write, or null when there
     * is nothing to do or storage is not safe to write.
     */
    flush(state: LookState): Promise<void> | null {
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
      const stored = state.values.looks;
      for (const [key, value] of pending)
        if (stored[key] === value) pending.delete(key);
      if (!pending.size) return null;
      const batch = new Map(pending);
      const { revision, save, reload } = state;
      writing = true;
      return (async () => {
        try {
          if (await save({ looks: merge(stored, batch) }, revision)) {
            written = revision;
            failures = 0;
            for (const [key, value] of batch)
              if (pending.get(key) === value) pending.delete(key);
          } else {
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
