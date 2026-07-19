import path from "node:path";

import { select } from "@inquirer/prompts";
import chalk from "chalk";

import { ProfileStore, profileForDirectory } from "../services/profiles.js";
import { parseRepoUrl, rewriteRemoteUrl, setIdentity } from "../services/git.js";
import { execLive } from "../utils/exec.js";
import { requireProfile } from "./_shared.js";

/**
 * Split argv at the first "--": everything after it goes to git clone
 * untouched, everything before it belongs to git-ssh (and commander,
 * which would otherwise fold post--- operands into [dir]).
 * Pure, exported for tests.
 */
export function splitDashDash(argv) {
  const i = argv.indexOf("--");
  if (i === -1) return { argv, passthrough: [] };
  return { argv: argv.slice(0, i), passthrough: argv.slice(i + 1) };
}

/** Profiles whose hostname matches the URL's, sorted by name. Pure. */
export function matchingProfiles(profiles, hostname) {
  const host = hostname.toLowerCase();
  return Object.values(profiles)
    .filter((p) => p.hostname.toLowerCase() === host)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Where the clone will land: an explicit dir, or the repo's name —
 * the same default git clone itself uses. Pure, exported for tests.
 */
export function cloneDestination(repoPath, dir, cwd) {
  if (dir) return path.resolve(cwd, dir);
  return path.resolve(cwd, repoPath.split("/").filter(Boolean).pop());
}

/**
 * The URL git clone actually gets: SSH input keeps its form with the
 * host swapped for the alias; https input (no key involved) is rebuilt
 * as the scp-style alias form. Assumes the host's SSH repo path mirrors
 * its https path (true for GitHub/GitLab/Bitbucket; hosts like Azure DevOps differ).
 * Pure, exported for tests.
 */
export function profileCloneUrl(url, parsed, profile) {
  return (
    rewriteRemoteUrl(url, profile.hostname, profile.alias) ??
    `git@${profile.alias}:${parsed.repoPath}.git`
  );
}

/**
 * Picker pre-selection: the candidate bound to the destination
 * directory, else the first. Candidates must be non-empty.
 * Pure, exported for tests.
 */
export function defaultProfileName(candidates, destDir) {
  const byName = Object.fromEntries(candidates.map((p) => [p.name, p]));
  return (profileForDirectory(byName, destDir) ?? candidates[0]).name;
}

export default async function cloneCommand(url, dir, opts = {}, passthrough = []) {
  const parsed = parseRepoUrl(url);
  if (!parsed) {
    console.error(
      chalk.red(
        `Unrecognized repository URL: ${url}\n` +
          "Expected git@host:owner/repo.git, ssh://git@host/owner/repo.git or https://host/owner/repo."
      )
    );
    process.exitCode = 1;
    return;
  }

  const store = new ProfileStore();
  const profiles = await store.load();
  const dest = cloneDestination(parsed.repoPath, dir, process.cwd());

  let profile;
  if (opts.profile) {
    profile = await requireProfile(store, opts.profile);
    if (!profile) return;
    if (profile.hostname.toLowerCase() !== parsed.hostname.toLowerCase()) {
      console.error(
        chalk.red(
          `Profile "${profile.name}" is for ${profile.hostname}, but the URL points at ${parsed.hostname}.`
        )
      );
      process.exitCode = 1;
      return;
    }
  } else {
    const candidates = matchingProfiles(profiles, parsed.hostname);
    if (candidates.length === 0) {
      console.error(
        chalk.red(`No profile for host ${parsed.hostname}. Create one with: git-ssh init`)
      );
      process.exitCode = 1;
      return;
    }
    // A single candidate still prompts — the picker doubles as the
    // "about to clone with this identity" confirmation.
    const name = await select({
      message: "Clone with profile",
      default: defaultProfileName(candidates, dest),
      choices: candidates.map((p) => ({
        value: p.name,
        name: `${p.name} — ${p.gitName} <${p.gitEmail}>`
      }))
    });
    profile = profiles[name];
  }

  const cloneUrl = profileCloneUrl(url, parsed, profile);
  const code = await execLive("git", [
    "clone",
    cloneUrl,
    ...(dir ? [dir] : []),
    ...passthrough
  ]);
  if (code !== 0) {
    // git already printed why; a partial clone dir is git's to clean up.
    process.exitCode = 1;
    return;
  }

  try {
    await setIdentity("local", profile.gitName, profile.gitEmail, dest);
  } catch (err) {
    console.error(
      chalk.red(
        `Cloned, but setting the identity failed: ${err.message}\n` +
          "Run manually:\n" +
          `  git -C "${dest}" config user.name "${profile.gitName}"\n` +
          `  git -C "${dest}" config user.email "${profile.gitEmail}"`
      )
    );
    process.exitCode = 1;
    return;
  }

  console.log(chalk.green(`✓ Cloned with profile "${profile.name}"`));
  console.log(chalk.green(`✓ Commits as ${profile.gitName} <${profile.gitEmail}>`));
  console.log(chalk.dim(`  Remote: ${cloneUrl}`));
}
