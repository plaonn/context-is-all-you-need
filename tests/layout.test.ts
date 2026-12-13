import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createLayoutStore,
  layoutSettings,
  maxPins,
  type LayoutState,
  type Pins,
} from "../client/layout";

/** Stands in for the host's device store: revision-checked writes. */
function device() {
  let pins: Pins = {};
  let revision = 0;
  let writes = 0;
  let broken = false;
  const state = (): LayoutState => {
    const seen = revision;
    return {
      status: "ready",
      revision: String(seen),
      values: { pins: structuredClone(pins) },
      saving: false,
      saveError: null,
      reload: async () => {},
      reset: async () => false,
      async save(values, expected) {
        if (broken || expected !== String(revision)) return false;
        pins = layoutSettings.schema.parse(values).pins;
        revision++;
        writes++;
        return true;
      },
    };
  };
  return {
    state,
    pins: () => pins,
    writes: () => writes,
    break: () => (broken = true),
  };
}
const key = (node: string) => JSON.stringify(["p", node]);

test("layout is a device document that starts empty and rejects bad data", () => {
  assert.equal(layoutSettings.scope, "device");
  assert.deepEqual(layoutSettings.schema.parse({}), { pins: {} });
  for (const x of [Infinity, NaN, 1e9, "1"])
    assert.equal(
      layoutSettings.schema.safeParse({ pins: { a: { x, y: 0 } } }).success,
      false,
    );
});

test("only moved nodes are stored, without velocity, per project", async () => {
  const d = device(),
    store = createLayoutStore();
  store.move("p", "a", { x: 1, y: 2, vx: 9 } as { x: number; y: number });
  store.move("p", "bad", { x: NaN, y: 0 });
  await store.flush(d.state());
  assert.deepEqual(d.pins(), { [key("a")]: { x: 1, y: 2 } });
  assert.deepEqual(store.pins("p", d.state()), { a: { x: 1, y: 2 } });
  assert.deepEqual(store.pins("other", d.state()), {});
  assert.equal(store.flush(d.state()), null);
  store.move("p", "a", { x: 1, y: 2 });
  assert.equal(store.flush(d.state()), null);
  assert.equal(d.writes(), 1);
});

test("moves during a write are serialized and the latest one wins", async () => {
  const d = device(),
    store = createLayoutStore();
  const before = d.state();
  store.move("p", "a", { x: 1, y: 1 });
  const first = store.flush(before);
  store.move("p", "a", { x: 2, y: 2 });
  store.move("p", "b", { x: 3, y: 3 });
  assert.equal(store.flush(d.state()), null);
  await first;
  assert.equal(store.flush(before), null, "stale state is not written");
  assert.deepEqual(store.pins("p", before).a, { x: 2, y: 2 });
  await store.flush(d.state());
  assert.deepEqual(d.pins(), {
    [key("a")]: { x: 2, y: 2 },
    [key("b")]: { x: 3, y: 3 },
  });
});

test("a conflicting writer keeps its positions", async () => {
  const d = device(),
    one = createLayoutStore(),
    two = createLayoutStore();
  const stale = d.state();
  two.move("p", "b", { x: 2, y: 2 });
  await two.flush(d.state());
  one.move("p", "a", { x: 1, y: 1 });
  await one.flush(stale);
  await one.flush(d.state());
  assert.deepEqual(Object.keys(d.pins()).sort(), [key("a"), key("b")]);
});

test("nothing is written from a state that was not read", () => {
  const store = createLayoutStore();
  store.move("p", "a", { x: 1, y: 1 });
  for (const status of ["loading", "error", "invalid"]) {
    const state = {
      status,
      save: async () => assert.fail("must not save"),
    } as unknown as LayoutState;
    assert.equal(store.flush(state), null);
    assert.deepEqual(store.pins("p", state), { a: { x: 1, y: 1 } });
  }
});

test("failing storage stops retrying until the next move", async () => {
  const d = device(),
    store = createLayoutStore();
  d.break();
  store.move("p", "a", { x: 1, y: 1 });
  let attempts = 0;
  for (let i = 0; i < 10; i++) {
    const run = store.flush(d.state());
    if (run) attempts++;
    await run;
  }
  assert.equal(attempts, 3);
  assert.equal(store.stuck(), true);
  assert.deepEqual(store.pins("p", d.state()), { a: { x: 1, y: 1 } });
  store.move("p", "a", { x: 2, y: 2 });
  assert.ok(store.flush(d.state()));
});

test("the least recently moved positions drop first", async () => {
  const d = device(),
    store = createLayoutStore();
  for (let i = 0; i <= maxPins; i++) store.move("p", `n${i}`, { x: i, y: 0 });
  await store.flush(d.state());
  assert.equal(Object.keys(d.pins()).length, maxPins);
  assert.equal(d.pins()[key("n0")], undefined);
});
