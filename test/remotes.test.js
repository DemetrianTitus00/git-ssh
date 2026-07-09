import { test } from "node:test";
import assert from "node:assert/strict";

import { rewriteRemoteUrl } from "../src/services/git.js";

test("rewrites scp-style URLs on the profile's host", () => {
  assert.equal(
    rewriteRemoteUrl("git@github.com:acme/api.git", "github.com", "github-work"),
    "git@github-work:acme/api.git"
  );
});

test("rewrites ssh:// URLs on the profile's host", () => {
  assert.equal(
    rewriteRemoteUrl("ssh://git@github.com/acme/api.git", "github.com", "github-work"),
    "ssh://git@github-work/acme/api.git"
  );
});

test("leaves other hosts, schemes and already-aliased URLs alone", () => {
  const cases = [
    "git@gitlab.com:acme/api.git", // different host
    "git@github-work:acme/api.git", // already aliased
    "https://github.com/acme/api.git", // https — key plays no role
    "ssh://git@github.com:2222/acme/api.git", // explicit port the alias block doesn't carry
    "git@github.company.com:acme/api.git" // suffix-similar host must not match
  ];
  for (const url of cases) {
    assert.equal(rewriteRemoteUrl(url, "github.com", "github-work"), null, url);
  }
});
