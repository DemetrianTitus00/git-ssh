#!/usr/bin/env node

import { Command } from "commander";

import initCommand from "./commands/init.js";
import listCommand from "./commands/list.js";
import useCommand from "./commands/use.js";
import editCommand from "./commands/edit.js";
import testCommand from "./commands/test.js";
import removeCommand from "./commands/remove.js";

const program = new Command();

program
  .name("git-ssh")
  .description("Multi-identity Git + SSH profile manager")
  .version("2.1.0");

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

program.parseAsync().catch((err) => {
  if (err?.name === "ExitPromptError") process.exit(130); // Ctrl+C in a prompt
  console.error(err.message || err);
  process.exit(1);
});
