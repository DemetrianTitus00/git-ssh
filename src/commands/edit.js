import { input, select } from "@inquirer/prompts";
import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import {
  writeProfileGitconfig,
  bindDirectory,
  unbindDirectory
} from "../services/git.js";
import { requireProfile, validateGitName, validateGitEmail } from "./_shared.js";

export default async function editCommand(profileName) {
  const store = new ProfileStore();
  const profile = await requireProfile(store, profileName);
  if (!profile) return;

  // Same shape as init: every prompt first, then apply.
  const gitName = await input({
    message: "Git name",
    default: profile.gitName,
    validate: validateGitName
  });

  const gitEmail = await input({
    message: "Git email",
    default: profile.gitEmail,
    validate: validateGitEmail
  });

  const binding = await select({
    message: profile.directory
      ? `Directory binding (currently ${profile.directory})`
      : "Directory binding (currently none)",
    choices: [
      { value: "keep", name: "Keep as is" },
      { value: "change", name: profile.directory ? "Bind a different directory" : "Bind a directory" },
      ...(profile.directory ? [{ value: "remove", name: "Remove the binding" }] : [])
    ]
  });

  const newDirectory =
    binding === "change"
      ? await input({
          message: "Directory to bind (e.g. C:\\work or ~/work)",
          validate: (value) => value.trim() !== "" || "Directory cannot be empty."
        })
      : null;

  // ---- Apply ------------------------------------------------------------
  const updated = { ...profile, gitName, gitEmail };

  // The gitconfig carries the identity — regenerating it updates every
  // repo in the bound directory at once. The alias and key are named
  // after the profile and host, so they stay as they are.
  updated.gitconfigPath = await writeProfileGitconfig(updated);

  if (binding !== "keep" && profile.directory) {
    await unbindDirectory(profile.directory);
    delete updated.directory;
  }
  if (binding === "change") {
    updated.directory = await bindDirectory(newDirectory, updated.gitconfigPath);
    console.log(chalk.green(`✓ Repos under ${updated.directory} now use "${profileName}"`));
  }

  await store.add(updated);
  console.log(chalk.green(`✓ Profile "${profileName}" updated`));

  if (gitEmail !== profile.gitEmail || gitName !== profile.gitName) {
    console.log(
      chalk.dim('  Repos where you ran "git-ssh use" keep their local identity — rerun it there.')
    );
  }
}
