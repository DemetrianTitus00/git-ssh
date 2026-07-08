import chalk from "chalk";

/**
 * Look a profile up by name, or report the standard not-found error to
 * stderr and set a failing exit code. Returns the profile, or null when
 * it doesn't exist — callers return early on null.
 */
export async function requireProfile(store, name) {
  const profile = await store.get(name);
  if (!profile) {
    console.error(chalk.red(`No profile named "${name}". See: git-ssh list`));
    process.exitCode = 1;
    return null;
  }
  return profile;
}
