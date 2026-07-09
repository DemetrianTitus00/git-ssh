import fs from "node:fs/promises";

/**
 * Write via temp file + rename so readers never observe a truncated
 * file — a crash mid-write must not eat ~/.ssh/config or the profile
 * store. rename replaces the target atomically on POSIX and Windows.
 */
let seq = 0;

export default async function writeFileAtomic(filePath, content, options) {
  const tmpPath = `${filePath}.${process.pid}.${seq++}.tmp`;
  await fs.writeFile(tmpPath, content, options);
  try {
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true });
    throw err;
  }
}
