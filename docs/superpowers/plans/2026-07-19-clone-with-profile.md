# `git-ssh clone` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `git-ssh clone <url> [dir] [--profile <name>] [-- <git clone args>]` command that clones any SSH or https git URL through a selected profile's SSH alias and sets the profile's git identity in the new repo.

**Architecture:** A new `src/commands/clone.js` orchestrates existing services: a new pure `parseRepoUrl` in `src/services/git.js` recognizes the three URL forms; pure helpers in `clone.js` filter candidate profiles by hostname, resolve the clone destination, and build the aliased clone URL; a new `execLive` util streams `git clone` output live. Spec: `docs/superpowers/specs/2026-07-19-clone-with-profile-design.md`.

**Tech Stack:** Node.js ≥18 ESM, commander ^12, @inquirer/prompts, chalk, `node --test` + `node:assert/strict`.

## Global Constraints

- Work happens on branch `feat/clone-with-profile`; merge to `main` only in the final task.
- Commits must be authored as `Demetrian Titus <298671276+DemetrianTitus00@users.noreply.github.com>` — already set as repo-local `user.name`/`user.email`; never override it. Commit messages carry no Co-Authored-By or AI trailers (repo convention).
- No tracked file may contain absolute local paths or the client/employer names scrubbed from history (see the repo owner's notes); use repo-relative paths in docs.
- No new npm dependencies.
- Never invoke a shell: child processes get argument arrays (`execFile`/`spawn`), exactly like the existing `src/utils/exec.js`.
- Pure functions are exported and unit-tested; command orchestration is thin and untested (existing codebase pattern).
- All tests run with `npm test` (which runs `node --test`) from the repo root.
- Comment style: sentence-case comments explaining *why*, only where the code can't say it (match `src/services/git.js`).

---

### Task 1: `parseRepoUrl` service helper

**Files:**
- Modify: `src/services/git.js` (add function after `rewriteRemoteForProfile`, around line 88)
- Create: `test/parseRepoUrl.test.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: `parseRepoUrl(url: string) -> { hostname: string, repoPath: string } | null` exported from `src/services/git.js`. `repoPath` has no trailing `.git` or `/`. Task 4 and Task 5 rely on this exact shape.

- [ ] **Step 1: Confirm you are on the feature branch**

Run: `git branch --show-current`
Expected: `feat/clone-with-profile` (create it from `main` with `git switch -c feat/clone-with-profile` if missing).

- [ ] **Step 2: Write the failing test**

Create `test/parseRepoUrl.test.js`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseRepoUrl } from "../src/services/git.js";

test("parses scp-style SSH URLs", () => {
  assert.deepEqual(parseRepoUrl("git@github.com:acme/api.git"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
  // .git suffix is optional
  assert.deepEqual(parseRepoUrl("git@github.com:acme/api"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
});

test("parses ssh:// URLs, including nested group paths", () => {
  assert.deepEqual(parseRepoUrl("ssh://git@gitlab.com/group/sub/repo.git"), {
    hostname: "gitlab.com",
    repoPath: "group/sub/repo"
  });
});

test("parses https URLs with optional .git and trailing slash", () => {
  assert.deepEqual(parseRepoUrl("https://github.com/acme/api"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
  assert.deepEqual(parseRepoUrl("https://github.com/acme/api.git"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
  assert.deepEqual(parseRepoUrl("https://github.com/acme/api/"), {
    hostname: "github.com",
    repoPath: "acme/api"
  });
});

test("scheme is case-insensitive; hostname case is preserved for the caller", () => {
  assert.deepEqual(parseRepoUrl("HTTPS://GitHub.com/acme/api"), {
    hostname: "GitHub.com",
    repoPath: "acme/api"
  });
});

test("rejects everything else", () => {
  const cases = [
    "http://github.com/acme/api", // non-TLS is out of scope
    "ssh://git@github.com:2222/acme/api.git", // port not carried by alias Host blocks
    "https://github.com:8443/acme/api", // same rule for https ports
    "git@github.com", // no repo path
    "https://github.com", // no repo path
    "https://github.com/", // empty repo path
    "git@github.com:.git", // path is only the suffix
    "https://github.com/acme/api?ref=main", // query strings are not repo paths
    "/home/me/repos/api", // local path
    "github.com/acme/api" // bare host/path, no scheme
  ];
  for (const url of cases) {
    assert.equal(parseRepoUrl(url), null, url);
  }
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `node --test test/parseRepoUrl.test.js`
Expected: FAIL — `parseRepoUrl` is not exported (SyntaxError on the named import).

- [ ] **Step 4: Implement `parseRepoUrl`**

In `src/services/git.js`, directly after `rewriteRemoteForProfile` (after its closing brace, around line 87), add:

```js
/**
 * Parse a clone URL into { hostname, repoPath } — repoPath without a
 * trailing .git or / — or null when it isn't a recognized git URL.
 * Recognized forms: git@host:path, ssh://git@host/path, https://host/path.
 * Explicit ports are rejected: an alias Host block doesn't carry them
 * (same rule as rewriteRemoteUrl). Pure, exported for tests.
 */
export function parseRepoUrl(url) {
  const m =
    /^git@([^:/@\s]+):(.+)$/i.exec(url) ??
    /^ssh:\/\/git@([^:/@\s]+)\/(.+)$/i.exec(url) ??
    /^https:\/\/([^:/@\s]+)\/(.+)$/i.exec(url);
  if (!m) return null;
  const repoPath = m[2].replace(/\/+$/, "").replace(/\.git$/i, "");
  if (repoPath === "" || /[?#]/.test(repoPath)) return null;
  return { hostname: m[1], repoPath };
}
```

Note the hostname class `[^:/@\s]+`: a `:` in the authority (an explicit port) makes the whole regex fail, which is the rejection the tests demand.

- [ ] **Step 5: Run the test to verify it passes**

Run: `node --test test/parseRepoUrl.test.js`
Expected: PASS (5 tests).

- [ ] **Step 6: Run the whole suite, then commit**

Run: `npm test`
Expected: all tests pass.

```bash
git add src/services/git.js test/parseRepoUrl.test.js
git commit -m "feat: parseRepoUrl recognizes scp, ssh:// and https clone URLs"
```

---

### Task 2: `execLive` util for streaming child processes

**Files:**
- Modify: `src/utils/exec.js`
- Create: `test/execLive.test.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: named export `execLive(command: string, args?: string[], options?: object) -> Promise<number>` from `src/utils/exec.js` — resolves with the child's exit code (stdio inherited), rejects only when the command cannot be spawned. Task 5 relies on it. The existing default export `exec` is untouched.

- [ ] **Step 1: Write the failing test**

Create `test/execLive.test.js`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";

import { execLive } from "../src/utils/exec.js";

// process.execPath is the running node binary — the one executable the
// test environment is guaranteed to have.
test("resolves with the child's exit code", async () => {
  assert.equal(await execLive(process.execPath, ["-e", "process.exit(0)"]), 0);
  assert.equal(await execLive(process.execPath, ["-e", "process.exit(3)"]), 3);
});

test("rejects when the command cannot be spawned", async () => {
  await assert.rejects(execLive("git-ssh-no-such-binary-xyz", []));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/execLive.test.js`
Expected: FAIL — `execLive` is not exported.

- [ ] **Step 3: Implement `execLive`**

Replace the full contents of `src/utils/exec.js` with:

```js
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/execLive.test.js`
Expected: PASS (2 tests).

- [ ] **Step 5: Run the whole suite, then commit**

Run: `npm test`
Expected: all tests pass.

```bash
git add src/utils/exec.js test/execLive.test.js
git commit -m "feat: execLive streams a child's stdio and reports its exit code"
```

---

### Task 3: `setIdentity` accepts a working directory

**Files:**
- Modify: `src/services/git.js:17-21` (the `setIdentity` function)
- Create: `test/setIdentity.test.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: `setIdentity(scope, name, email, cwd?)` — unchanged for existing callers (`src/commands/init.js`, `src/commands/use.js`, `src/commands/edit.js` pass three args); with `cwd` it targets that directory's repo. Task 5 relies on the 4-arg form.

- [ ] **Step 1: Write the failing test**

Create `test/setIdentity.test.js`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import exec from "../src/utils/exec.js";
import { setIdentity } from "../src/services/git.js";

// A real (temp) repo: git is a hard prerequisite of the tool, so tests
// may assume it, same as the ssh suite assumes OpenSSH conventions.
test("setIdentity writes the local identity of the repo at cwd", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-test-"));
  const elsewhere = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-cwd-"));
  const originalCwd = process.cwd();
  t.after(async () => {
    process.chdir(originalCwd);
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rm(elsewhere, { recursive: true, force: true });
  });
  await exec("git", ["init", "--quiet"], { cwd: dir });

  // Run from a non-repo directory: an implementation that ignores the
  // cwd argument then fails loudly ("not in a git repository") instead
  // of silently writing local config into whatever repo the test runner
  // happens to be inside — this project's own checkout.
  process.chdir(elsewhere);
  await setIdentity("local", "Test Name", "test@example.com", dir);

  const { stdout: name } = await exec("git", ["-C", dir, "config", "user.name"]);
  const { stdout: email } = await exec("git", ["-C", dir, "config", "user.email"]);
  assert.equal(name.trim(), "Test Name");
  assert.equal(email.trim(), "test@example.com");
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/setIdentity.test.js`
Expected: FAIL — the current `setIdentity` ignores the 4th argument and runs `git config --local` in the process's current directory, which the test has deliberately moved to a non-repo temp dir, so git errors with "not in a git repository". (The chdir is a safety measure: without it, the old implementation would write the test identity into this project's own repo-local config.)

- [ ] **Step 3: Extend `setIdentity`**

In `src/services/git.js`, replace the existing `setIdentity` (lines 17–21):

```js
export async function setIdentity(scope, name, email, cwd) {
  const flag = scope === "global" ? "--global" : "--local";
  const options = cwd ? { cwd } : {};
  await exec("git", ["config", flag, "user.name", name], options);
  await exec("git", ["config", flag, "user.email", email], options);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/setIdentity.test.js`
Expected: PASS.

- [ ] **Step 5: Run the whole suite, then commit**

Run: `npm test`
Expected: all tests pass (existing 3-arg callers are unaffected).

```bash
git add src/services/git.js test/setIdentity.test.js
git commit -m "feat: setIdentity can target a repo by directory"
```

---

### Task 4: Pure helpers for the clone command

**Files:**
- Create: `src/commands/clone.js` (helpers only in this task; the default-export command function is Task 5)
- Create: `test/clone.test.js`

**Interfaces:**
- Consumes: `profileForDirectory(profiles, cwd, caseInsensitive?)` from `src/services/profiles.js`; `rewriteRemoteUrl(url, hostname, alias)` from `src/services/git.js`; the `{ hostname, repoPath }` shape from Task 1.
- Produces (all named exports of `src/commands/clone.js`, all pure; Task 5 consumes every one):
  - `splitDashDash(argv: string[]) -> { argv: string[], passthrough: string[] }`
  - `matchingProfiles(profiles: object, hostname: string) -> profile[]` (name-sorted)
  - `cloneDestination(repoPath: string, dir: string|undefined, cwd: string) -> string` (absolute path)
  - `profileCloneUrl(url: string, parsed: {hostname,repoPath}, profile) -> string`
  - `defaultProfileName(candidates: profile[], destDir: string) -> string` (candidates must be non-empty)

- [ ] **Step 1: Write the failing tests**

Create `test/clone.test.js`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import {
  splitDashDash,
  matchingProfiles,
  cloneDestination,
  profileCloneUrl,
  defaultProfileName
} from "../src/commands/clone.js";

const WORK = {
  name: "work",
  alias: "github-work",
  hostname: "github.com",
  gitName: "Work Me",
  gitEmail: "me@work.example",
  directory: "/home/me/work/"
};
const PERSONAL = {
  name: "personal",
  alias: "github-personal",
  hostname: "github.com",
  gitName: "Me",
  gitEmail: "me@home.example",
  directory: null
};
const LAB = { name: "lab", alias: "gitlab-lab", hostname: "gitlab.com" };
const PROFILES = { work: WORK, personal: PERSONAL, lab: LAB };

test("splitDashDash separates git clone passthrough args", () => {
  assert.deepEqual(
    splitDashDash(["node", "git-ssh", "clone", "URL", "--", "--depth", "1"]),
    { argv: ["node", "git-ssh", "clone", "URL"], passthrough: ["--depth", "1"] }
  );
  // Only the first -- splits; later ones belong to git clone.
  assert.deepEqual(
    splitDashDash(["node", "git-ssh", "clone", "URL", "--", "--config", "a=--"]),
    { argv: ["node", "git-ssh", "clone", "URL"], passthrough: ["--config", "a=--"] }
  );
  assert.deepEqual(splitDashDash(["node", "git-ssh", "clone", "URL"]), {
    argv: ["node", "git-ssh", "clone", "URL"],
    passthrough: []
  });
});

test("matchingProfiles filters by hostname, case-insensitively, sorted by name", () => {
  assert.deepEqual(
    matchingProfiles(PROFILES, "GitHub.com").map((p) => p.name),
    ["personal", "work"]
  );
  assert.deepEqual(matchingProfiles(PROFILES, "bitbucket.org"), []);
});

test("cloneDestination resolves an explicit dir against cwd", () => {
  assert.equal(
    cloneDestination("acme/api", "svc", "/home/me"),
    path.resolve("/home/me", "svc")
  );
});

test("cloneDestination derives the directory from the repo name, like git", () => {
  assert.equal(
    cloneDestination("group/sub/repo", undefined, "/home/me"),
    path.resolve("/home/me", "repo")
  );
});

test("profileCloneUrl preserves the SSH form of the input", () => {
  const parsed = { hostname: "github.com", repoPath: "acme/api" };
  assert.equal(
    profileCloneUrl("git@github.com:acme/api.git", parsed, WORK),
    "git@github-work:acme/api.git"
  );
  assert.equal(
    profileCloneUrl("ssh://git@github.com/acme/api.git", parsed, WORK),
    "ssh://git@github-work/acme/api.git"
  );
});

test("profileCloneUrl converts https input to the scp alias form", () => {
  const parsed = { hostname: "github.com", repoPath: "acme/api" };
  assert.equal(
    profileCloneUrl("https://github.com/acme/api", parsed, WORK),
    "git@github-work:acme/api.git"
  );
});

test("defaultProfileName prefers the profile bound to the destination", () => {
  const candidates = matchingProfiles(PROFILES, "github.com");
  assert.equal(defaultProfileName(candidates, "/home/me/work/api"), "work");
});

test("defaultProfileName falls back to the first candidate", () => {
  const candidates = matchingProfiles(PROFILES, "github.com");
  assert.equal(defaultProfileName(candidates, "/somewhere/else"), "personal");
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test test/clone.test.js`
Expected: FAIL — `src/commands/clone.js` does not exist (ERR_MODULE_NOT_FOUND).

- [ ] **Step 3: Implement the helpers**

Create `src/commands/clone.js`:

```js
import path from "node:path";

import { profileForDirectory } from "../services/profiles.js";
import { rewriteRemoteUrl } from "../services/git.js";

/**
 * Split argv at the first "--": everything after it goes to git clone
 * untouched, everything before it belongs to git-ssh (and commander,
 * which would otherwise fold post--- operands into [dir]).
 * Pure, exported for tests.
 */
export function splitDashDash(argv) {
  const i = argv.indexOf("--");
  if (i === -1) return { argv, passthrough: [] };
  return { argv: argv.slice(0, i), passthrough: argv.slice(i + 1) };
}

/** Profiles whose hostname matches the URL's, sorted by name. Pure. */
export function matchingProfiles(profiles, hostname) {
  const host = hostname.toLowerCase();
  return Object.values(profiles)
    .filter((p) => p.hostname.toLowerCase() === host)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Where the clone will land: an explicit dir, or the repo's name —
 * the same default git clone itself uses. Pure, exported for tests.
 */
export function cloneDestination(repoPath, dir, cwd) {
  if (dir) return path.resolve(cwd, dir);
  return path.resolve(cwd, repoPath.split("/").filter(Boolean).pop());
}

/**
 * The URL git clone actually gets: SSH input keeps its form with the
 * host swapped for the alias; https input (no key involved) is rebuilt
 * as the scp-style alias form. Pure, exported for tests.
 */
export function profileCloneUrl(url, parsed, profile) {
  return (
    rewriteRemoteUrl(url, profile.hostname, profile.alias) ??
    `git@${profile.alias}:${parsed.repoPath}.git`
  );
}

/**
 * Picker pre-selection: the candidate bound to the destination
 * directory, else the first. Candidates must be non-empty.
 * Pure, exported for tests.
 */
export function defaultProfileName(candidates, destDir) {
  const byName = Object.fromEntries(candidates.map((p) => [p.name, p]));
  return (profileForDirectory(byName, destDir) ?? candidates[0]).name;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test test/clone.test.js`
Expected: PASS (8 tests).

- [ ] **Step 5: Run the whole suite, then commit**

Run: `npm test`
Expected: all tests pass.

```bash
git add src/commands/clone.js test/clone.test.js
git commit -m "feat: pure helpers for profile-aware cloning"
```

---

### Task 5: `cloneCommand` orchestration and CLI wiring

**Files:**
- Modify: `src/commands/clone.js` (add imports and the default export)
- Modify: `src/index.js` (register the command; strip `--` before commander parses)

**Interfaces:**
- Consumes: everything Tasks 1–4 produced, plus `ProfileStore` and `requireProfile` (existing).
- Produces: default export `cloneCommand(url, dir, opts, passthrough)`; the `git-ssh clone` CLI command.

- [ ] **Step 1: Add the command function**

In `src/commands/clone.js`, extend the imports at the top of the file to:

```js
import path from "node:path";

import { select } from "@inquirer/prompts";
import chalk from "chalk";

import { ProfileStore, profileForDirectory } from "../services/profiles.js";
import { parseRepoUrl, rewriteRemoteUrl, setIdentity } from "../services/git.js";
import { execLive } from "../utils/exec.js";
import { requireProfile } from "./_shared.js";
```

Then append the default export at the end of the file:

```js
export default async function cloneCommand(url, dir, opts = {}, passthrough = []) {
  const parsed = parseRepoUrl(url);
  if (!parsed) {
    console.error(
      chalk.red(
        `Unrecognized repository URL: ${url}\n` +
          "Expected git@host:owner/repo.git, ssh://git@host/owner/repo.git or https://host/owner/repo."
      )
    );
    process.exitCode = 1;
    return;
  }

  const store = new ProfileStore();
  const profiles = await store.load();
  const dest = cloneDestination(parsed.repoPath, dir, process.cwd());

  let profile;
  if (opts.profile) {
    profile = await requireProfile(store, opts.profile);
    if (!profile) return;
    if (profile.hostname.toLowerCase() !== parsed.hostname.toLowerCase()) {
      console.error(
        chalk.red(
          `Profile "${profile.name}" is for ${profile.hostname}, but the URL points at ${parsed.hostname}.`
        )
      );
      process.exitCode = 1;
      return;
    }
  } else {
    const candidates = matchingProfiles(profiles, parsed.hostname);
    if (candidates.length === 0) {
      console.error(
        chalk.red(`No profile for host ${parsed.hostname}. Create one with: git-ssh init`)
      );
      process.exitCode = 1;
      return;
    }
    // A single candidate still prompts — the picker doubles as the
    // "about to clone with this identity" confirmation.
    const name = await select({
      message: "Clone with profile",
      default: defaultProfileName(candidates, dest),
      choices: candidates.map((p) => ({
        value: p.name,
        name: `${p.name} — ${p.gitName} <${p.gitEmail}>`
      }))
    });
    profile = profiles[name];
  }

  const cloneUrl = profileCloneUrl(url, parsed, profile);
  const code = await execLive("git", [
    "clone",
    cloneUrl,
    ...(dir ? [dir] : []),
    ...passthrough
  ]);
  if (code !== 0) {
    // git already printed why; a partial clone dir is git's to clean up.
    process.exitCode = 1;
    return;
  }

  try {
    await setIdentity("local", profile.gitName, profile.gitEmail, dest);
  } catch (err) {
    console.error(
      chalk.red(
        `Cloned, but setting the identity failed: ${err.message}\n` +
          "Run manually:\n" +
          `  git -C "${dest}" config user.name "${profile.gitName}"\n` +
          `  git -C "${dest}" config user.email "${profile.gitEmail}"`
      )
    );
    process.exitCode = 1;
    return;
  }

  console.log(chalk.green(`✓ Cloned with profile "${profile.name}"`));
  console.log(chalk.green(`✓ Commits as ${profile.gitName} <${profile.gitEmail}>`));
  console.log(chalk.dim(`  Remote: ${cloneUrl}`));
}
```

Known accepted limitation (documented here, not code): with passthrough flags that change the destination name (e.g. `--bare` appending `.git`), `dest` can point at the wrong directory; the identity step then fails with the manual-fix message instead of guessing.

- [ ] **Step 2: Register the command in `src/index.js`**

Add the import (with the existing command imports):

```js
import cloneCommand, { splitDashDash } from "./commands/clone.js";
```

Immediately after `const program = new Command();`, add:

```js
// commander folds operands after "--" into positional args ([dir] would
// swallow "--depth"), so the split happens before it ever parses. Other
// commands take no passthrough; stripping "--" is harmless for them.
const { argv: ownArgv, passthrough } = splitDashDash(process.argv);
```

Register the command after the `use` command block:

```js
program
  .command("clone <url> [dir]")
  .description("Clone a repository using a profile's key, then set its identity")
  .option("--profile <name>", "profile to use (skips the picker)")
  .addHelpText(
    "after",
    "\nEverything after -- is passed to git clone:\n  git-ssh clone https://github.com/acme/api.git -- --depth 1"
  )
  .action((url, dir, opts) => cloneCommand(url, dir, opts, passthrough));
```

Change the final parse line from `program.parseAsync().catch(...)` to parse the stripped argv:

```js
program.parseAsync(ownArgv).catch((err) => {
  if (err?.name === "ExitPromptError") process.exit(130); // Ctrl+C in a prompt
  console.error(err.message || err);
  process.exit(1);
});
```

- [ ] **Step 3: Run the suite and smoke-test the CLI**

Run: `npm test`
Expected: all tests pass.

Run: `node src/index.js clone --help`
Expected: usage showing `clone <url> [dir]`, the `--profile` option, and the `--` help text.

Run: `node src/index.js clone not-a-url`
Expected: red "Unrecognized repository URL" message, exit code 1 (`echo $LASTEXITCODE` / `echo $?`).

Run: `node src/index.js clone git@nosuchhost.example:a/b.git`
Expected: red "No profile for host nosuchhost.example" message, exit code 1.

- [ ] **Step 4: Manual end-to-end check (requires one real profile)**

With an existing profile for a real host (see `git-ssh list`), in a scratch directory outside any bound dir:

Run: `node <repo>/src/index.js clone https://<host>/<owner>/<repo>.git -- --depth 1`
Expected: picker appears filtered to that host's profiles; clone streams progress; success lines show the profile, identity, and aliased remote. Verify:
`git -C <repo-dir> remote get-url origin` → `git@<alias>:<owner>/<repo>.git`
`git -C <repo-dir> config user.email` → the profile's email.

- [ ] **Step 5: Commit**

```bash
git add src/commands/clone.js src/index.js
git commit -m "feat: git-ssh clone — pick a profile, clone through its alias, set identity"
```

---

### Task 6: Documentation and version bump

**Files:**
- Modify: `README.md:81-94` (the "Cloning" section)
- Modify: `package.json:3` (version) and `src/index.js` (`.version(...)`)

**Interfaces:** none — docs only.

- [ ] **Step 1: Rewrite the Cloning section**

Replace the current "### Cloning" section (which only documents manual alias URLs) with:

````markdown
### Cloning

`git-ssh clone` clones through the right key and sets the identity in one step — paste any URL, SSH or https:

```bash
git-ssh clone https://github.com/acme/api.git             # picker, filtered to github profiles
git-ssh clone git@github.com:acme/api.git api --profile work
git-ssh clone https://github.com/acme/api.git -- --depth 1
```

The URL's host filters the profile list, and the profile bound to the target directory is pre-selected. `--profile` skips the picker (for scripts) and errors if its host doesn't match the URL. Everything after `--` goes to `git clone` untouched. The clone's remote uses the profile's SSH alias, and its local identity is set to the profile's, so it works outside bound directories too.

Cloning manually works as before — each profile has an SSH alias, e.g. `github-work`:

```bash
git clone git@github-work:acme/api.git
```

Inside a bound directory even plain URLs are rewritten automatically:

```bash
cd ~/work
git clone git@github.com:acme/api.git   # uses the work key and email anyway
```
````

Also add one line to the "Day to day" command list (after `git-ssh use work`):

```
git-ssh clone <url>      # clone with a chosen profile's key and identity
```

- [ ] **Step 2: Bump the version**

- `package.json`: `"version": "2.1.0"` → `"version": "2.2.0"`
- `src/index.js`: `.version("2.1.0")` → `.version("2.2.0")`

- [ ] **Step 3: Verify and commit**

Run: `npm test`
Expected: all tests pass.

Run: `node src/index.js --version`
Expected: `2.2.0`

```bash
git add README.md package.json src/index.js
git commit -m "docs: document git-ssh clone; bump to 2.2.0"
```

---

### Task 7: Merge to main

**Interfaces:** none.

- [ ] **Step 1: Final verification on the branch**

Run: `npm test`
Expected: all tests pass.

Run: `git status --short`
Expected: clean tree.

- [ ] **Step 2: Merge (no fast-forward, to keep the feature boundary)**

Use the superpowers:finishing-a-development-branch skill if executing agentically; the direct route:

```bash
git switch main
git merge --no-ff feat/clone-with-profile -m "merge: clone-with-profile feature"
npm test
```

Expected: merge commit on main, suite green.

- [ ] **Step 3: Delete the branch**

```bash
git branch -d feat/clone-with-profile
```
