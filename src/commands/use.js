import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import { isInsideGitRepo, setIdentity } from "../services/git.js";

export default async function useCommand(profileName) {
  const profile = await new ProfileStore().get(profileName);

  if (!profile) {
    console.log(chalk.red(`No profile named "${profileName}". See: git-ssh list`));
    process.exitCode = 1;
    return;
  }

  if (!(await isInsideGitRepo())) {
    console.log(chalk.red("Not inside a git repository."));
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
