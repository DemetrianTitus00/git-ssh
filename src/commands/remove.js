import fs from "node:fs/promises";

import { confirm } from "@inquirer/prompts";
import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import { deleteHostBlock } from "../services/sshConfig.js";
import { unbindDirectory } from "../services/git.js";

export default async function removeCommand(profileName) {
  const store = new ProfileStore();
  const profile = await store.get(profileName);

  if (!profile) {
    console.log(chalk.red(`No profile named "${profileName}". See: git-ssh list`));
    process.exitCode = 1;
    return;
  }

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
    message: `Also delete the key files at ${profile.keyPath}(.pub)? This cannot be undone.`,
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
