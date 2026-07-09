import fs from "node:fs/promises";
import path from "node:path";

import { sshDir, ensureSshDir } from "./ssh.js";
import { assertConfigSafe } from "../utils/validate.js";
import writeFileAtomic from "../utils/atomicWrite.js";

export function sshConfigPath() {
  return path.join(sshDir(), "config");
}

export function buildHostBlock(alias, hostname, keyPath) {
  assertConfigSafe({ alias, hostname, keyPath });
  return [
    `Host ${alias}`,
    `    HostName ${hostname}`,
    "    User git",
    `    IdentityFile "${keyPath}"`,
    "    IdentitiesOnly yes"
  ].join("\n");
}

const isHostLine = (line) => /^[ \t]*Host[ \t]+/i.test(line);

// A new SSH config stanza begins at a Host or Match keyword. Everything
// else (indented options, comments, blank lines) belongs to the stanza
// above it — so Match blocks are their own segments and never get
// swallowed into, or deleted with, a managed Host block.
const isBoundaryLine = (line) => /^[ \t]*(Host|Match)\b/i.test(line);

const hostLineMatches = (line, alias) =>
  line.replace(/^[ \t]*Host[ \t]+/i, "").trim().split(/\s+/).includes(alias);

/**
 * Split content into segments, each carrying its own line terminators, so
 * that segments.join("") reproduces the input exactly. The first segment
 * is any preamble; each following segment starts at a Host/Match line.
 * Pure, exported for tests.
 */
export function splitHostBlocks(content) {
  if (content === "") return [""];

  // Keep terminators: split captures them, then re-pair line + eol.
  const parts = content.split(/(\r\n|\n)/);
  const lines = [];
  for (let i = 0; i < parts.length; i += 2) {
    const text = parts[i];
    const eol = parts[i + 1] ?? "";
    if (text === "" && eol === "") continue; // trailing empty from split
    lines.push({ text, piece: text + eol });
  }

  const segments = [];
  let current = "";

  for (const line of lines) {
    if (isBoundaryLine(line.text) && current !== "") {
      segments.push(current);
      current = "";
    }
    current += line.piece;
  }
  segments.push(current);

  return segments;
}

const segmentIsAlias = (seg, alias) => {
  const firstLine = seg.split(/\r?\n/, 1)[0] || "";
  return isHostLine(firstLine) && hostLineMatches(firstLine, alias);
};

/** Replace the alias's block, or append one. Pure, exported for tests. */
export function upsertHostBlock(content, alias, block) {
  const segments = splitHostBlocks(content);
  let replaced = false;

  const next = segments.map((seg) => {
    if (segmentIsAlias(seg, alias)) {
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

/** Whether a block for the alias exists. Pure, exported for tests. */
export function hasHostBlock(content, alias) {
  return splitHostBlocks(content).some((seg) => segmentIsAlias(seg, alias));
}

/**
 * The alias's block text (without trailing blank lines), or null —
 * captured before an overwrite so a rollback can put it back.
 * Pure, exported for tests.
 */
export function getHostBlock(content, alias) {
  const seg = splitHostBlocks(content).find((s) => segmentIsAlias(s, alias));
  return seg === undefined ? null : seg.trimEnd();
}

/** Remove the alias's block if present. Pure, exported for tests. */
export function removeHostBlock(content, alias) {
  return splitHostBlocks(content)
    .filter((seg) => !segmentIsAlias(seg, alias))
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
  await writeFileAtomic(sshConfigPath(), content, { encoding: "utf8", mode: 0o600 });
}

/** Whether ~/.ssh/config already has a block for this alias. */
export async function aliasBlockExists(alias) {
  return hasHostBlock(await readConfig(), alias);
}

/** Read the alias's current block text from ~/.ssh/config, or null. */
export async function readHostBlock(alias) {
  return getHostBlock(await readConfig(), alias);
}

/** Put back a block captured with readHostBlock (rollback path). */
export async function restoreHostBlock(alias, block) {
  const content = await readConfig();
  await writeConfig(upsertHostBlock(content, alias, block));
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
