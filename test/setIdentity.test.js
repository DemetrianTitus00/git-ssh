import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import exec from "../src/utils/exec.js";
import { setIdentity } from "../src/services/git.js";

// A real (temp) repo: git is a hard prerequisite of the tool, so tests
// may assume it, same as the ssh suite assumes OpenSSH conventions.
test("setIdentity writes the local identity of the repo at cwd", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-test-"));
  const elsewhere = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-cwd-"));
  const originalCwd = process.cwd();
  t.after(async () => {
    process.chdir(originalCwd);
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rm(elsewhere, { recursive: true, force: true });
  });
  await exec("git", ["init", "--quiet"], { cwd: dir });

  // Run from a non-repo directory: an implementation that ignores the
  // cwd argument then fails loudly ("not in a git repository") instead
  // of silently writing local config into whatever repo the test runner
  // happens to be inside — this project's own checkout.
  process.chdir(elsewhere);
  await setIdentity("local", "Test Name", "test@example.com", dir);

  const { stdout: name } = await exec("git", ["-C", dir, "config", "user.name"]);
  const { stdout: email } = await exec("git", ["-C", dir, "config", "user.email"]);
  assert.equal(name.trim(), "Test Name");
  assert.equal(email.trim(), "test@example.com");
});
