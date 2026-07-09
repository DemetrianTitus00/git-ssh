import chalk from "chalk";

import { ProfileStore } from "../services/profiles.js";
import { verifyConnection } from "../services/ssh.js";
import { requireProfile } from "./_shared.js";

function report(profile, result) {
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
    const profile = await requireProfile(store, profileName);
    if (profile) report(profile, await verifyConnection(profile.alias));
    return;
  }

  const profiles = await store.list();
  if (profiles.length === 0) {
    console.log("No profiles yet. Create one with: git-ssh init");
    return;
  }

  // Handshakes are network-bound and independent — run them all at
  // once, then report in list order so the output stays stable.
  // (verifyConnection resolves on failure rather than rejecting, so
  // Promise.all cannot drop the other results.)
  const results = await Promise.all(
    profiles.map((profile) => verifyConnection(profile.alias))
  );
  profiles.forEach((profile, i) => report(profile, results[i]));
}
