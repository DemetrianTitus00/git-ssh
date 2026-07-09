import { input, select, confirm } from "@inquirer/prompts";
import chalk from "chalk";

import { ProfileStore, findDirectoryOwner } from "../services/profiles.js";
import {
  writeProfileGitconfig,
  bindDirectory,
  unbindDirectory,
  normalizeGitDir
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

  let binding = await select({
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

  // Taking over another profile's binding needs consent — it repoints
  // the includeIf and clears that profile's directory field. Declining
  // only skips the binding change; the identity edits still apply.
  let stolenFrom = null;
  if (newDirectory) {
    const all = await store.load();
    const dirOwner = findDirectoryOwner(all, normalizeGitDir(newDirectory));
    if (dirOwner && dirOwner !== profileName) {
      const steal = await confirm({
        message: `That directory is currently bound to profile "${dirOwner}". Rebind it to "${profileName}"?`,
        default: false
      });
      if (steal) {
        stolenFrom = all[dirOwner];
      } else {
        console.log(chalk.yellow(`! Keeping the binding with "${dirOwner}" — directory binding unchanged.`));
        binding = "keep";
      }
    }
  }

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
    if (stolenFrom) {
      // includeIf subsection names are case-sensitive — remove the old
      // owner's key under its exact stored casing.
      await unbindDirectory(stolenFrom.directory);
    }
    updated.directory = await bindDirectory(newDirectory, updated.gitconfigPath);
  }

  // Save the edited profile before clearing a stolen-from record, so at
  // every intermediate point the directory has an owner in the store.
  await store.add(updated);
  if (binding === "change" && stolenFrom) {
    await store.add({ ...stolenFrom, directory: undefined });
    console.log(chalk.yellow(`! Profile "${stolenFrom.name}" no longer owns ${updated.directory}`));
  }
  if (binding === "change") {
    console.log(chalk.green(`✓ Repos under ${updated.directory} now use "${profileName}"`));
  }
  console.log(chalk.green(`✓ Profile "${profileName}" updated`));

  if (gitEmail !== profile.gitEmail || gitName !== profile.gitName) {
    console.log(
      chalk.dim('  Repos where you ran "git-ssh use" keep their local identity — rerun it there.')
    );
  }
}
