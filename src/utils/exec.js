import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Run a command without a shell. Arguments are passed as an array so
 * user-supplied values (names, emails, paths) can never be interpreted
 * as shell syntax.
 */
export default function exec(command, args = [], options = {}) {
  return execFileAsync(command, args, options);
}

/**
 * Same no-shell rule, but with inherited stdio so the child's output
 * streams live (git clone progress bars). Resolves with the exit code —
 * a non-zero exit is a result, not an exception, because the child has
 * already printed its own error. Rejects only when the command cannot
 * be spawned at all.
 */
export function execLive(command, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.once("error", reject);
    // Killed by a signal (code null) is still a failure for our callers.
    child.once("close", (code) => resolve(code ?? 1));
  });
}
