import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import exec from "../utils/exec.js";
import { assertConfigSafe } from "../utils/validate.js";

export async function getGitConfigValue(key, scope = "--global") {
  try {
    const { stdout } = await exec("git", ["config", scope, "--get", key]);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function setIdentity(scope, name, email, cwd) {
  const flag = scope === "global" ? "--global" : "--local";
  const options = cwd ? { cwd } : {};
  await exec("git", ["config", flag, "user.name", name], options);
  await exec("git", ["config", flag, "user.email", email], options);
}

/** Restore a global identity captured earlier; null values mean unset. */
export async function restoreGlobalIdentity(name, email) {
  for (const [key, value] of [["user.name", name], ["user.email", email]]) {
    if (value === null) {
      try {
        await exec("git", ["config", "--global", "--unset", key]);
      } catch {
        // Was never set — nothing to unset.
      }
    } else {
      await exec("git", ["config", "--global", key, value]);
    }
  }
}

export async function isInsideGitRepo(cwd = process.cwd()) {
  try {
    // Inside .git itself, rev-parse exits 0 but prints "false" — the
    // exit code alone is not the answer.
    const { stdout } = await exec("git", ["rev-parse", "--is-inside-work-tree"], { cwd });
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}

// Hostnames (and our lowercase aliases) are case-insensitive.
const stripPrefixFold = (url, prefix) =>
  url.toLowerCase().startsWith(prefix.toLowerCase()) ? url.slice(prefix.length) : null;

/**
 * Rewrite a remote URL to use the profile's SSH alias, or null when the
 * URL is not an SSH URL on that exact host (https URLs don't use the
 * key; an explicit port isn't carried by the alias's Host block).
 * Pure, exported for tests.
 */
export function rewriteRemoteUrl(url, hostname, alias) {
  const scpRest = stripPrefixFold(url, `git@${hostname}:`);
  if (scpRest !== null) return `git@${alias}:${scpRest}`;

  const sshRest = stripPrefixFold(url, `ssh://git@${hostname}/`);
  if (sshRest !== null) return `ssh://git@${alias}/${sshRest}`;

  return null;
}

/**
 * Rewrite a remote for a profile: plain URLs on the profile's host, and
 * URLs already pointing at another profile's alias for that same host —
 * the common case when switching a repo between identities. Null when
 * nothing applies. Pure, exported for tests.
 */
export function rewriteRemoteForProfile(url, profile, profiles) {
  const direct = rewriteRemoteUrl(url, profile.hostname, profile.alias);
  if (direct) return direct;

  for (const other of Object.values(profiles)) {
    if (other.alias === profile.alias) continue;
    if (other.hostname.toLowerCase() !== profile.hostname.toLowerCase()) continue;
    const viaAlias = rewriteRemoteUrl(url, other.alias, profile.alias);
    if (viaAlias) return viaAlias;
  }

  return null;
}

/**
 * Parse a clone URL into { hostname, repoPath } — repoPath without a
 * trailing .git or / — or null when it isn't a recognized git URL.
 * Recognized forms: git@host:path, ssh://git@host/path, https://host/path.
 * Explicit ports are rejected: an alias Host block doesn't carry them
 * (same rule as rewriteRemoteUrl). Pure, exported for tests.
 */
export function parseRepoUrl(url) {
  const m =
    /^git@([^:/@\s]+):(.+)$/i.exec(url) ??
    /^ssh:\/\/git@([^:/@\s]+)\/(.+)$/i.exec(url) ??
    /^https:\/\/([^:/@\s]+)\/(.+)$/i.exec(url);
  if (!m) return null;
  const repoPath = m[2].replace(/\/+$/, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  if (repoPath === "" || /[?#]/.test(repoPath)) return null;
  return { hostname: m[1], repoPath };
}

export async function listRemotes() {
  const { stdout } = await exec("git", ["remote"]);
  return stdout.split("\n").map((r) => r.trim()).filter(Boolean);
}

export async function getRemoteUrl(remote) {
  const { stdout } = await exec("git", ["remote", "get-url", remote]);
  return stdout.trim();
}

export async function setRemoteUrl(remote, url) {
  await exec("git", ["remote", "set-url", remote, url]);
}

export function profileGitconfigPath(profileName) {
  return path.join(os.homedir(), ".config", "git-ssh", `gitconfig-${profileName}`);
}

/** Expand a leading ~ to the home directory. Pure, exported for tests. */
export function expandTilde(dir) {
  if (dir === "~") return os.homedir();
  if (dir.startsWith("~/") || dir.startsWith("~\\")) {
    return path.join(os.homedir(), dir.slice(2));
  }
  return dir;
}

/**
 * Normalize a directory for git's includeIf gitdir matcher: ~ expanded,
 * absolute, forward slashes, trailing slash. Pure, exported for tests.
 */
export function normalizeGitDir(dir) {
  let normalized = path.resolve(expandTilde(dir)).replace(/\\/g, "/");
  if (!normalized.endsWith("/")) normalized += "/";
  return normalized;
}

/**
 * git's gitdir matcher is case-sensitive; its gitdir/i variant is not.
 * Windows and default macOS filesystems are case-insensitive, so a
 * plain gitdir pattern silently fails to match on a casing difference.
 */
function includeKey(normalizedDir) {
  const matcher =
    process.platform === "win32" || process.platform === "darwin"
      ? "gitdir/i"
      : "gitdir";
  return `includeIf.${matcher}:${normalizedDir}.path`;
}

/**
 * Write the per-profile gitconfig: identity plus a url.insteadOf rewrite
 * so plain git@<host> clone URLs use the profile's SSH alias (and key)
 * inside bound directories.
 */
export async function writeProfileGitconfig(profile) {
  assertConfigSafe({
    gitName: profile.gitName,
    gitEmail: profile.gitEmail,
    alias: profile.alias,
    hostname: profile.hostname
  });

  const configPath = profileGitconfigPath(profile.name);

  const content = [
    "# Managed by git-ssh — regenerated on profile changes",
    "[user]",
    `\tname = ${profile.gitName}`,
    `\temail = ${profile.gitEmail}`,
    `[url "git@${profile.alias}:"]`,
    `\tinsteadOf = git@${profile.hostname}:`,
    ""
  ].join("\n");

  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, content, "utf8");

  return configPath;
}

export async function bindDirectory(directory, gitconfigPath) {
  const dir = normalizeGitDir(directory);
  const key = includeKey(dir);
  await exec("git", ["config", "--global", key, gitconfigPath.replace(/\\/g, "/")]);
  return dir;
}

export async function unbindDirectory(directory) {
  const key = includeKey(directory);
  try {
    await exec("git", ["config", "--global", "--unset", key]);
  } catch {
    // Binding already gone — nothing to unbind.
  }
}
