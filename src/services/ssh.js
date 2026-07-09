import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";

import exec from "../utils/exec.js";

export function sshDir() {
  return path.join(os.homedir(), ".ssh");
}

export async function ensureSshDir() {
  await fs.mkdir(sshDir(), { recursive: true, mode: 0o700 });
}

export async function keyExists(keyPath) {
  try {
    await fs.access(keyPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Generate an ed25519 key pair. Callers must check keyExists first and
 * get user consent — this never overwrites silently, it fails instead.
 */
export async function generateSSHKey(email, keyPath, passphrase = "") {
  if (await keyExists(keyPath)) {
    throw new Error(`Refusing to overwrite existing key at ${keyPath}`);
  }

  await ensureSshDir();

  await exec("ssh-keygen", [
    "-t", "ed25519",
    "-C", email,
    "-f", keyPath,
    "-N", passphrase
  ]);

  return keyPath;
}

/**
 * Best-effort ssh-agent registration. The SSH config entry already pins
 * the key via IdentityFile, so a missing agent is a hint, not a failure.
 */
export async function registerSSHKey(keyPath) {
  try {
    await exec("ssh-add", [keyPath]);
    return { added: true };
  } catch {
    const hint =
      process.platform === "win32"
        ? "Start the agent with: Get-Service ssh-agent | Set-Service -StartupType Automatic; Start-Service ssh-agent"
        : 'Start the agent with: eval "$(ssh-agent -s)" then re-run ssh-add';

    return { added: false, hint };
  }
}

export async function getPublicKey(keyPath) {
  return fs.readFile(`${keyPath}.pub`, "utf8");
}

const AUTH_OK_PATTERNS = [
  /successfully authenticated/i, // GitHub
  /welcome to gitlab/i, // GitLab
  /logged in as/i, // Bitbucket
  /authenticated via/i // Bitbucket (newer wording)
];

/** Pure classifier for ssh -T output, exported for tests. */
export function classifyAuthOutput(output) {
  return AUTH_OK_PATTERNS.some((re) => re.test(output));
}

/**
 * Arguments for the `ssh -T` connectivity check. BatchMode makes ssh
 * fail outright instead of prompting (passphrase, password) — a prompt
 * would hang the CLI on a question the user never sees.
 * Pure, exported for tests.
 */
export function sshTestArgs(alias) {
  return [
    "-T",
    "-o", "BatchMode=yes",
    "-o", "StrictHostKeyChecking=accept-new",
    "-o", "ConnectTimeout=10",
    `git@${alias}`
  ];
}

/**
 * Verify connectivity by running `ssh -T git@<alias>`. Hosts close the
 * connection with a nonzero exit even on success, so we classify the
 * banner text rather than the exit code.
 */
export async function verifyConnection(alias) {
  let output = "";

  try {
    const { stdout, stderr } = await exec("ssh", sshTestArgs(alias));
    output = `${stdout}\n${stderr}`;
  } catch (err) {
    output = `${err.stdout || ""}\n${err.stderr || ""}`;
  }

  return { ok: classifyAuthOutput(output), output: output.trim() };
}
