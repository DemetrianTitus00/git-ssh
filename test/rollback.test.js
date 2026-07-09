import { test } from "node:test";
import assert from "node:assert/strict";

import { Rollback } from "../src/utils/rollback.js";

test("runs undo actions in reverse registration order", async () => {
  const order = [];
  const rb = new Rollback();
  rb.add(() => order.push("first"));
  rb.add(() => order.push("second"));
  await rb.run();
  assert.deepEqual(order, ["second", "first"]);
});

test("a failing undo does not stop the remaining undos", async () => {
  const order = [];
  const rb = new Rollback();
  rb.add(() => order.push("first"));
  rb.add(() => {
    throw new Error("undo failed");
  });
  await rb.run();
  assert.deepEqual(order, ["first"]);
});

test("supports async undos", async () => {
  let undone = false;
  const rb = new Rollback();
  rb.add(async () => {
    undone = true;
  });
  await rb.run();
  assert.ok(undone);
});
