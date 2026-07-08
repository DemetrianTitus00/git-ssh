import os from "os";
import path from "path";
import fs from "fs/promises";

import exec from "../utils/exec.js";

export async function generateSSHKey(
  email,
  keyName
) {
  const keyPath = path.join(
    os.homedir(),
    ".ssh",
    keyName
  );

  await exec(
    `ssh-keygen -t ed25519 -C "${email}" -f "${keyPath}" -N ""`
  );

  return keyPath;
}

export async function registerSSHKey(
  keyPath
) {
  try {
    await exec(
      `ssh-add "${keyPath}"`
    );
  } catch {
    await exec(
      'eval "$(ssh-agent -s)" && ssh-add "' +
        keyPath +
        '"'
    );
  }
}

export async function getPublicKey(
  keyPath
) {
  return fs.readFile(
    `${keyPath}.pub`,
    "utf8"
  );
}