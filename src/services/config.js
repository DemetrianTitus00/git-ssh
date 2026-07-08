import fs from "fs/promises";
import os from "os";
import path from "path";

export function getHostInfo(host) {
  const hosts = {
    "github.com": {
      alias: "github-personal",
      hostname: "github.com",
      keyName: "id_ed25519_github",
      settingsUrl:
        "https://github.com/settings/keys"
    },

    "gitlab.com": {
      alias: "gitlab-personal",
      hostname: "gitlab.com",
      keyName: "id_ed25519_gitlab",
      settingsUrl:
        "https://gitlab.com/-/user_settings/ssh_keys"
    },

    "bitbucket.org": {
      alias: "bitbucket-personal",
      hostname: "bitbucket.org",
      keyName: "id_ed25519_bitbucket",
      settingsUrl:
        "https://bitbucket.org/account/settings/ssh-keys/"
    }
  };

  return hosts[host];
}

export async function updateSSHConfig(
  alias,
  hostname,
  keyPath
) {
  const configFile = path.join(
    os.homedir(),
    ".ssh",
    "config"
  );

  const entry = `
Host ${alias}
    HostName ${hostname}
    User git
    IdentityFile ${keyPath}
    IdentitiesOnly yes
`;

  let content = "";

  try {
    content = await fs.readFile(
      configFile,
      "utf8"
    );
  } catch {}

  if (!content.includes(`Host ${alias}`)) {
    await fs.appendFile(
      configFile,
      "\n" + entry
    );
  }
}