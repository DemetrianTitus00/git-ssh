import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";

export default async function listCommand() {
  const profiles = await new ProfileStore().list();

  if (profiles.length === 0) {
    console.log("No profiles yet. Create one with: git-ssh init");
    return;
  }

  for (const p of profiles) {
    console.log(chalk.bold(p.name));
    console.log(`  ${p.gitName} <${p.gitEmail}>`);
    console.log(`  host   ${p.hostname}  (clone via git@${p.alias}:)`);
    console.log(`  key    ${p.keyPath}`);
    if (p.directory) console.log(`  bound  ${p.directory}`);
    console.log();
  }
}
