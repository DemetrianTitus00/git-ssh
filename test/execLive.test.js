import { test } from "node:test";
import assert from "node:assert/strict";

import { execLive } from "../src/utils/exec.js";

// process.execPath is the running node binary — the one executable the
// test environment is guaranteed to have.
test("resolves with the child's exit code", async () => {
  assert.equal(await execLive(process.execPath, ["-e", "process.exit(0)"]), 0);
  assert.equal(await execLive(process.execPath, ["-e", "process.exit(3)"]), 3);
});

test("rejects when the command cannot be spawned", async () => {
  await assert.rejects(execLive("git-ssh-no-such-binary-xyz", []));
});
