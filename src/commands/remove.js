import fs from "node:fs/promises";

import { confirm } from "@inquirer/prompts";
import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import { deleteHostBlock } from "../services/sshConfig.js";
import { unbindDirectory } from "../services/git.js";
import { requireProfile } from "./_shared.js";

/**
 * Prompt for the key-deletion confirm. Profiles whose key predates
 * git-ssh (adopted at init, or saved before reusedKey was recorded —
 * treat missing as adopted) get an extra warning: deleting a key the
 * tool didn't create is the riskier action. Pure, exported for tests.
 */
export function keyDeletionMessage(profile) {
  const base = `Also delete the key files at ${profile.keyPath}(.pub)? This cannot be undone.`;
  return profile.reusedKey === false
    ? base
    : `${base} Note: this key existed before the profile was created.`;
}

export default async function removeCommand(profileName) {
  const store = new ProfileStore();
  const profile = await requireProfile(store, profileName);
  if (!profile) return;

  const sure = await confirm({
    message: `Remove profile "${profileName}" (SSH config entry, gitconfig binding)?`,
    default: false
  });
  if (!sure) return;

  await deleteHostBlock(profile.alias);
  if (profile.directory) await unbindDirectory(profile.directory);
  if (profile.gitconfigPath) {
    await fs.rm(profile.gitconfigPath, { force: true });
  }
  await store.remove(profileName);
  console.log(chalk.green(`✓ Profile "${profileName}" removed`));

  const deleteKeys = await confirm({
    message: keyDeletionMessage(profile),
    default: false
  });

  if (deleteKeys) {
    await fs.rm(profile.keyPath, { force: true });
    await fs.rm(`${profile.keyPath}.pub`, { force: true });
    console.log(chalk.green("✓ Key files deleted"));
  } else {
    console.log(chalk.dim(`Key files kept at ${profile.keyPath}`));
  }
}
