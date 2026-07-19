#!/usr/bin/env node

import { Command } from "commander";

import initCommand from "./commands/init.js";
import listCommand from "./commands/list.js";
import useCommand from "./commands/use.js";
import editCommand from "./commands/edit.js";
import testCommand from "./commands/test.js";
import removeCommand from "./commands/remove.js";
import cloneCommand, { splitDashDash } from "./commands/clone.js";

const program = new Command();

// commander folds operands after "--" into positional args ([dir] would
// swallow "--depth"), so the split happens before it ever parses. Other
// commands take no passthrough; args after "--" are dropped for them.
const { argv: ownArgv, passthrough } = splitDashDash(process.argv);

program
  .name("git-ssh")
  .description("Multi-identity Git + SSH profile manager")
  .version("2.2.0");

program
  .command("init")
  .description("Create a profile: git identity, SSH key, host alias")
  .option("--name <name>", "profile name")
  .option("--git-name <name>", "git user.name (defaults to your global git config)")
  .option("--email <email>", "git user.email")
  .option("--host <host>", "github.com, gitlab.com, bitbucket.org or a custom hostname")
  .option("--key-type <type>", "key algorithm: ed25519 (default), rsa, ecdsa, ed25519-sk, ecdsa-sk")
  .option("--key-bits <n>", "RSA key size (4096, 3072, 2048) or ECDSA curve (384, 521, 256)")
  .option("--dir <directory>", "directory to bind to the profile")
  .option("--reuse-key", "adopt an existing key at the derived path instead of failing")
  .option("--make-default", "also set the identity as the global git default")
  .option("--test", "verify SSH connectivity after setup")
  .addHelpText(
    "after",
    "\nWith --name, --email and --host all given, init runs without prompting;\na failed --test handshake then exits 1 (the profile is still created)."
  )
  .action(initCommand);

program
  .command("list")
  .description("List configured profiles")
  .action(listCommand);

program
  .command("use <profile>")
  .description("Apply a profile's identity to the current repository")
  .action(useCommand);

program
  .command("edit <profile>")
  .description("Update a profile's git identity or directory binding")
  .action(editCommand);

program
  .command("test [profile]")
  .description("Verify SSH connectivity for one or all profiles")
  .action(testCommand);

program
  .command("remove <profile>")
  .description("Remove a profile and its SSH config entry")
  .action(removeCommand);

program
  .command("clone <url> [dir]")
  .description("Clone a repository using a profile's key, then set its identity")
  .option("--profile <name>", "profile to use (skips the picker)")
  .addHelpText(
    "after",
    "\nEverything after -- is passed to git clone:\n  git-ssh clone https://github.com/acme/api.git -- --depth 1"
  )
  .action((url, dir, opts) => cloneCommand(url, dir, opts, passthrough));

program.parseAsync(ownArgv).catch((err) => {
  if (err?.name === "ExitPromptError") process.exit(130); // Ctrl+C in a prompt
  console.error(err.message || err);
  process.exit(1);
});
