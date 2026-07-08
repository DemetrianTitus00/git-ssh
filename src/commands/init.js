import inquirer from "inquirer";
import chalk from "chalk";

import {
  configureGit
} from "../services/git.js";

import {
  generateSSHKey,
  registerSSHKey,
  getPublicKey
} from "../services/ssh.js";

import {
  updateSSHConfig,
  getHostInfo
} from "../services/config.js";

export default async function () {
  const answers = await inquirer.prompt([
    {
      type: "list",
      name: "scope",
      message: "Configuration scope",
      choices: ["global", "local"]
    },

    {
      type: "input",
      name: "name",
      message: "Git name"
    },

    {
      type: "input",
      name: "email",
      message: "Git email"
    },

    {
      type: "list",
      name: "host",
      message: "Git host",
      choices: [
        "github.com",
        "gitlab.com",
        "bitbucket.org",
        "custom"
      ]
    }
  ]);

  await configureGit(
    answers.scope,
    answers.name,
    answers.email
  );

  const hostInfo = getHostInfo(answers.host);

  const keyPath = await generateSSHKey(
    answers.email,
    hostInfo.keyName
  );

  await registerSSHKey(keyPath);

  await updateSSHConfig(
    hostInfo.alias,
    hostInfo.hostname,
    keyPath
  );

  const publicKey = await getPublicKey(keyPath);

  console.log(
    chalk.green("\nSSH Public Key:\n")
  );

  console.log(publicKey);

  console.log(
    chalk.blue("\nAdd your key here:")
  );

  console.log(hostInfo.settingsUrl);
}