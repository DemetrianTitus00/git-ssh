# Configurable SSH key algorithm — design

**Date:** 2026-07-10
**Status:** Approved
**Motivation:** Some accounts — corporate ones especially — mandate a specific
key algorithm (classically RSA-4096, sometimes NIST ECDSA or hardware-backed
keys). git-ssh currently hardcodes `ssh-keygen -t ed25519`, making it unusable
for those accounts.

## Scope

- Key type is chosen at **profile creation (`init`) only**. Changing type
  later means `remove` + `init`; the `edit` command is untouched.
- Supported types: `ed25519`, `rsa` (2048/3072/4096), `ecdsa` (256/384/521),
  `ed25519-sk`, `ecdsa-sk`.
- Default everywhere remains `ed25519` — existing behavior, filenames, and
  scripts are unchanged when no choice is made.

## Architecture

### Key-type registry — `src/services/keyTypes.js` (new)

One table drives the prompt, the flags, the ssh-keygen arguments, the key
filename, and the tests (same pattern as the known-host table in `hosts.js`):

```js
export const KEY_TYPES = {
  ed25519:      { label: "ed25519 (recommended)", params: null },
  rsa:          { label: "RSA", params: { flag: "bits",  choices: [4096, 3072, 2048], default: 4096 } },
  ecdsa:        { label: "ECDSA", params: { flag: "curve", choices: [521, 384, 256], default: 384 } },
  "ed25519-sk": { label: "ed25519-sk (hardware security key)", params: null, hardware: true },
  "ecdsa-sk":   { label: "ecdsa-sk (hardware security key)", params: null, hardware: true }
};
```

Two pure helpers, exported for tests:

- `keygenArgs(type, param)` → ssh-keygen argv fragment, e.g.
  `["-t", "rsa", "-b", "4096"]`. ECDSA's curve is also passed via `-b`
  (that is ssh-keygen's own interface).
- `fileTag(type, param)` → filename fragment: `ed25519`, `rsa4096`,
  `ecdsa384`, `ed25519_sk`, `ecdsa_sk`. Hyphens become underscores because
  `_` is already the key filename's separator.

Both throw on unknown types or invalid type/param combos — callers validate
through the registry, never against their own lists.

### Changed functions

- `generateSSHKey(email, keyPath, passphrase, keyType = "ed25519", param)`
  (`src/services/ssh.js`): builds `-t`/`-b` from `keygenArgs()` instead of the
  hardcoded `-t ed25519`. Overwrite refusal, `ensureSshDir`, and return value
  unchanged.
- `keyName(host, profileName, tag = "ed25519")` (`src/services/hosts.js`):
  `id_<tag>_<host.short>_<profileName>`. Default tag keeps today's names
  byte-for-byte; no migration needed.

## CLI and prompt UX

### Interactive `init`

- After the git-email prompt, a select prompt **"Key type:"** lists the five
  registry entries, `ed25519` preselected — pressing Enter reproduces today's
  behavior exactly.
- Choosing `rsa` or `ecdsa` triggers one follow-up select ("Key size:" /
  "Curve:") with the registry default preselected.
- Choosing an `-sk` type prints a dim note before generation:
  "Touch your security key when it blinks — generation will wait for it."
- The key-type choice always runs first — it determines the derived key
  path (`id_<tag>_…`) that the reuse check then looks at. Adopting an
  existing key (`--reuse-key` or the reuse confirm) skips generation and
  the passphrase prompt, exactly as today — not the type choice.

### Non-interactive `init`

- New flags: `--key-type <type>` and `--key-bits <n>`. `--key-bits` serves as
  RSA bit size or ECDSA curve, mirroring ssh-keygen's dual-use `-b`.
- Omitted flags → `ed25519`; existing scripts are untouched.
- Validation is eager (same pattern as `--host`): `--key-bits` without an
  applicable `--key-type`, or an invalid combo (`--key-type ed25519
  --key-bits 2048`, `--key-bits 1024`), exits 1 before any state is touched,
  listing the valid choices.

### Profiles and `list`

- New profiles store `keyType` (e.g. `"rsa-4096"`, `"ed25519"`) in
  `profiles.json`; `list` shows it on the key line.
- Old profiles without the field display as `ed25519` — correct by
  construction, since that was the only option when they were created.

## Error handling

- Generation failures continue to roll back key files and the SSH config
  block via the existing rollback stack — no change.
- An `-sk` generation failure (no FIDO device present, missing middleware,
  OpenSSH built without security-key support) is caught and rephrased with an
  actionable hint — "plug in and touch your security key; requires OpenSSH
  8.2+" — instead of surfacing raw ssh-keygen stderr.
- Flag-combo errors exit 1 pre-flight (see above).
- `registerSSHKey` stays best-effort with its existing platform hints.

## Testing

Requirement: exercise one key of each type.

- **Unit (table-driven over the registry):** `keygenArgs` and `fileTag` for
  all five types and every bits/curve choice; unknown type and invalid combo
  throw.
- **Integration (real ssh-keygen):** for `ed25519`, `rsa`, and `ecdsa`,
  generate into a temp dir, assert the key pair exists and `ssh-keygen -l`
  returns a fingerprint.
- **`-sk` types:** physically require a hardware token present and touched;
  no CI runner has one. The test executes `generateSSHKey` against a stubbed
  `exec` and asserts the exact ssh-keygen argv. **Known limitation:** real
  `-sk` generation is covered by a manual hardware checklist, not CI.
- **Flag validation:** invalid `--key-type`/`--key-bits` combos exit 1 with
  the valid choices listed.

## Out of scope

- Key rotation via `edit` (decided: remove + re-init instead).
- Corporate policy files constraining allowed types (registry makes this
  possible later; nobody asked for it now).
- FIDO resident keys, PKCS#11/smartcard providers, custom `-O` options.
