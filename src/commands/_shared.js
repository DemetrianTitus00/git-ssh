import chalk from "chalk";

import { hasControlChars } from "../utils/validate.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Prompt validator for a git user.name. Returns true or a message. */
export function validateGitName(value) {
  if (value.trim() === "") return "Name cannot be empty.";
  if (hasControlChars(value)) {
    return "Name cannot contain control characters or line breaks.";
  }
  return true;
}

/** Prompt validator for a git user.email. Returns true or a message. */
export function validateGitEmail(value) {
  return EMAIL_RE.test(value) || "Enter a valid email address.";
}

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
