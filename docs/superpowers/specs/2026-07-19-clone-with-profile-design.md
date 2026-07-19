# Design: `git-ssh clone` — clone with a selected profile

**Date:** 2026-07-19
**Status:** Approved

## Purpose

Cloning with the right key today requires knowing the profile's SSH alias
(`git clone git@github-work:acme/api.git`) or being inside a bound
directory. `git-ssh clone` removes that friction: paste any URL for the
repo — SSH or https — pick a profile, and get a clone whose remote uses
the profile's key and whose local git identity is already correct.

## CLI surface

```
git-ssh clone <url> [dir] [--profile <name>] [-- <git clone args...>]
```

- `<url>` — accepted forms:
  - `git@<host>:owner/repo.git` (scp-style SSH)
  - `ssh://git@<host>/owner/repo.git`
  - `https://<host>/owner/repo` or `https://<host>/owner/repo.git`
- `[dir]` — optional target directory, passed to `git clone` verbatim.
- `--profile <name>` — skip the picker; errors if the profile's hostname
  does not match the URL's host.
- `-- <args...>` — everything after `--` is handed to `git clone`
  untouched (`--branch`, `--depth`, …).

## Flow

1. **Parse the URL.** New pure function `parseRepoUrl(url)` in
   `src/services/git.js` returning `{ hostname, repoPath }` or `null`.
   Hostname matching is case-insensitive. Unrecognized input (including
   http://, file paths, URLs with no repo path) produces a clear error
   and exit 1.
2. **Select the profile.**
   - With `--profile`: resolve via `requireProfile`; error if
     `profile.hostname` ≠ parsed hostname (case-insensitive).
   - Without: candidates are profiles whose `hostname` matches the URL's
     host.
     - 0 candidates → error suggesting `git-ssh init`, exit 1.
     - Otherwise → interactive `select` prompt listing candidates
       (name + git identity), pre-selecting the profile whose bound
       directory contains the resolved clone destination
       (`profileForDirectory` against the target path), falling back to
       the first candidate. A single candidate still shows the prompt as
       confirmation.
3. **Rewrite the URL** to the alias form `git@<alias>:owner/repo.git`
   (or `ssh://git@<alias>/...` for ssh:// input). https input is rebuilt
   from the parsed parts into the scp-style alias form.
4. **Clone.** Run `git clone <rewritten> [dir] <passthrough>` with stdio
   inherited so git's progress output streams live. Non-zero exit →
   propagate git's message, exit 1. No cleanup needed — git removes its
   own partial clone directory.
5. **Set identity.** In the new repo directory, set local
   `user.name`/`user.email` from the profile (extend `setIdentity` to
   accept a `cwd`). Always done, even inside bound directories —
   harmless redundancy there, a guarantee everywhere else.
6. **Report.** Print the profile used, the identity now active in the
   repo, and the aliased remote URL.

## Error handling

- URL parse failure, no matching profile, or profile/host mismatch: red
  error to stderr, exit 1, nothing executed.
- `git clone` failure: git's own stderr is already on screen; exit 1.
- Identity-set failure after a successful clone: keep the clone, print
  the exact `git config` commands to run manually, exit 1. Never delete
  a good clone.
- Ctrl+C in the picker: handled by the existing `ExitPromptError`
  handler in `src/index.js` (exit 130).

## Components

| Piece | Location | Nature |
|---|---|---|
| `parseRepoUrl(url)` | `src/services/git.js` | pure, tested |
| Candidate filter + pre-selection | `src/commands/clone.js` (pure helpers exported for tests) | pure, tested |
| `cloneCommand` | `src/commands/clone.js` | orchestration |
| `setIdentity(scope, name, email, cwd?)` | `src/services/git.js` | small extension |
| Command registration | `src/index.js` | wiring |

## Testing

`node --test` unit tests, mirroring the existing style for pure helpers:

- `parseRepoUrl`: all three URL forms, `.git` suffix optional on https,
  case-insensitive hosts, ssh:// with port (rejected — ports aren't
  carried by alias Host blocks, same rule as `rewriteRemoteUrl`),
  invalid inputs → null.
- Candidate filtering: hostname match, zero/one/many cases.
- Pre-selection: bound-directory containment picks the right default.

No integration test for the actual `git clone` network call.

## Out of scope

- `owner/repo` shorthand expansion.
- Rewriting remotes of already-cloned repos (that's `git-ssh use`).
- http:// (non-TLS) URLs.
