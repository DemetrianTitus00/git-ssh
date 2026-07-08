import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import { normalizeGitDir } from "../src/services/git.js";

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
