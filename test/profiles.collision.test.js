import { test } from "node:test";
import assert from "node:assert/strict";

import { findAliasOwner } from "../src/services/profiles.js";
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
