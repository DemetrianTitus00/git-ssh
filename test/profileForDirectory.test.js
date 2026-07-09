import { test } from "node:test";
import assert from "node:assert/strict";

import { profileForDirectory } from "../src/services/profiles.js";

const PROFILES = {
  work: { name: "work", directory: "C:/work/" },
  client: { name: "client", directory: "C:/work/client-x/" },
  home: { name: "home" } // unbound
};

test("matches the profile whose bound directory contains the cwd", () => {
  assert.equal(profileForDirectory(PROFILES, "C:/work/api", false)?.name, "work");
});

test("prefers the most specific binding when bindings nest", () => {
  assert.equal(
    profileForDirectory(PROFILES, "C:/work/client-x/api", false)?.name,
    "client"
  );
});

test("returns null outside every binding", () => {
  assert.equal(profileForDirectory(PROFILES, "C:/personal/blog", false), null);
});

test("does not match sibling directories sharing a name prefix", () => {
  assert.equal(profileForDirectory(PROFILES, "C:/workshop/api", false), null);
});

test("a hand-edited binding without trailing slash still matches whole components", () => {
  const profiles = { work: { name: "work", directory: "C:/work" } };
  assert.equal(profileForDirectory(profiles, "C:/work/api", false)?.name, "work");
  assert.equal(profileForDirectory(profiles, "C:/workshop/api", false), null);
});

test("case-insensitive matching for win32/darwin filesystems", () => {
  assert.equal(profileForDirectory(PROFILES, "c:/Work/api", true)?.name, "work");
  assert.equal(profileForDirectory(PROFILES, "c:/Work/api", false), null);
});
