import { test } from "node:test";
import assert from "node:assert/strict";

import { parseRepoUrl } from "../src/services/git.js";

test("parses scp-style SSH URLs", () => {
  assert.deepEqual(parseRepoUrl("git@github.com:acme/api.git"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
  // .git suffix is optional
  assert.deepEqual(parseRepoUrl("git@github.com:acme/api"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
  // Strip order: a path ending in "/.git" must lose both suffixes.
  assert.deepEqual(parseRepoUrl("git@github.com:acme/api/.git"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
});

test("parses ssh:// URLs, including nested group paths", () => {
  assert.deepEqual(parseRepoUrl("ssh://git@gitlab.com/group/sub/repo.git"), {
    hostname: "gitlab.com",
    repoPath: "group/sub/repo"
  });
});

test("parses https URLs with optional .git and trailing slash", () => {
  assert.deepEqual(parseRepoUrl("https://github.com/acme/api"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
  assert.deepEqual(parseRepoUrl("https://github.com/acme/api.git"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
  assert.deepEqual(parseRepoUrl("https://github.com/acme/api/"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
});

test("scheme is case-insensitive; hostname case is preserved for the caller", () => {
  assert.deepEqual(parseRepoUrl("HTTPS://GitHub.com/acme/api"), {
    hostname: "GitHub.com",
    repoPath: "acme/api"
  });
});

test("rejects everything else", () => {
  const cases = [
    "http://github.com/acme/api", // non-TLS is out of scope
    "ssh://git@github.com:2222/acme/api.git", // port not carried by alias Host blocks
    "https://github.com:8443/acme/api", // same rule for https ports
    "git@github.com", // no repo path
    "https://github.com", // no repo path
    "https://github.com/", // empty repo path
    "git@github.com:.git", // path is only the suffix
    "https://github.com/acme/api?ref=main", // query strings are not repo paths
    "/home/me/repos/api", // local path
    "github.com/acme/api" // bare host/path, no scheme
  ];
  for (const url of cases) {
    assert.equal(parseRepoUrl(url), null, url);
  }
});
