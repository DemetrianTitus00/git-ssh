export const KNOWN_HOSTS = {
  "github.com": {
    short: "github",
    hostname: "github.com",
    settingsUrl: "https://github.com/settings/keys"
  },

  "gitlab.com": {
    short: "gitlab",
    hostname: "gitlab.com",
    settingsUrl: "https://gitlab.com/-/user_settings/ssh_keys"
  },

  "bitbucket.org": {
    short: "bitbucket",
    hostname: "bitbucket.org",
    settingsUrl: "https://bitbucket.org/account/settings/ssh-keys/"
  }
};

/**
 * Resolve a host choice to host info. For custom hosts the hostname is
 * whatever the user provided and there is no known settings URL.
 */
export function resolveHost(choice, customHostname) {
  if (KNOWN_HOSTS[choice]) return KNOWN_HOSTS[choice];

  const hostname = (customHostname || "").trim();
  if (!hostname) {
    throw new Error("A hostname is required for a custom host.");
  }

  return {
    short: hostname.split(".")[0],
    hostname,
    settingsUrl: null
  };
}

/** SSH config alias for a profile on a host, e.g. github-work. */
export function hostAlias(host, profileName) {
  return `${host.short}-${profileName}`;
}

/** Key file basename for a profile on a host, e.g. id_ed25519_github_work. */
export function keyName(host, profileName) {
  return `id_ed25519_${host.short}_${profileName}`;
}
