import fs from "node:fs/promises";
import path from "node:path";

import { input, select, confirm, password } from "@inquirer/prompts";
import chalk from "chalk";

import {
  KNOWN_HOSTS,
  resolveHost,
  resolveHostFlag,
  hostAlias,
  keyName,
  isValidHostname
} from "../services/hosts.js";
import {
  ProfileStore,
  isValidProfileName,
  findAliasOwner,
  findDirectoryOwner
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
  KEY_TYPES,
  resolveKeyTypeFlags,
  fileTag,
  keyTypeId
} from "../services/keyTypes.js";
import {
  saveHostBlock,
  deleteHostBlock,
  aliasBlockExists,
  readHostBlock,
  restoreHostBlock
} from "../services/sshConfig.js";
import {
  getGitConfigValue,
  setIdentity,
  restoreGlobalIdentity,
  writeProfileGitconfig,
  bindDirectory,
  unbindDirectory,
  normalizeGitDir
} from "../services/git.js";
import { Rollback } from "../utils/rollback.js";
import { validateGitName, validateGitEmail } from "./_shared.js";

export default async function initCommand(opts = {}) {
  const store = new ProfileStore();
  const existing = await store.load();

  // With --name, --email and --host all given, run without prompting:
  // optional steps default to off (no binding without --dir, no global
  // default without --make-default, no handshake without --test) and
  // anything that would need a confirmation becomes an error.
  const nonInteractive = Boolean(opts.name && opts.email && opts.host);

  const validateProfileName = (value) => {
    if (!isValidProfileName(value)) {
      return "Use lowercase letters, digits and dashes, starting with a letter or digit.";
    }
    if (existing[value]) return `Profile "${value}" already exists.`;
    return true;
  };

  for (const [flag, value, validate] of [
    ["--name", opts.name, validateProfileName],
    ["--git-name", opts.gitName, validateGitName],
    ["--email", opts.email, validateGitEmail],
    ["--dir", opts.dir, (v) => v.trim() !== "" || "Directory cannot be empty."]
  ]) {
    if (value === undefined) continue;
    const result = validate(value);
    if (result !== true) throw new Error(`${flag}: ${result}`);
  }
  if (opts.host !== undefined) resolveHostFlag(opts.host); // throws on invalid, before any prompt

  // Same eager pattern as --host: a bad --key-type/--key-bits combo
  // throws here, before any prompt runs or state is touched.
  const flaggedKey =
    opts.keyType !== undefined || opts.keyBits !== undefined
      ? resolveKeyTypeFlags(opts.keyType, opts.keyBits)
      : null;

  const profileName =
    opts.name ??
    (await input({
      message: "Profile name (e.g. personal, work)",
      validate: validateProfileName
    }));

  const configuredName = await getGitConfigValue("user.name");
  if (nonInteractive && opts.gitName === undefined && configuredName === null) {
    throw new Error("--git-name is required (no global git user.name to fall back on).");
  }
  const gitName =
    opts.gitName ??
    (nonInteractive
      ? configuredName
      : await input({
          message: "Git name",
          default: configuredName ?? undefined,
          validate: validateGitName
        }));

  const gitEmail =
    opts.email ??
    (await input({
      message: "Git email",
      default: (await getGitConfigValue("user.email")) ?? undefined,
      validate: validateGitEmail
    }));

  const { hostChoice, customHostname } = opts.host
    ? resolveHostFlag(opts.host)
    : {
        hostChoice: await select({
          message: "Git host",
          choices: [...Object.keys(KNOWN_HOSTS), "custom"].map((value) => ({ value }))
        }),
        customHostname: undefined
      };

  const resolvedCustomHostname =
    hostChoice === "custom" && customHostname === undefined
      ? await input({
          message: "Hostname (e.g. git.company.com)",
          validate: (value) => {
            if (value.trim() === "") return "Hostname cannot be empty.";
            return isValidHostname(value.trim()) || "Enter a valid hostname (letters, digits, dots and hyphens).";
          }
        })
      : customHostname;

  const host = resolveHost(hostChoice, resolvedCustomHostname);
  const alias = hostAlias(host, profileName);

  // The chosen type shapes the derived key filename, so it must be
  // resolved (flags, prompt, or default) before keyPath is computed.
  let keySel;
  if (flaggedKey) {
    keySel = flaggedKey;
  } else if (nonInteractive) {
    keySel = { type: "ed25519", param: undefined };
  } else {
    const type = await select({
      message: "Key type",
      default: "ed25519",
      choices: Object.entries(KEY_TYPES).map(([value, t]) => ({ value, name: t.label }))
    });
    const params = KEY_TYPES[type].params;
    const param = params
      ? await select({
          message: params.name,
          default: params.default,
          choices: params.choices.map((value) => ({ value }))
        })
      : undefined;
    keySel = { type, param };
  }

  const keyPath = path.join(sshDir(), keyName(host, profileName, fileTag(keySel.type, keySel.param)));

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
  // saveHostBlock would replace it, so ask first — and capture it, so a
  // rollback restores it instead of deleting it.
  let replacedBlock = null;
  if (await aliasBlockExists(alias)) {
    if (nonInteractive) {
      throw new Error(
        `~/.ssh/config already has a "Host ${alias}" block not managed by git-ssh. Rerun interactively to replace it.`
      );
    }
    const overwrite = await confirm({
      message: `~/.ssh/config already has a "Host ${alias}" block not managed by git-ssh. Replace it?`,
      default: false
    });
    if (!overwrite) {
      console.log(chalk.yellow("Aborted — pick a different profile name to get a different alias."));
      return;
    }
    replacedBlock = await readHostBlock(alias);
  }

  const keyPresent = await keyExists(keyPath);
  if (keyPresent) {
    const reuse =
      opts.reuseKey ??
      (nonInteractive
        ? false
        : await confirm({
            message: `A key already exists at ${keyPath}. Reuse it?`
          }));
    if (!reuse) {
      if (nonInteractive) {
        throw new Error(
          `A key already exists at ${keyPath}. Pass --reuse-key to adopt it, or pick a different profile name.`
        );
      }
      console.log(
        chalk.yellow(
          "Aborted — pick a different profile name, or move the existing key first."
        )
      );
      return;
    }
  }

  // Only for a key we are about to generate; a reused key already has
  // whatever protection it has. Non-interactive runs keep no passphrase
  // (a passphrase flag would leak into shell history).
  let passphrase = "";
  if (!keyPresent && !nonInteractive) {
    for (;;) {
      passphrase = await password({
        message: "Key passphrase (Enter for none)",
        mask: true
      });
      if (passphrase === "") break;
      const again = await password({ message: "Confirm passphrase", mask: true });
      if (again === passphrase) break;
      console.log(chalk.yellow("Passphrases do not match — try again."));
    }
  }

  const bindDir =
    opts.dir !== undefined ||
    (nonInteractive
      ? false
      : await confirm({
          message:
            "Bind a directory to this profile? (repos inside it automatically use this identity and key)"
        }));
  let directory = bindDir
    ? opts.dir ??
      (await input({
        message: "Directory to bind (e.g. C:\\work or ~/work)",
        validate: (value) => value.trim() !== "" || "Directory cannot be empty."
      }))
    : null;

  // Binding a directory another profile already owns would silently
  // repoint the includeIf and leave that profile's record stale.
  let stolenFrom = null;
  if (directory) {
    const dirOwner = findDirectoryOwner(existing, normalizeGitDir(directory));
    if (dirOwner) {
      if (nonInteractive) {
        throw new Error(
          `--dir: ${directory} is already bound to profile "${dirOwner}". Rebind it interactively.`
        );
      }
      const steal = await confirm({
        message: `That directory is currently bound to profile "${dirOwner}". Rebind it to "${profileName}"?`,
        default: false
      });
      if (steal) {
        stolenFrom = existing[dirOwner];
      } else {
        console.log(chalk.yellow(`! Keeping the binding with "${dirOwner}" — profile created without one.`));
        directory = null;
      }
    }
  }

  const makeDefault =
    opts.makeDefault ??
    (nonInteractive
      ? false
      : await confirm({
          message: "Also set this identity as your global git default?",
          default: false
        }));

  const testNow =
    opts.test ??
    (nonInteractive
      ? false
      : await confirm({
          message: `Test the connection now? (requires the key to be registered on ${host.hostname})`
        }));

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
    keyType: keyTypeId(keySel.type, keySel.param),
    gitName,
    gitEmail,
    settingsUrl: host.settingsUrl,
    reusedKey,
    createdAt: new Date().toISOString()
  };

  let agent;
  try {
    if (!reusedKey) {
      if (KEY_TYPES[keySel.type].hardware) {
        console.log(chalk.dim("Touch your security key when it blinks — generation will wait for it."));
      }
      await generateSSHKey(gitEmail, keyPath, passphrase, keySel.type, keySel.param);
      rollback.add(() => fs.rm(keyPath, { force: true }));
      rollback.add(() => fs.rm(`${keyPath}.pub`, { force: true }));
      console.log(chalk.green(`✓ Generated key ${keyPath}`));
    }

    await saveHostBlock(alias, host.hostname, keyPath);
    rollback.add(() =>
      replacedBlock ? restoreHostBlock(alias, replacedBlock) : deleteHostBlock(alias)
    );
    console.log(chalk.green(`✓ SSH config: Host ${alias} → ${host.hostname}`));

    profile.gitconfigPath = await writeProfileGitconfig(profile);
    rollback.add(() => fs.rm(profile.gitconfigPath, { force: true }));

    if (directory) {
      if (stolenFrom) {
        // includeIf subsection names are case-sensitive: the old
        // owner's key must be removed under its exact stored casing,
        // or it survives alongside the new one.
        await unbindDirectory(stolenFrom.directory);
        rollback.add(() => bindDirectory(stolenFrom.directory, stolenFrom.gitconfigPath));
      }
      profile.directory = await bindDirectory(directory, profile.gitconfigPath);
      rollback.add(() => unbindDirectory(profile.directory));
      if (stolenFrom) {
        await store.add({ ...stolenFrom, directory: undefined });
        rollback.add(() => store.add(stolenFrom));
        console.log(chalk.yellow(`! Profile "${stolenFrom.name}" no longer owns ${profile.directory}`));
      }
      console.log(chalk.green(`✓ Repos under ${profile.directory} now use "${profileName}"`));
    }

    if (makeDefault) {
      const prevName = await getGitConfigValue("user.name");
      const prevEmail = await getGitConfigValue("user.email");
      await setIdentity("global", gitName, gitEmail);
      rollback.add(() => restoreGlobalIdentity(prevName, prevEmail));
      console.log(chalk.green("✓ Global git identity updated"));
    }

    // ssh-add reads a passphrase from the terminal directly — that would
    // reopen prompting mid-apply. Leave passphrase-protected keys to the
    // user and just say how.
    agent =
      passphrase === ""
        ? await registerSSHKey(keyPath)
        : { added: false, hint: `The key has a passphrase — cache it with: ssh-add "${keyPath}"` };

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
      if (passphrase !== "" && !agent.added) {
        console.log(
          chalk.dim(
            "The check runs non-interactively, so a passphrase key must be in the agent first (ssh-add)."
          )
        );
      }
      console.log(chalk.dim(`Retry later with: git-ssh test ${profileName}`));
      // Scripts asked for the check explicitly — let them see it fail.
      // (The profile itself was created; only the handshake failed.)
      if (nonInteractive) process.exitCode = 1;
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
