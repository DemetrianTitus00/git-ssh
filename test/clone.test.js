import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import {
  splitDashDash,
  matchingProfiles,
  cloneDestination,
  profileCloneUrl,
  defaultProfileName
} from "../src/commands/clone.js";

const WORK = {
  name: "work",
  alias: "github-work",
  hostname: "github.com",
  gitName: "Work Me",
  gitEmail: "me@work.example",
  directory: "/home/me/work/"
};
const PERSONAL = {
  name: "personal",
  alias: "github-personal",
  hostname: "github.com",
  gitName: "Me",
  gitEmail: "me@home.example",
  directory: null
};
const LAB = { name: "lab", alias: "gitlab-lab", hostname: "gitlab.com" };
const PROFILES = { work: WORK, personal: PERSONAL, lab: LAB };

test("splitDashDash separates git clone passthrough args", () => {
  assert.deepEqual(
    splitDashDash(["node", "git-ssh", "clone", "URL", "--", "--depth", "1"]),
    { argv: ["node", "git-ssh", "clone", "URL"], passthrough: ["--depth", "1"] }
  );
  // Only the first -- splits; later ones belong to git clone.
  assert.deepEqual(
    splitDashDash(["node", "git-ssh", "clone", "URL", "--", "--config", "a=--"]),
    { argv: ["node", "git-ssh", "clone", "URL"], passthrough: ["--config", "a=--"] }
  );
  assert.deepEqual(splitDashDash(["node", "git-ssh", "clone", "URL"]), {
    argv: ["node", "git-ssh", "clone", "URL"],
    passthrough: []
  });
});

test("matchingProfiles filters by hostname, case-insensitively, sorted by name", () => {
  assert.deepEqual(
    matchingProfiles(PROFILES, "GitHub.com").map((p) => p.name),
    ["personal", "work"]
  );
  assert.deepEqual(matchingProfiles(PROFILES, "bitbucket.org"), []);
});

test("cloneDestination resolves an explicit dir against cwd", () => {
  assert.equal(
    cloneDestination("acme/api", "svc", "/home/me"),
    path.resolve("/home/me", "svc")
  );
});

test("cloneDestination derives the directory from the repo name, like git", () => {
  assert.equal(
    cloneDestination("group/sub/repo", undefined, "/home/me"),
    path.resolve("/home/me", "repo")
  );
});

test("profileCloneUrl preserves the SSH form of the input", () => {
  const parsed = { hostname: "github.com", repoPath: "acme/api" };
  assert.equal(
    profileCloneUrl("git@github.com:acme/api.git", parsed, WORK),
    "git@github-work:acme/api.git"
  );
  assert.equal(
    profileCloneUrl("ssh://git@github.com/acme/api.git", parsed, WORK),
    "ssh://git@github-work/acme/api.git"
  );
});

test("profileCloneUrl converts https input to the scp alias form", () => {
  const parsed = { hostname: "github.com", repoPath: "acme/api" };
  assert.equal(
    profileCloneUrl("https://github.com/acme/api", parsed, WORK),
    "git@github-work:acme/api.git"
  );
});

test("defaultProfileName prefers the profile bound to the destination", () => {
  const candidates = matchingProfiles(PROFILES, "github.com");
  assert.equal(defaultProfileName(candidates, "/home/me/work/api"), "work");
});

test("defaultProfileName falls back to the first candidate", () => {
  const candidates = matchingProfiles(PROFILES, "github.com");
  assert.equal(defaultProfileName(candidates, "/somewhere/else"), "personal");
});
