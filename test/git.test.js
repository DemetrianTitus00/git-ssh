import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

import os from "node:os";

import {
  normalizeGitDir,
  expandTilde,
  isInsideGitRepo,
  bindDirectory,
  unbindDirectory
} from "../src/services/git.js";
import exec from "../src/utils/exec.js";

// git config subsection names are case-sensitive, so bindings under
// differently-cased paths are DIFFERENT keys. Taking over a binding must
// therefore unbind the old owner's exact stored path first — overwriting
// via bind alone would leave the old key orphaned. This pins the git
// behavior that init/edit's steal handover relies on.
test("rebinding under different path casing requires unbinding the old key", async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-home-"));
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  try {
    const oldDir = await bindDirectory("C:/Work", "/cfg/old");
    await bindDirectory("C:/work", "/cfg/new");

    let config = await fs.readFile(path.join(home, ".gitconfig"), "utf8");
    assert.ok(config.includes("C:/Work/"), "differently-cased keys coexist");
    assert.ok(config.includes("C:/work/"));

    await unbindDirectory(oldDir);
    config = await fs.readFile(path.join(home, ".gitconfig"), "utf8");
    assert.ok(!config.includes("/cfg/old"), "exact-cased unbind removes the old key");
    assert.ok(config.includes("/cfg/new"));
  } finally {
    process.env.HOME = saved.HOME;
    process.env.USERPROFILE = saved.USERPROFILE;
    await fs.rm(home, { recursive: true, force: true });
  }
});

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
