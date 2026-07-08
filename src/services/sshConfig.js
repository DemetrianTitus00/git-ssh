import fs from "node:fs/promises";
import path from "node:path";

import { sshDir, ensureSshDir } from "./ssh.js";

export function sshConfigPath() {
  return path.join(sshDir(), "config");
}

export function buildHostBlock(alias, hostname, keyPath) {
  return [
    `Host ${alias}`,
    `    HostName ${hostname}`,
    "    User git",
    `    IdentityFile ${keyPath}`,
    "    IdentitiesOnly yes"
  ].join("\n");
}

const isHostLine = (line) => /^\s*Host\s+/i.test(line);

const hostLineMatches = (line, alias) =>
  line.replace(/^\s*Host\s+/i, "").trim().split(/\s+/).includes(alias);

/**
 * Split SSH config content into segments: a leading preamble followed by
 * one segment per Host block. Pure, exported for tests.
 */
export function splitHostBlocks(content) {
  const lines = content.split(/\r?\n/);
  const segments = [];
  let current = [];

  for (const line of lines) {
    if (isHostLine(line)) {
      segments.push(current);
      current = [];
    }
    current.push(line);
  }
  segments.push(current);

  return segments.map((seg) => seg.join("\n"));
}

/** Replace the alias's block, or append one. Pure, exported for tests. */
export function upsertHostBlock(content, alias, block) {
  const segments = splitHostBlocks(content);
  let replaced = false;

  const next = segments.map((seg) => {
    const firstLine = seg.split(/\r?\n/).find((l) => l.trim() !== "") || "";
    if (isHostLine(firstLine) && hostLineMatches(firstLine, alias)) {
      replaced = true;
      return block + "\n";
    }
    return seg;
  });

  if (!replaced) {
    const base = content.trimEnd();
    return (base ? base + "\n\n" : "") + block + "\n";
  }

  return next.join("");
}

/** Remove the alias's block if present. Pure, exported for tests. */
export function removeHostBlock(content, alias) {
  const segments = splitHostBlocks(content);

  return segments
    .filter((seg) => {
      const firstLine = seg.split(/\r?\n/).find((l) => l.trim() !== "") || "";
      return !(isHostLine(firstLine) && hostLineMatches(firstLine, alias));
    })
    .join("");
}

async function readConfig() {
  try {
    return await fs.readFile(sshConfigPath(), "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return "";
    throw err;
  }
}

async function writeConfig(content) {
  await ensureSshDir();
  await fs.writeFile(sshConfigPath(), content, { encoding: "utf8", mode: 0o600 });
}

export async function saveHostBlock(alias, hostname, keyPath) {
  const content = await readConfig();
  const block = buildHostBlock(alias, hostname, keyPath);
  await writeConfig(upsertHostBlock(content, alias, block));
}

export async function deleteHostBlock(alias) {
  const content = await readConfig();
  await writeConfig(removeHostBlock(content, alias));
}
