import path from "node:path";

import { profileForDirectory } from "../services/profiles.js";
import { rewriteRemoteUrl } from "../services/git.js";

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
 * as the scp-style alias form. Pure, exported for tests.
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
