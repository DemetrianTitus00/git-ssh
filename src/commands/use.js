import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import { isInsideGitRepo, setIdentity } from "../services/git.js";
import { requireProfile } from "./_shared.js";

export default async function useCommand(profileName) {
  const profile = await requireProfile(new ProfileStore(), profileName);
  if (!profile) return;

  if (!(await isInsideGitRepo())) {
    console.error(chalk.red("Not inside a git repository."));
    process.exitCode = 1;
    return;
  }

  await setIdentity("local", profile.gitName, profile.gitEmail);
  console.log(
    chalk.green(`✓ This repo now commits as ${profile.gitName} <${profile.gitEmail}>`)
  );
  console.log(
    chalk.dim(`  For SSH access use remotes of the form git@${profile.alias}:owner/repo.git`)
  );
}
