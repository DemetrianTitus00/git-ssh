import { test } from "node:test";
import assert from "node:assert/strict";

import { findAliasOwner, findDirectoryOwner } from "../src/services/profiles.js";

const BOUND = {
  work: { name: "work", directory: "C:/work/" },
  home: { name: "home" }
};

test("findDirectoryOwner reports the profile bound to exactly that directory", () => {
  assert.equal(findDirectoryOwner(BOUND, "C:/work/", false), "work");
  assert.equal(findDirectoryOwner(BOUND, "C:/Work/", true), "work");
  assert.equal(findDirectoryOwner(BOUND, "C:/Work/", false), null);
  // Nested is not the same binding — includeIf keys match exactly.
  assert.equal(findDirectoryOwner(BOUND, "C:/work/api/", false), null);
});

test("findDirectoryOwner tolerates hand-edited bindings like its sibling", () => {
  const handEdited = { work: { name: "work", directory: "C:\\work" } };
  assert.equal(findDirectoryOwner(handEdited, "C:/work/", false), "work");
});
import { hasHostBlock } from "../src/services/sshConfig.js";

const PROFILES = {
  work: { name: "work", alias: "github-work" },
  home: { name: "home", alias: "gitlab-home" }
};

test("findAliasOwner returns the profile that owns an alias", () => {
  // github.com and github.company.com both shorten to "github", so two
  // profiles named "work" on those hosts would collide on github-work.
  assert.equal(findAliasOwner(PROFILES, "github-work"), "work");
  assert.equal(findAliasOwner(PROFILES, "github-personal"), null);
});

test("hasHostBlock detects an existing block without prefix confusion", () => {
  const content = "Host github-work\n    HostName github.com\n";
  assert.ok(hasHostBlock(content, "github-work"));
  assert.ok(!hasHostBlock(content, "github-wor"));
  assert.ok(!hasHostBlock(content, "github-work2"));
  assert.ok(!hasHostBlock("", "github-work"));
});
