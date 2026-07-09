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
  .version("2.0.0");

program
  .command("init")
  .description("Create a profile: git identity, SSH key, host alias")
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
