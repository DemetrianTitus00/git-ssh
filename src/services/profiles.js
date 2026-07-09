import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import writeFileAtomic from "../utils/atomicWrite.js";

export function defaultStorePath() {
  return path.join(os.homedir(), ".config", "git-ssh", "profiles.json");
}

const PROFILE_NAME_RE = /^[a-z0-9][a-z0-9-]*$/;

export function isValidProfileName(name) {
  return PROFILE_NAME_RE.test(name);
}

/**
 * Name of the profile owning an SSH alias, or null. Aliases derive from
 * the host's first DNS label, so distinct hosts (github.com and
 * github.company.com) can collide on the same alias — a collision would
 * silently overwrite the other profile's SSH config block.
 * Pure, exported for tests.
 */
export function findAliasOwner(profiles, alias) {
  for (const profile of Object.values(profiles)) {
    if (profile.alias === alias) return profile.name;
  }
  return null;
}

/**
 * Name of the profile bound to exactly this normalized directory, or
 * null. Binding the same directory twice would silently repoint the
 * includeIf and leave the other profile's directory field stale.
 * Pure, exported for tests.
 */
export function findDirectoryOwner(
  profiles,
  normalizedDir,
  caseInsensitive = process.platform === "win32" || process.platform === "darwin"
) {
  const fold = (s) => (caseInsensitive ? s.toLowerCase() : s);
  // profiles.json is hand-editable — normalize the stored side too.
  const norm = (s) => {
    let d = s.replace(/\\/g, "/");
    if (!d.endsWith("/")) d += "/";
    return d;
  };
  for (const profile of Object.values(profiles)) {
    if (profile.directory && fold(norm(profile.directory)) === fold(norm(normalizedDir))) {
      return profile.name;
    }
  }
  return null;
}

/**
 * The profile whose bound directory contains cwd, or null. The most
 * specific (longest) binding wins when bindings nest. Bound directories
 * are stored normalized (forward slashes, trailing slash); cwd gets the
 * same treatment here. Case sensitivity follows the filesystem — pass
 * caseInsensitive=true on win32/darwin. Pure, exported for tests.
 */
export function profileForDirectory(
  profiles,
  cwd,
  caseInsensitive = process.platform === "win32" || process.platform === "darwin"
) {
  let dir = cwd.replace(/\\/g, "/");
  if (!dir.endsWith("/")) dir += "/";
  const fold = (s) => (caseInsensitive ? s.toLowerCase() : s);

  let best = null;
  for (const profile of Object.values(profiles)) {
    if (!profile.directory) continue;
    // Tool-written bindings end with "/", but profiles.json is hand-
    // editable — without this, "C:/work" would match C:/workshop.
    let bound = profile.directory.replace(/\\/g, "/");
    if (!bound.endsWith("/")) bound += "/";
    if (!fold(dir).startsWith(fold(bound))) continue;
    if (!best || profile.directory.length > best.directory.length) best = profile;
  }
  return best;
}

/**
 * Profile store — a JSON file mapping profile names to:
 * { name, host, hostname, alias, keyPath, gitName, gitEmail,
 *   gitconfigPath, directory, settingsUrl, createdAt }
 */
export class ProfileStore {
  constructor(storePath = defaultStorePath()) {
    this.storePath = storePath;
  }

  async load() {
    try {
      const raw = await fs.readFile(this.storePath, "utf8");
      return JSON.parse(raw);
    } catch (err) {
      if (err.code === "ENOENT") return {};
      throw new Error(
        `Profile store at ${this.storePath} is unreadable: ${err.message}`
      );
    }
  }

  async save(profiles) {
    await fs.mkdir(path.dirname(this.storePath), { recursive: true });
    await writeFileAtomic(
      this.storePath,
      JSON.stringify(profiles, null, 2) + "\n",
      "utf8"
    );
  }

  async get(name) {
    const profiles = await this.load();
    return profiles[name];
  }

  async list() {
    const profiles = await this.load();
    return Object.values(profiles).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }

  async add(profile) {
    const profiles = await this.load();
    profiles[profile.name] = profile;
    await this.save(profiles);
  }

  async remove(name) {
    const profiles = await this.load();
    const existed = name in profiles;
    delete profiles[name];
    await this.save(profiles);
    return existed;
  }
}
