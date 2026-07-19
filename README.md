# Git SSH

A multi-identity Git + SSH profile manager. Create named profiles — `personal`, `work`, `client-x` — each with its own git identity, SSH key and host alias, and bind them to directories so every repo automatically commits with the right email and authenticates with the right key.

## Why

One GitHub account is easy. A personal account *and* a work GitLab *and* a client's Bitbucket is where people push commits with the wrong email using the wrong key. Git SSH manages the whole identity, not just the key:

- **Profiles** — each one bundles a git name/email, an ed25519 key and an SSH host alias
- **Directory binding** — via git `includeIf`, repos under `~/work/` use your work identity automatically; a `url.insteadOf` rewrite means plain `git@github.com:...` URLs transparently use the right key there too
- **Safe by construction** — no shell interpolation, never overwrites existing keys, SSH config edits are parsed upserts (no duplicate blocks)
- **Verified** — every profile can be checked with a real `ssh -T` handshake

## Prerequisites

- Node.js 18 or later
- Git
- OpenSSH (`ssh`, `ssh-keygen`; `ssh-add` optional)

## Install

```bash
npm install
npm link   # exposes the git-ssh command
```

If `git-ssh` is not recognized after linking — or your machine blocks PATH
changes — see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Usage

### Create a profile

```bash
git-ssh init
```

Walks you through: profile name, git identity (defaults pulled from your current git config), host (GitHub / GitLab / Bitbucket / custom hostname). It then generates a key (or reuses an existing one with your consent), optionally passphrase-protected, writes the SSH config alias, optionally binds a directory, prints your public key with the host's settings URL, and offers to verify the connection. If setup fails partway, everything already written is rolled back.

For scripts (dotfile bootstrap), pass `--name`, `--email` and `--host` and init runs without prompting; `--dir`, `--git-name`, `--key-type`, `--key-bits`, `--reuse-key`, `--make-default` and `--test` opt in to the rest:

```bash
git-ssh init --name work --email you@company.com --host github.com --dir ~/work
```

**Flags:**
- `--key-type <type>` — Key algorithm: `ed25519` (default), `rsa`, `ecdsa`, `ed25519-sk`, or `ecdsa-sk`.
- `--key-bits <n>` — RSA key size (4096, 3072, 2048) or ECDSA curve (384, 521, 256).

### Key types

`init` generates an ed25519 key by default. Accounts that mandate a
specific algorithm (common in corporate environments) can pick another
type interactively or via flags:

| Type         | Parameter (`--key-bits`)          | Notes                              |
| ------------ | --------------------------------- | ---------------------------------- |
| `ed25519`    | —                                 | default                            |
| `rsa`        | 4096 (default), 3072, 2048        | classic corporate requirement      |
| `ecdsa`      | 384 (default), 521, 256           | NIST curves                        |
| `ed25519-sk` | —                                 | hardware security key (FIDO touch) |
| `ecdsa-sk`   | —                                 | hardware security key (FIDO touch) |

```bash
git-ssh init --name work --email me@corp.com --host github.com --key-type rsa --key-bits 4096
```

Hardware-backed `-sk` types need the security key plugged in (and touched)
during generation, and OpenSSH 8.2 or newer.

### Day to day

```bash
git-ssh list             # show all profiles; marks the one bound to the current directory
git-ssh use work         # apply a profile to the current repo (identity + offer to rewrite remotes)
git-ssh clone <url>      # clone with a chosen profile's key and identity
git-ssh edit work        # change the git identity or directory binding
git-ssh test [profile]   # verify SSH connectivity (all profiles if omitted)
git-ssh remove work      # tear down a profile (key deletion asks separately)
```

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

## How it works

| Piece | Location |
|---|---|
| Profile registry | `~/.config/git-ssh/profiles.json` |
| Per-profile git identity | `~/.config/git-ssh/gitconfig-<profile>` |
| Directory binding | `includeIf "gitdir:..."` entries in your global gitconfig |
| SSH aliases | `Host <host>-<profile>` blocks in `~/.ssh/config` |
| Keys | `~/.ssh/id_ed25519_<host>_<profile>` |

Everything it writes is plain text in standard locations — you can inspect or hand-edit all of it, and `git-ssh remove` cleans up exactly what `init` created.

## Development

```bash
npm test
```

## Platform notes

Works on Windows, macOS and Linux. If `ssh-add` fails (agent not running), setup still succeeds — the SSH config pins the key via `IdentityFile` — and the tool prints the platform-appropriate command to start the agent.
