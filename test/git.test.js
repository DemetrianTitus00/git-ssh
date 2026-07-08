import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import os from "node:os";

import { normalizeGitDir, expandTilde } from "../src/services/git.js";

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
