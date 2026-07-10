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

// A DNS hostname: dot-separated labels of letters, digits and hyphens.
// Rejecting everything else keeps the hostname from carrying a path
// separator (traversal in the derived key path), whitespace (which would
// split the ssh `Host` line into multiple patterns), or a newline
// (which would inject arbitrary directives into ssh/git config files).
const HOSTNAME_RE = /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*$/;

export function isValidHostname(hostname) {
  return HOSTNAME_RE.test(hostname);
}

/**
 * Resolve a host choice to host info. For custom hosts the hostname is
 * validated against a strict DNS charset before it reaches any sink.
 */
export function resolveHost(choice, customHostname) {
  if (KNOWN_HOSTS[choice]) return KNOWN_HOSTS[choice];

  const hostname = (customHostname || "").trim();
  if (!hostname) {
    throw new Error("A hostname is required for a custom host.");
  }
  if (!isValidHostname(hostname)) {
    throw new Error(`Invalid hostname: ${JSON.stringify(hostname)}`);
  }

  return {
    short: hostname.split(".")[0],
    hostname,
    settingsUrl: null
  };
}

/**
 * Interpret a --host flag value: a known host by name, anything else a
 * custom hostname. Pure, exported for tests.
 */
export function resolveHostFlag(rawValue) {
  const value = rawValue.toLowerCase(); // hostnames are case-insensitive
  if (KNOWN_HOSTS[value]) return { hostChoice: value, customHostname: undefined };
  if (!isValidHostname(value)) {
    throw new Error(`Invalid host: ${JSON.stringify(value)}`);
  }

  // A dotless value is a valid DNS label but in a script it is almost
  // always a typo for a known host — and would silently mint a custom
  // profile for a hostname like "github".
  if (!value.includes(".")) {
    const known = Object.values(KNOWN_HOSTS).find((h) => h.short === value);
    if (known) {
      throw new Error(`Invalid host: ${JSON.stringify(value)}. Did you mean ${known.hostname}?`);
    }
    throw new Error(
      `Invalid host: ${JSON.stringify(value)}. Pass the full hostname; for a single-label intranet host, run init interactively.`
    );
  }

  return { hostChoice: "custom", customHostname: value };
}

/** SSH config alias for a profile on a host, e.g. github-work. */
export function hostAlias(host, profileName) {
  return `${host.short}-${profileName}`;
}

/** Key file basename for a profile on a host, e.g. id_ed25519_github_work
 * or id_rsa4096_github_work. `tag` comes from keyTypes.fileTag(). */
export function keyName(host, profileName, tag = "ed25519") {
  return `id_${tag}_${host.short}_${profileName}`;
}
