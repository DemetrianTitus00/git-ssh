import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import { verifyConnection } from "../services/ssh.js";

async function testOne(profile) {
  const result = await verifyConnection(profile.alias);
  if (result.ok) {
    console.log(chalk.green(`✓ ${profile.name}: authenticated with ${profile.hostname}`));
  } else {
    console.log(chalk.red(`✗ ${profile.name}: authentication failed`));
    console.log(chalk.dim("  " + result.output.split("\n").join("\n  ")));
    process.exitCode = 1;
  }
}

export default async function testCommand(profileName) {
  const store = new ProfileStore();

  if (profileName) {
    const profile = await store.get(profileName);
    if (!profile) {
      console.log(chalk.red(`No profile named "${profileName}". See: git-ssh list`));
      process.exitCode = 1;
      return;
    }
    await testOne(profile);
    return;
  }

  const profiles = await store.list();
  if (profiles.length === 0) {
    console.log("No profiles yet. Create one with: git-ssh init");
    return;
  }

  for (const profile of profiles) {
    await testOne(profile);
  }
}
