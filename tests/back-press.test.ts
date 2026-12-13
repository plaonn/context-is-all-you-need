import assert from "node:assert/strict";
import { test } from "node:test";
import { holdBack, type BackSource } from "../client/back-press";

function android() {
  const listeners: (() => boolean)[] = [];
  const source: BackSource = {
    addEventListener: (_event, handler) => {
      listeners.push(handler);
      return { remove: () => listeners.splice(listeners.indexOf(handler), 1) };
    },
  };
  // Newest first, until one consumes the press, as React Native does.
  const press = () => [...listeners].reverse().some((listener) => listener());
  return { source, listeners, press };
}

test("a held Back is consumed and leaves the project", () => {
  const host = android();
  let left = 0;
  const release = holdBack(true, host.source, () => left++);
  assert.equal(host.press(), true);
  assert.equal(left, 1);
  release!();
  assert.equal(host.listeners.length, 0);
  assert.equal(host.press(), false);
  assert.equal(left, 1);
});

test("Back is not consumed when nothing is held", () => {
  const host = android();
  assert.equal(
    holdBack(false, host.source, () => {}),
    undefined,
  );
  assert.equal(host.press(), false);
});

test("a host without the API keeps its own Back", () => {
  assert.equal(
    holdBack(true, undefined, () => {}),
    undefined,
  );
  assert.equal(
    holdBack(true, {}, () => {}),
    undefined,
  );
});
