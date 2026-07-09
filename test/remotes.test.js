import { test } from "node:test";
import assert from "node:assert/strict";

import { rewriteRemoteUrl, rewriteRemoteForProfile } from "../src/services/git.js";

const WORK = { name: "work", alias: "github-work", hostname: "github.com" };
const PERSONAL = { name: "personal", alias: "github-personal", hostname: "github.com" };
const GITLAB = { name: "lab", alias: "gitlab-lab", hostname: "gitlab.com" };
const PROFILES = { work: WORK, personal: PERSONAL, lab: GITLAB };

test("hostname matching is case-insensitive (hostnames are)", () => {
  assert.equal(
    rewriteRemoteUrl("git@GitHub.com:acme/api.git", "github.com", "github-work"),
    "git@github-work:acme/api.git"
  );
});

test("rewriteRemoteForProfile switches a remote from another profile's alias", () => {
  assert.equal(
    rewriteRemoteForProfile("git@github-personal:acme/api.git", WORK, PROFILES),
    "git@github-work:acme/api.git"
  );
});

test("rewriteRemoteForProfile leaves the target alias and other hosts' aliases alone", () => {
  // Already on the right key.
  assert.equal(
    rewriteRemoteForProfile("git@github-work:acme/api.git", WORK, PROFILES),
    null
  );
  // gitlab-lab authenticates against gitlab.com — the work profile's
  // github key is irrelevant there.
  assert.equal(
    rewriteRemoteForProfile("git@gitlab-lab:acme/api.git", WORK, PROFILES),
    null
  );
});

test("rewriteRemoteForProfile matches hostnames case-insensitively across profiles", () => {
  const a = { name: "a", alias: "git-a", hostname: "Git.Company.com" };
  const b = { name: "b", alias: "git-b", hostname: "git.company.com" };
  assert.equal(
    rewriteRemoteForProfile("git@git-a:acme/api.git", b, { a, b }),
    "git@git-b:acme/api.git"
  );
});

test("rewriteRemoteForProfile still handles plain host URLs", () => {
  assert.equal(
    rewriteRemoteForProfile("git@github.com:acme/api.git", WORK, PROFILES),
    "git@github-work:acme/api.git"
  );
});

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
