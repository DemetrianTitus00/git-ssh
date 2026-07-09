import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

import os from "node:os";

import { normalizeGitDir, expandTilde, isInsideGitRepo } from "../src/services/git.js";
import exec from "../src/utils/exec.js";

test("isInsideGitRepo: work tree yes, .git dir no, plain dir no", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-test-"));
  try {
    assert.equal(await isInsideGitRepo(dir), false); // plain directory

    await exec("git", ["init", dir]);
    assert.equal(await isInsideGitRepo(dir), true); // work tree

    // Inside .git, rev-parse exits 0 but prints "false" — must not
    // be mistaken for a work tree.
    assert.equal(await isInsideGitRepo(path.join(dir, ".git")), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("expandTilde expands ~ and ~/ to the home directory", () => {
  assert.equal(expandTilde("~"), os.homedir());
  assert.equal(expandTilde("~/work"), path.join(os.homedir(), "work"));
  assert.equal(expandTilde("~\\work"), path.join(os.homedir(), "work"));
  assert.equal(expandTilde("plain"), "plain");
});

test("normalizeGitDir expands ~ instead of treating it as a literal", () => {
  const dir = normalizeGitDir("~/work");
  const home = os.homedir().replace(/\\/g, "/");
  assert.ok(dir.startsWith(home));
  assert.ok(!dir.includes("~"));
});

test("normalizeGitDir uses forward slashes and a trailing slash", () => {
  const dir = normalizeGitDir("C:\\work\\repos");
  assert.ok(!dir.includes("\\"));
  assert.ok(dir.endsWith("/"));
});

test("normalizeGitDir keeps an existing trailing slash single", () => {
  const dir = normalizeGitDir("C:\\work\\");
  assert.ok(!dir.endsWith("//"));
  assert.ok(dir.endsWith("/"));
});

test("normalizeGitDir resolves relative paths to absolute", () => {
  const dir = normalizeGitDir("some/relative");
  assert.ok(path.isAbsolute(dir.replace(/\//g, path.sep)) || /^[A-Za-z]:\//.test(dir));
});
