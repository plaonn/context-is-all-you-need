import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createLookStore,
  lastLookSettings,
  maxLooks,
  type LookState,
  type Looks,
} from "../client/last-look";

/** Stands in for the host's device store: revision-checked writes. */
function device(initial: Looks = {}) {
  let looks: Looks = initial;
  let revision = 0;
  let writes = 0;
  let broken = false;
  const state = (): LookState => ({
    status: "ready",
    revision: String(revision),
    values: { looks: structuredClone(looks) },
    saving: false,
    saveError: null,
    reload: async () => {},
    reset: async () => false,
    async save(values, expected) {
      if (broken || expected !== String(revision)) return false;
      looks = lastLookSettings.schema.parse(values).looks;
      revision++;
      writes++;
      return true;
    },
  });
  return {
    state,
    looks: () => looks,
    writes: () => writes,
    break: () => (broken = true),
    otherWindow: (key: string, at: string) => {
      looks = { ...looks, [key]: at };
      revision++;
    },
  };
}
const t1 = "2026-12-01T00:00:00.000Z",
  t2 = "2026-12-02T00:00:00.000Z";

test("a first visit has no last look, and a leave becomes the next one", async () => {
  const store = createLookStore(),
    d = device();
  assert.equal(store.since("p", d.state()), null);
  store.leave("p", t1);
  // Known before storage confirms it.
  assert.equal(store.since("p", d.state()), t1);
  await store.flush(d.state());
  assert.deepEqual(d.looks(), { p: t1 });
  assert.equal(store.flush(d.state()), null);
  assert.equal(createLookStore().since("p", d.state()), t1);
});

test("a document that cannot be read gives no last look instead of a guess", () => {
  const store = createLookStore();
  const invalid = {
    ...device().state(),
    status: "invalid",
    error: "newer version",
  } as unknown as LookState;
  assert.equal(store.since("p", invalid), undefined);
  store.leave("p", t1);
  assert.equal(store.flush(invalid), null);
});

test("writes keep another window's looks", async () => {
  const store = createLookStore(),
    d = device();
  const stale = d.state();
  d.otherWindow("q", t1);
  store.leave("p", t2);
  await store.flush(stale);
  assert.equal(d.writes(), 0);
  await store.flush(d.state());
  assert.deepEqual(d.looks(), { q: t1, p: t2 });
});

test("failing writes stop until the next leave", async () => {
  const store = createLookStore(),
    d = device();
  d.break();
  store.leave("p", t1);
  for (let i = 0; i < 3; i++) await store.flush(d.state());
  assert.equal(store.stuck(), true);
  assert.equal(store.flush(d.state()), null);
  store.leave("p", t2);
  assert.equal(store.stuck(), false);
});

test("the least recently left projects drop first", async () => {
  const initial: Looks = {};
  for (let i = 0; i < maxLooks; i++) initial[`p${i}`] = t1;
  const store = createLookStore(),
    d = device(initial);
  store.leave("new", t2);
  await store.flush(d.state());
  assert.equal(Object.keys(d.looks()).length, maxLooks);
  assert.equal(d.looks().p0, undefined);
  assert.equal(d.looks().new, t2);
});

test("invalid times are ignored", () => {
  const store = createLookStore(),
    d = device();
  store.leave("p", "not a time");
  assert.equal(store.since("p", d.state()), null);
  assert.equal(
    lastLookSettings.schema.safeParse({ looks: { p: "x" } }).success,
    false,
  );
});
