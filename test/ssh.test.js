import { test } from "node:test";
import assert from "node:assert/strict";

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { classifyAuthOutput, sshTestArgs, generateSSHKey, keygenArgv } from "../src/services/ssh.js";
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

test("keygenArgv defaults reproduce today's ed25519 invocation exactly", () => {
  assert.deepEqual(keygenArgv("t@example.com", "/keys/id_ed25519_github_work", ""), [
    "-t", "ed25519",
    "-C", "t@example.com",
    "-f", "/keys/id_ed25519_github_work",
    "-N", ""
  ]);
});

test("keygenArgv pins the exact argv for hardware key types (no CI hardware — argv is the contract)", () => {
  assert.deepEqual(keygenArgv("t@example.com", "/keys/id_ed25519_sk_github_work", "", "ed25519-sk"), [
    "-t", "ed25519-sk",
    "-C", "t@example.com",
    "-f", "/keys/id_ed25519_sk_github_work",
    "-N", ""
  ]);
  assert.deepEqual(keygenArgv("t@example.com", "/keys/id_ecdsa_sk_github_work", "", "ecdsa-sk"), [
    "-t", "ecdsa-sk",
    "-C", "t@example.com",
    "-f", "/keys/id_ecdsa_sk_github_work",
    "-N", ""
  ]);
});

// One real key per software type (the spec's "one of each" requirement;
// ed25519 is already generated for real by the passphrase test above).
// RSA uses 2048 here purely for test speed — the default stays 4096.
for (const [type, param, pubPrefix] of [
  ["rsa", 2048, "ssh-rsa"],
  ["ecdsa", 384, "ecdsa-sha2-nistp384"]
]) {
  test(`generateSSHKey generates a real ${type} key pair`, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-key-"));
    const keyPath = path.join(dir, `id_${type}`);
    try {
      await generateSSHKey("t@example.com", keyPath, "", type, param);
      const pub = await fs.readFile(`${keyPath}.pub`, "utf8");
      assert.ok(pub.startsWith(pubPrefix), `expected ${pubPrefix}, got: ${pub.slice(0, 40)}`);
      // -l fails unless the private key file is a valid key.
      await exec("ssh-keygen", ["-l", "-f", keyPath]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
}
