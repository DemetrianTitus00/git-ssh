import { test } from "node:test";
import assert from "node:assert/strict";

import { keyDeletionMessage } from "../src/commands/remove.js";

test("key deletion prompt warns when the key predates git-ssh", () => {
  const generated = keyDeletionMessage({ keyPath: "/k/id", reusedKey: false });
  const adopted = keyDeletionMessage({ keyPath: "/k/id", reusedKey: true });
  assert.ok(generated.includes("/k/id"));
  assert.ok(!/existed before/i.test(generated));
  assert.ok(/existed before/i.test(adopted));
});

test("profiles saved before reusedKey was recorded are treated as adopted", () => {
  // Old profiles lack the flag; deleting their key is the riskier
  // action, so the warning must appear.
  assert.ok(/existed before/i.test(keyDeletionMessage({ keyPath: "/k/id" })));
});
