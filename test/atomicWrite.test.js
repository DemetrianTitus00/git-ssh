import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import writeFileAtomic from "../src/utils/atomicWrite.js";

async function inTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-atomic-"));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("writes new file content", async () => {
  await inTempDir(async (dir) => {
    const file = path.join(dir, "config");
    await writeFileAtomic(file, "hello", "utf8");
    assert.equal(await fs.readFile(file, "utf8"), "hello");
  });
});

test("replaces an existing file and leaves no temp file behind", async () => {
  await inTempDir(async (dir) => {
    const file = path.join(dir, "config");
    await fs.writeFile(file, "old");
    await writeFileAtomic(file, "new", "utf8");
    assert.equal(await fs.readFile(file, "utf8"), "new");
    assert.deepEqual(await fs.readdir(dir), ["config"]);
  });
});

test("propagates write errors", async () => {
  await inTempDir(async (dir) => {
    const file = path.join(dir, "no-such-subdir", "config");
    await assert.rejects(() => writeFileAtomic(file, "x", "utf8"));
  });
});
