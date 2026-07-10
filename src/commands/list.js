import chalk from "chalk";

import { ProfileStore, profileForDirectory } from "../services/profiles.js";

export default async function listCommand() {
  const store = new ProfileStore();
  const profiles = await store.load();
  const sorted = Object.values(profiles).sort((a, b) => a.name.localeCompare(b.name));

  if (sorted.length === 0) {
    console.log("No profiles yet. Create one with: git-ssh init");
    return;
  }

  const active = profileForDirectory(profiles, process.cwd());

  for (const p of sorted) {
    const marker = active?.name === p.name ? chalk.green(" ← active here") : "";
    console.log(chalk.bold(p.name) + marker);
    console.log(`  ${p.gitName} <${p.gitEmail}>`);
    console.log(`  host   ${p.hostname}  (clone via git@${p.alias}:)`);
    console.log(`  key    ${p.keyPath}  (${p.keyType ?? "ed25519"})`);
    if (p.directory) console.log(`  bound  ${p.directory}`);
    console.log();
  }
}
