import { confirm } from "@inquirer/prompts";
import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import {
  isInsideGitRepo,
  setIdentity,
  listRemotes,
  getRemoteUrl,
  setRemoteUrl,
  rewriteRemoteForProfile
} from "../services/git.js";
import { requireProfile } from "./_shared.js";

export default async function useCommand(profileName) {
  const store = new ProfileStore();
  const profile = await requireProfile(store, profileName);
  if (!profile) return;
  const profiles = await store.load();

  if (!(await isInsideGitRepo())) {
    console.error(chalk.red("Not inside a git repository."));
    process.exitCode = 1;
    return;
  }

  await setIdentity("local", profile.gitName, profile.gitEmail);
  console.log(
    chalk.green(`✓ This repo now commits as ${profile.gitName} <${profile.gitEmail}>`)
  );

  // The identity fixes the commit email; the remote URL decides which
  // key authenticates. Offer to fix that too, or the push still goes
  // out with the default key.
  let rewroteAny = false;
  for (const remote of await listRemotes()) {
    const url = await getRemoteUrl(remote);
    const rewritten = rewriteRemoteForProfile(url, profile, profiles);
    if (!rewritten) continue;

    const doRewrite = await confirm({
      message: `Point remote "${remote}" at the profile's key? (${url} → ${rewritten})`
    });
    if (doRewrite) {
      await setRemoteUrl(remote, rewritten);
      console.log(chalk.green(`✓ Remote "${remote}" now uses the "${profileName}" key`));
      rewroteAny = true;
    }
  }

  if (!rewroteAny) {
    console.log(
      chalk.dim(`  For SSH access use remotes of the form git@${profile.alias}:owner/repo.git`)
    );
  }
}
