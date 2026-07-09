import fs from "node:fs/promises";
import path from "node:path";

import { input, select, confirm } from "@inquirer/prompts";
import chalk from "chalk";

import {
  KNOWN_HOSTS,
  resolveHost,
  hostAlias,
  keyName,
  isValidHostname
} from "../services/hosts.js";
import {
  ProfileStore,
  isValidProfileName,
  findAliasOwner
} from "../services/profiles.js";
import {
  sshDir,
  keyExists,
  generateSSHKey,
  registerSSHKey,
  getPublicKey,
  verifyConnection
} from "../services/ssh.js";
import {
  saveHostBlock,
  deleteHostBlock,
  aliasBlockExists
} from "../services/sshConfig.js";
import {
  getGitConfigValue,
  setIdentity,
  restoreGlobalIdentity,
  writeProfileGitconfig,
  bindDirectory,
  unbindDirectory
} from "../services/git.js";
import { Rollback } from "../utils/rollback.js";
import { hasControlChars } from "../utils/validate.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async function initCommand() {
  const store = new ProfileStore();
  const existing = await store.load();

  const profileName = await input({
    message: "Profile name (e.g. personal, work)",
    validate: (value) => {
      if (!isValidProfileName(value)) {
        return "Use lowercase letters, digits and dashes, starting with a letter or digit.";
      }
      if (existing[value]) return `Profile "${value}" already exists.`;
      return true;
    }
  });

  const gitName = await input({
    message: "Git name",
    default: (await getGitConfigValue("user.name")) ?? undefined,
    validate: (value) => {
      if (value.trim() === "") return "Name cannot be empty.";
      if (hasControlChars(value)) {
        return "Name cannot contain control characters or line breaks.";
      }
      return true;
    }
  });

  const gitEmail = await input({
    message: "Git email",
    default: (await getGitConfigValue("user.email")) ?? undefined,
    validate: (value) => EMAIL_RE.test(value) || "Enter a valid email address."
  });

  const hostChoice = await select({
    message: "Git host",
    choices: [...Object.keys(KNOWN_HOSTS), "custom"].map((value) => ({ value }))
  });

  const customHostname =
    hostChoice === "custom"
      ? await input({
          message: "Hostname (e.g. git.company.com)",
          validate: (value) => {
            if (value.trim() === "") return "Hostname cannot be empty.";
            return isValidHostname(value.trim()) || "Enter a valid hostname (letters, digits, dots and hyphens).";
          }
        })
      : undefined;

  const host = resolveHost(hostChoice, customHostname);
  const alias = hostAlias(host, profileName);
  const keyPath = path.join(sshDir(), keyName(host, profileName));

  // Aliases derive from the host's first DNS label, so different hosts
  // can produce the same alias — writing it would clobber the other
  // profile's SSH block.
  const aliasOwner = findAliasOwner(existing, alias);
  if (aliasOwner) {
    console.error(
      chalk.red(
        `SSH alias "${alias}" is already used by profile "${aliasOwner}". Pick a different profile name.`
      )
    );
    process.exitCode = 1;
    return;
  }

  // ---- Gather every decision before touching the system ----------------
  // All interactive prompts happen here. A Ctrl+C at any prompt aborts
  // before a single file is written, so the tool never leaves an orphaned
  // SSH host block, gitconfig or global includeIf that list/remove can't
  // see. Nothing below this line prompts; nothing above it mutates state.
  // A block for this alias that no profile owns is hand-written config;
  // saveHostBlock would replace it, so ask first.
  if (await aliasBlockExists(alias)) {
    const overwrite = await confirm({
      message: `~/.ssh/config already has a "Host ${alias}" block not managed by git-ssh. Replace it?`,
      default: false
    });
    if (!overwrite) {
      console.log(chalk.yellow("Aborted — pick a different profile name to get a different alias."));
      return;
    }
  }

  const keyPresent = await keyExists(keyPath);
  if (keyPresent) {
    const reuse = await confirm({
      message: `A key already exists at ${keyPath}. Reuse it?`
    });
    if (!reuse) {
      console.log(
        chalk.yellow(
          "Aborted — pick a different profile name, or move the existing key first."
        )
      );
      return;
    }
  }

  const bindDir = await confirm({
    message:
      "Bind a directory to this profile? (repos inside it automatically use this identity and key)"
  });
  const directory = bindDir
    ? await input({
        message: "Directory to bind (e.g. C:\\work or ~/work)",
        validate: (value) => value.trim() !== "" || "Directory cannot be empty."
      })
    : null;

  const makeDefault = await confirm({
    message: "Also set this identity as your global git default?",
    default: false
  });

  const testNow = await confirm({
    message: `Test the connection now? (requires the key to be registered on ${host.hostname})`
  });

  // ---- Apply: from here on we mutate the system, no more prompts --------
  // Every mutation registers its undo; a failure partway through unwinds
  // what was already written, so a crash can't leave an SSH block or
  // gitconfig that list/remove don't know about.
  const rollback = new Rollback();
  const reusedKey = keyPresent;
  const profile = {
    name: profileName,
    host: hostChoice,
    hostname: host.hostname,
    alias,
    keyPath,
    gitName,
    gitEmail,
    settingsUrl: host.settingsUrl,
    reusedKey,
    createdAt: new Date().toISOString()
  };

  let agent;
  try {
    if (!reusedKey) {
      await generateSSHKey(gitEmail, keyPath);
      rollback.add(() => fs.rm(keyPath, { force: true }));
      rollback.add(() => fs.rm(`${keyPath}.pub`, { force: true }));
      console.log(chalk.green(`✓ Generated key ${keyPath}`));
    }

    await saveHostBlock(alias, host.hostname, keyPath);
    rollback.add(() => deleteHostBlock(alias));
    console.log(chalk.green(`✓ SSH config: Host ${alias} → ${host.hostname}`));

    profile.gitconfigPath = await writeProfileGitconfig(profile);
    rollback.add(() => fs.rm(profile.gitconfigPath, { force: true }));

    if (directory) {
      profile.directory = await bindDirectory(directory, profile.gitconfigPath);
      rollback.add(() => unbindDirectory(profile.directory));
      console.log(chalk.green(`✓ Repos under ${profile.directory} now use "${profileName}"`));
    }

    if (makeDefault) {
      const prevName = await getGitConfigValue("user.name");
      const prevEmail = await getGitConfigValue("user.email");
      await setIdentity("global", gitName, gitEmail);
      rollback.add(() => restoreGlobalIdentity(prevName, prevEmail));
      console.log(chalk.green("✓ Global git identity updated"));
    }

    agent = await registerSSHKey(keyPath);

    await store.add(profile);
  } catch (err) {
    console.error(chalk.red("Setup failed — rolling back changes made so far."));
    await rollback.run();
    throw err;
  }

  if (!agent.added) {
    console.log(chalk.yellow(`! Key not added to ssh-agent. ${agent.hint}`));
    console.log(chalk.dim("  (Not blocking — the SSH config pins the key via IdentityFile.)"));
  }

  if (!reusedKey) {
    console.log(chalk.green("\nSSH Public Key:\n"));
    console.log(await getPublicKey(keyPath));
    if (profile.settingsUrl) {
      console.log(chalk.blue("Add your key here:"));
      console.log(profile.settingsUrl + "\n");
    } else {
      console.log(chalk.blue(`Add your key to your account settings on ${host.hostname}\n`));
    }
  }

  if (testNow) {
    const result = await verifyConnection(alias);
    if (result.ok) {
      console.log(chalk.green(`✓ Authenticated with ${host.hostname}`));
    } else {
      console.log(chalk.red(`✗ Authentication failed:`));
      console.log(chalk.dim(result.output));
      console.log(chalk.dim(`Retry later with: git-ssh test ${profileName}`));
    }
  }

  console.log(chalk.bold(`\nProfile "${profileName}" ready. Clone with:`));
  console.log(`  git clone git@${alias}:owner/repo.git`);
  if (profile.directory) {
    console.log(
      chalk.dim(
        `  (inside ${profile.directory} plain git@${host.hostname} URLs are rewritten automatically)`
      )
    );
  }
}
