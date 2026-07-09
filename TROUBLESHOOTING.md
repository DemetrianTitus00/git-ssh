# Troubleshooting

## `git-ssh` is not recognized after `npm link`

`npm link` installs launcher shims into npm's **global bin folder**. If the shell
you're testing in can't see that folder, the command is "not recognized" even
though the link succeeded. Work through the steps below in order.

### Step 1 — Find where npm put the shim

```bash
npm prefix -g
```

On a successful link that location contains the launchers:

| Platform | What you should see |
|---|---|
| Windows | `git-ssh`, `git-ssh.cmd` and `git-ssh.ps1` directly in the prefix folder (typically `C:\Users\<you>\AppData\Roaming\npm`) |
| macOS / Linux | a `git-ssh` symlink inside `<prefix>/bin` |

### Step 2 — Shim exists → it's a PATH problem

Check whether the folder from Step 1 is on the PATH of the shell where the
command fails:

```powershell
($env:Path -split ';') -match 'npm'     # Windows PowerShell
```

```bash
echo $PATH | tr ':' '\n' | grep npm     # macOS / Linux
```

If it's missing, add the `npm prefix -g` folder to your PATH and **open a new
terminal** — an already-open shell won't pick up the change. This is common
when Node was installed via nvm, a zip download, or without admin rights.

If PATH changes are blocked on your machine, see
[Locked-down environments](#locked-down-environments-path-changes-blocked) below.

### Step 3 — Shim missing → the link didn't take

Re-run `npm link` from the project root (the folder containing `package.json`)
and read its output for errors. Two classic causes:

- **nvm** — each Node version has its own global folder. A link created under
  Node 20 is invisible when the shell uses Node 18. `nvm current` must match
  the version you linked under.
- **Permissions** (macOS / Linux) — if the prefix is `/usr/local`, linking may
  need `sudo`; better, configure a user-writable prefix.

### Step 4 — Different error message = different problem

If PowerShell says *"running scripts is disabled on this system"* instead of
*"not recognized"*, that's the execution policy blocking `git-ssh.ps1`. Fix:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

or simply call `git-ssh.cmd` instead.

## Locked-down environments (PATH changes blocked)

Corporate policies that block environment-variable edits only block
*persistent* changes — none of the options below need admin rights.

### Option 1 — git alias (works in every shell, immune to execution policy)

Git aliases live in your user `.gitconfig`, which admin rules don't touch:

```bash
git config --global alias.ssh '!node /path/to/git-ssh/src/index.js'
```

Then use `git ssh list`, `git ssh init`, `git ssh test` — anywhere, in any
shell. On Windows, use forward slashes in the path.

### Option 2 — PowerShell profile function (restores the literal `git-ssh` command)

Your `$PROFILE` is a file in your own user folder — writing it needs no admin
rights and touches no environment variables:

```powershell
if (-not (Test-Path $PROFILE)) { New-Item -Force $PROFILE }
notepad $PROFILE
```

Add this line (adjust the path):

```powershell
function git-ssh { node "C:\path\to\git-ssh\src\index.js" @args }
```

Every new PowerShell session then has `git-ssh` as a real command.
Caveat: if a restrictive execution policy is also enforced, the profile won't
load — use Option 1 in that case.

### Option 3 — session-only PATH

Changing PATH *inside a running process* is just process memory; policies
can't block it:

```powershell
$env:Path += ";$(npm prefix -g)"
```

Lasts until the terminal closes. Putting this line in `$PROFILE` makes it
automatic (same execution-policy caveat as Option 2).

### Option 4 — no setup at all

Call the shim by its full path, or bypass it entirely:

```powershell
& "$(npm prefix -g)\git-ssh.cmd" list      # via the shim
node C:\path\to\git-ssh\src\index.js list  # direct
```
