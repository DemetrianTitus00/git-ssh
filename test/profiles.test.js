import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { ProfileStore, isValidProfileName } from "../src/services/profiles.js";

async function tmpStore(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return new ProfileStore(path.join(dir, "profiles.json"));
}

test("profile names: lowercase alphanumerics and dashes only", () => {
  assert.ok(isValidProfileName("work"));
  assert.ok(isValidProfileName("side-project2"));
  assert.ok(!isValidProfileName("Work"));
  assert.ok(!isValidProfileName("-lead"));
  assert.ok(!isValidProfileName("a b"));
  assert.ok(!isValidProfileName(""));
});

test("load returns empty object when store does not exist", async (t) => {
  const store = await tmpStore(t);
  assert.deepEqual(await store.load(), {});
});

test("add, get, list and remove round-trip", async (t) => {
  const store = await tmpStore(t);

  await store.add({ name: "work", gitEmail: "w@x.co" });
  await store.add({ name: "personal", gitEmail: "p@x.co" });

  assert.equal((await store.get("work")).gitEmail, "w@x.co");

  const names = (await store.list()).map((p) => p.name);
  assert.deepEqual(names, ["personal", "work"]);

  assert.equal(await store.remove("work"), true);
  assert.equal(await store.remove("work"), false);
  assert.equal(await store.get("work"), undefined);
});

test("corrupt store file surfaces a readable error", async (t) => {
  const store = await tmpStore(t);
  await fs.mkdir(path.dirname(store.storePath), { recursive: true });
  await fs.writeFile(store.storePath, "{not json", "utf8");
  await assert.rejects(() => store.load(), /unreadable/);
});
