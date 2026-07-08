import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function defaultStorePath() {
  return path.join(os.homedir(), ".config", "git-ssh", "profiles.json");
}

const PROFILE_NAME_RE = /^[a-z0-9][a-z0-9-]*$/;

export function isValidProfileName(name) {
  return PROFILE_NAME_RE.test(name);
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
    await fs.writeFile(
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
