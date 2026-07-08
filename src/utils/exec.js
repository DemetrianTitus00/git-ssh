import { execFile } from "node:child_process";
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
