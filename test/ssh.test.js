import { test } from "node:test";
import assert from "node:assert/strict";

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { classifyAuthOutput, sshTestArgs, generateSSHKey } from "../src/services/ssh.js";
import exec from "../src/utils/exec.js";

test("generateSSHKey protects the key with the given passphrase", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-key-"));
  const keyPath = path.join(dir, "id_test");
  try {
    await generateSSHKey("t@example.com", keyPath, "s3cret");
    // -y prints the public key only if the private key can be opened.
    await assert.rejects(() => exec("ssh-keygen", ["-y", "-f", keyPath, "-P", "wrong"]));
    const { stdout } = await exec("ssh-keygen", ["-y", "-f", keyPath, "-P", "s3cret"]);
    assert.ok(stdout.startsWith("ssh-ed25519"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("connectivity check never blocks on interactive prompts", () => {
  const args = sshTestArgs("github-work");
  assert.ok(args.includes("BatchMode=yes"), "must set BatchMode so ssh fails instead of prompting");
  assert.equal(args[args.length - 1], "git@github-work");
});

test("recognizes GitHub success banner", () => {
  assert.ok(
    classifyAuthOutput(
      "Hi demetrian! You've successfully authenticated, but GitHub does not provide shell access."
    )
  );
});

test("recognizes GitLab success banner", () => {
  assert.ok(classifyAuthOutput("Welcome to GitLab, @demetrian!"));
});

test("recognizes Bitbucket success banner", () => {
  assert.ok(classifyAuthOutput("logged in as demetrian"));
});

test("rejects permission-denied output", () => {
  assert.ok(!classifyAuthOutput("git@github.com: Permission denied (publickey)."));
});

test("rejects empty output", () => {
  assert.ok(!classifyAuthOutput(""));
});
