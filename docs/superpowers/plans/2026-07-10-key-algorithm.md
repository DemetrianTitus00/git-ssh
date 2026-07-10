# Configurable SSH Key Algorithm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let `git-ssh init` generate keys as ed25519 (default), RSA 2048/3072/4096, ECDSA 256/384/521, ed25519-sk, or ecdsa-sk, chosen via an interactive prompt or `--key-type`/`--key-bits` flags.

**Architecture:** A single registry module (`src/services/keyTypes.js`) drives the prompt choices, flag validation, ssh-keygen arguments, key filenames, and tests — the same table-driven pattern `hosts.js` already uses for known hosts. `generateSSHKey` and `keyName` gain optional parameters whose defaults reproduce today's behavior byte-for-byte.

**Tech Stack:** Node.js ≥18 ESM, `node --test` + `node:assert/strict`, commander, @inquirer/prompts, chalk. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-07-10-key-algorithm-design.md`

## Global Constraints

- All work happens on branch `feat/key-algorithm` (created in Task 1); one commit per task.
- Node ≥18, `"type": "module"` — ESM imports only.
- Tests run with `npm test` (`node --test`); test files live in `test/*.test.js`.
- No new npm dependencies.
- Defaults must be behavior-preserving: with no key-type input, filenames stay `id_ed25519_<host>_<profile>` and ssh-keygen is invoked with `-t ed25519` exactly as today.
- Supported types and parameters (exact values): `ed25519` (no param); `rsa` bits 4096 (default), 3072, 2048; `ecdsa` curve 384 (default), 521, 256; `ed25519-sk` and `ecdsa-sk` (no param, hardware-backed).
- Error messages for bad flag input must list the valid choices and exit 1 before any state is touched.
- `-sk` types are never generated in CI (they need a physical token + touch); they are covered by exact-argv assertions on pure functions.

---

### Task 1: Key-type registry module

**Files:**
- Create: `src/services/keyTypes.js`
- Test: `test/keyTypes.test.js`

**Interfaces:**
- Consumes: nothing (pure module, no imports).
- Produces:
  - `KEY_TYPES` — object keyed by type id (`"ed25519"`, `"rsa"`, `"ecdsa"`, `"ed25519-sk"`, `"ecdsa-sk"`); each value `{ label: string, params: null | { name: string, choices: number[], default: number }, hardware?: true }`.
  - `keygenArgs(type, param?) => string[]` — ssh-keygen argv fragment, e.g. `["-t", "rsa", "-b", "4096"]`; throws on unknown type or invalid param.
  - `fileTag(type, param?) => string` — filename fragment: `"ed25519"`, `"rsa4096"`, `"ecdsa384"`, `"ed25519_sk"`, `"ecdsa_sk"`.
  - `keyTypeId(type, param?) => string` — profile-record id: `"ed25519"`, `"rsa-4096"`, `"ecdsa-384"`, `"ed25519-sk"`.
  - `resolveKeyTypeFlags(rawType?, rawBits?) => { type: string, param: number | undefined }` — validates `--key-type`/`--key-bits` values (strings from commander); throws with valid choices listed.

- [ ] **Step 1: Create the feature branch**

```bash
git -C C:\Acensi\git-ssh checkout -b feat/key-algorithm
```

- [ ] **Step 2: Write the failing tests**

Create `test/keyTypes.test.js`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  KEY_TYPES,
  keygenArgs,
  fileTag,
  keyTypeId,
  resolveKeyTypeFlags
} from "../src/services/keyTypes.js";

test("registry lists exactly the five supported types", () => {
  assert.deepEqual(Object.keys(KEY_TYPES), [
    "ed25519",
    "rsa",
    "ecdsa",
    "ed25519-sk",
    "ecdsa-sk"
  ]);
});

test("keygenArgs covers every registry entry with its default", () => {
  assert.deepEqual(keygenArgs("ed25519"), ["-t", "ed25519"]);
  assert.deepEqual(keygenArgs("rsa"), ["-t", "rsa", "-b", "4096"]);
  assert.deepEqual(keygenArgs("ecdsa"), ["-t", "ecdsa", "-b", "384"]);
  assert.deepEqual(keygenArgs("ed25519-sk"), ["-t", "ed25519-sk"]);
  assert.deepEqual(keygenArgs("ecdsa-sk"), ["-t", "ecdsa-sk"]);
});

test("keygenArgs accepts every documented size and curve", () => {
  for (const bits of [2048, 3072, 4096]) {
    assert.deepEqual(keygenArgs("rsa", bits), ["-t", "rsa", "-b", String(bits)]);
  }
  for (const curve of [256, 384, 521]) {
    assert.deepEqual(keygenArgs("ecdsa", curve), ["-t", "ecdsa", "-b", String(curve)]);
  }
});

test("keygenArgs rejects unknown types and invalid params", () => {
  assert.throws(() => keygenArgs("dsa"), /Unknown key type/);
  assert.throws(() => keygenArgs("rsa", 1024), /2048/); // message lists valid choices
  assert.throws(() => keygenArgs("ecdsa", 512), /384/);
  assert.throws(() => keygenArgs("ed25519", 4096), /no size/i);
});

test("fileTag flattens type and param into a filename fragment", () => {
  assert.equal(fileTag("ed25519"), "ed25519");
  assert.equal(fileTag("rsa"), "rsa4096");
  assert.equal(fileTag("rsa", 2048), "rsa2048");
  assert.equal(fileTag("ecdsa", 521), "ecdsa521");
  assert.equal(fileTag("ed25519-sk"), "ed25519_sk");
  assert.equal(fileTag("ecdsa-sk"), "ecdsa_sk");
});

test("keyTypeId is the human-readable profile record value", () => {
  assert.equal(keyTypeId("ed25519"), "ed25519");
  assert.equal(keyTypeId("rsa"), "rsa-4096");
  assert.equal(keyTypeId("ecdsa", 256), "ecdsa-256");
  assert.equal(keyTypeId("ed25519-sk"), "ed25519-sk");
});

test("resolveKeyTypeFlags defaults to ed25519 when no flags given", () => {
  assert.deepEqual(resolveKeyTypeFlags(undefined, undefined), {
    type: "ed25519",
    param: undefined
  });
});

test("resolveKeyTypeFlags parses commander string values", () => {
  assert.deepEqual(resolveKeyTypeFlags("rsa", "2048"), { type: "rsa", param: 2048 });
  assert.deepEqual(resolveKeyTypeFlags("RSA", undefined), { type: "rsa", param: 4096 });
  assert.deepEqual(resolveKeyTypeFlags("ecdsa", undefined), { type: "ecdsa", param: 384 });
  assert.deepEqual(resolveKeyTypeFlags("ed25519-sk", undefined), {
    type: "ed25519-sk",
    param: undefined
  });
});

test("resolveKeyTypeFlags rejects invalid combos with the choices listed", () => {
  assert.throws(() => resolveKeyTypeFlags(undefined, "4096"), /--key-bits.*--key-type/);
  assert.throws(() => resolveKeyTypeFlags("ed25519", "2048"), /not applicable/);
  assert.throws(() => resolveKeyTypeFlags("rsa", "1024"), /4096, 3072, 2048/);
  assert.throws(() => resolveKeyTypeFlags("dsa", undefined), /ed25519, rsa, ecdsa/);
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd C:\dev\git-ssh; npm test`
Expected: FAIL — `Cannot find module '.../src/services/keyTypes.js'`

- [ ] **Step 4: Write the implementation**

Create `src/services/keyTypes.js`:

```js
/**
 * Registry of supported ssh-keygen key types. One table drives the init
 * prompt, the --key-type/--key-bits flags, the ssh-keygen arguments, the
 * key filename and the tests — add a type here and everything follows.
 * (Same pattern as KNOWN_HOSTS in hosts.js.)
 */
export const KEY_TYPES = {
  ed25519: { label: "ed25519 (recommended)", params: null },
  rsa: {
    label: "RSA",
    params: { name: "Key size", choices: [4096, 3072, 2048], default: 4096 }
  },
  ecdsa: {
    label: "ECDSA",
    params: { name: "Curve", choices: [384, 521, 256], default: 384 }
  },
  "ed25519-sk": {
    label: "ed25519-sk (hardware security key)",
    params: null,
    hardware: true
  },
  "ecdsa-sk": {
    label: "ecdsa-sk (hardware security key)",
    params: null,
    hardware: true
  }
};

const validTypes = () => Object.keys(KEY_TYPES).join(", ");

/**
 * ssh-keygen argv fragment for a type/param pair, e.g.
 * ["-t", "rsa", "-b", "4096"]. ECDSA's curve also travels via -b —
 * that is ssh-keygen's own interface. Validates both inputs; every
 * other helper funnels through here so validation lives once.
 */
export function keygenArgs(type, param) {
  const def = KEY_TYPES[type];
  if (!def) {
    throw new Error(`Unknown key type ${JSON.stringify(type)}. Valid: ${validTypes()}.`);
  }
  if (!def.params) {
    if (param !== undefined) {
      throw new Error(`${type} keys take no size or curve parameter.`);
    }
    return ["-t", type];
  }
  const value = param ?? def.params.default;
  if (!def.params.choices.includes(value)) {
    throw new Error(
      `Invalid ${def.params.name.toLowerCase()} for ${type}: ${param}. Valid: ${def.params.choices.join(", ")}.`
    );
  }
  return ["-t", type, "-b", String(value)];
}

/**
 * Filename fragment for the key file, e.g. rsa4096 or ed25519_sk.
 * Hyphens become underscores: `_` is the key filename's separator
 * (id_<tag>_<host>_<profile>).
 */
export function fileTag(type, param) {
  const args = keygenArgs(type, param);
  return `${type.replace(/-/g, "_")}${args[3] ?? ""}`;
}

/** Value stored in profiles.json and shown by list, e.g. "rsa-4096". */
export function keyTypeId(type, param) {
  const args = keygenArgs(type, param);
  return args[3] ? `${type}-${args[3]}` : type;
}

/**
 * Validate --key-type/--key-bits flag values (raw commander strings).
 * Both omitted → the ed25519 default. Throws the exact message init
 * shows the user, listing valid choices.
 */
export function resolveKeyTypeFlags(rawType, rawBits) {
  if (rawType === undefined && rawBits !== undefined) {
    throw new Error("--key-bits: requires --key-type (rsa or ecdsa).");
  }
  const type = rawType === undefined ? "ed25519" : rawType.toLowerCase();
  const def = KEY_TYPES[type];
  if (!def) {
    throw new Error(`--key-type: unknown type ${JSON.stringify(rawType)}. Valid: ${validTypes()}.`);
  }
  if (rawBits === undefined) {
    return { type, param: def.params?.default };
  }
  if (!def.params) {
    throw new Error(`--key-bits: not applicable to ${type} keys.`);
  }
  const bits = Number(rawBits);
  if (!def.params.choices.includes(bits)) {
    throw new Error(
      `--key-bits: invalid value for ${type}: ${rawBits}. Valid: ${[...def.params.choices].sort((a, b) => b - a).join(", ")}.`
    );
  }
  return { type, param: bits };
}
```

Note: the `rsa` choices array is ordered `[4096, 3072, 2048]` (prompt display order, default first) and the error message sorts descending — that satisfies the `/4096, 3072, 2048/` assertion for both.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd C:\dev\git-ssh; npm test`
Expected: PASS (all new keyTypes tests, no existing test broken)

- [ ] **Step 6: Commit**

```bash
git -C C:\dev\git-ssh add src/services/keyTypes.js test/keyTypes.test.js
git -C C:\dev\git-ssh commit -m "feat: key-type registry for configurable key algorithms"
```

---

### Task 2: generateSSHKey supports key types

**Files:**
- Modify: `src/services/ssh.js:24-43` (the `generateSSHKey` function; add `keygenArgv` above it)
- Test: `test/ssh.test.js`

**Interfaces:**
- Consumes: `KEY_TYPES`, `keygenArgs` from `src/services/keyTypes.js` (Task 1).
- Produces:
  - `keygenArgv(email, keyPath, passphrase, type = "ed25519", param) => string[]` — full ssh-keygen argv, pure, exported for tests (same convention as the existing `sshTestArgs`).
  - `generateSSHKey(email, keyPath, passphrase = "", type = "ed25519", param) => Promise<string>` — existing 3-arg calls behave identically.

- [ ] **Step 1: Write the failing tests**

Add to `test/ssh.test.js` (extend the existing import from `../src/services/ssh.js` with `keygenArgv`):

```js
test("keygenArgv defaults reproduce today's ed25519 invocation exactly", () => {
  assert.deepEqual(keygenArgv("t@example.com", "/keys/id_ed25519_github_work", ""), [
    "-t", "ed25519",
    "-C", "t@example.com",
    "-f", "/keys/id_ed25519_github_work",
    "-N", ""
  ]);
});

test("keygenArgv pins the exact argv for hardware key types (no CI hardware — argv is the contract)", () => {
  assert.deepEqual(keygenArgv("t@example.com", "/keys/id_ed25519_sk_github_work", "", "ed25519-sk"), [
    "-t", "ed25519-sk",
    "-C", "t@example.com",
    "-f", "/keys/id_ed25519_sk_github_work",
    "-N", ""
  ]);
  assert.deepEqual(keygenArgv("t@example.com", "/keys/id_ecdsa_sk_github_work", "", "ecdsa-sk"), [
    "-t", "ecdsa-sk",
    "-C", "t@example.com",
    "-f", "/keys/id_ecdsa_sk_github_work",
    "-N", ""
  ]);
});

// One real key per software type (the spec's "one of each" requirement;
// ed25519 is already generated for real by the passphrase test above).
// RSA uses 2048 here purely for test speed — the default stays 4096.
for (const [type, param, pubPrefix] of [
  ["rsa", 2048, "ssh-rsa"],
  ["ecdsa", 384, "ecdsa-sha2-nistp384"]
]) {
  test(`generateSSHKey generates a real ${type} key pair`, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "git-ssh-key-"));
    const keyPath = path.join(dir, `id_${type}`);
    try {
      await generateSSHKey("t@example.com", keyPath, "", type, param);
      const pub = await fs.readFile(`${keyPath}.pub`, "utf8");
      assert.ok(pub.startsWith(pubPrefix), `expected ${pubPrefix}, got: ${pub.slice(0, 40)}`);
      // -l fails unless the private key file is a valid key.
      await exec("ssh-keygen", ["-l", "-f", keyPath]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd C:\dev\git-ssh; npm test`
Expected: FAIL — `keygenArgv` is not exported; the rsa/ecdsa tests fail because the 4th/5th arguments are ignored and ed25519 keys are produced (`pub.startsWith` assertion fails).

- [ ] **Step 3: Write the implementation**

In `src/services/ssh.js`, add the import and replace `generateSSHKey` (lines 24–43):

```js
import { KEY_TYPES, keygenArgs } from "./keyTypes.js";

/** Full ssh-keygen argv for a key generation. Pure, exported for tests —
 * the -sk types can't run in CI (they need a physical token + touch), so
 * this argv IS their tested contract. */
export function keygenArgv(email, keyPath, passphrase, type = "ed25519", param) {
  return [...keygenArgs(type, param), "-C", email, "-f", keyPath, "-N", passphrase];
}

/**
 * Generate a key pair of the given type (default ed25519). Callers must
 * check keyExists first and get user consent — this never overwrites
 * silently, it fails instead.
 */
export async function generateSSHKey(email, keyPath, passphrase = "", type = "ed25519", param) {
  if (await keyExists(keyPath)) {
    throw new Error(`Refusing to overwrite existing key at ${keyPath}`);
  }

  await ensureSshDir();

  try {
    await exec("ssh-keygen", keygenArgv(email, keyPath, passphrase, type, param));
  } catch (err) {
    // Hardware-backed generation fails without a token present and
    // touched, or on an OpenSSH build without FIDO support — say so
    // instead of dumping raw ssh-keygen stderr.
    if (KEY_TYPES[type]?.hardware) {
      throw new Error(
        `Generating a ${type} key needs your security key: plug it in and touch it when it blinks (requires OpenSSH 8.2+).\n` +
          (err.stderr || err.message || "")
      );
    }
    throw err;
  }

  return keyPath;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd C:\dev\git-ssh; npm test`
Expected: PASS — including the pre-existing "generateSSHKey protects the key with the given passphrase" test (3-arg call unchanged).

- [ ] **Step 5: Commit**

```bash
git -C C:\dev\git-ssh add src/services/ssh.js test/ssh.test.js
git -C C:\dev\git-ssh commit -m "feat: generateSSHKey accepts a key type from the registry"
```

---

### Task 3: keyName carries the type tag

**Files:**
- Modify: `src/services/hosts.js:86-89` (the `keyName` function)
- Test: `test/hosts.test.js`

**Interfaces:**
- Consumes: nothing new (the tag string comes from `fileTag()`, but `keyName` just interpolates it).
- Produces: `keyName(host, profileName, tag = "ed25519") => string` — e.g. `keyName(host, "work", "rsa4096")` → `"id_rsa4096_github_work"`. Existing 2-arg calls unchanged.

- [ ] **Step 1: Write the failing test**

Add to `test/hosts.test.js`:

```js
test("keyName embeds the key-type tag, defaulting to ed25519", () => {
  const host = KNOWN_HOSTS["github.com"];
  assert.equal(keyName(host, "work"), "id_ed25519_github_work");
  assert.equal(keyName(host, "work", "rsa4096"), "id_rsa4096_github_work");
  assert.equal(keyName(host, "work", "ed25519_sk"), "id_ed25519_sk_github_work");
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd C:\dev\git-ssh; npm test`
Expected: FAIL — `keyName` takes no third argument yet, so the `rsa4096` assertion gets `"id_ed25519_github_work"`.

- [ ] **Step 3: Write the implementation**

Replace `keyName` in `src/services/hosts.js`:

```js
/** Key file basename for a profile on a host, e.g. id_ed25519_github_work
 * or id_rsa4096_github_work. `tag` comes from keyTypes.fileTag(). */
export function keyName(host, profileName, tag = "ed25519") {
  return `id_${tag}_${host.short}_${profileName}`;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd C:\dev\git-ssh; npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git -C C:\dev\git-ssh add src/services/hosts.js test/hosts.test.js
git -C C:\dev\git-ssh commit -m "feat: key filenames carry the key-type tag"
```

---

### Task 4: init wiring — flags, prompt, profile record

**Files:**
- Modify: `src/index.js:19-34` (the init command options)
- Modify: `src/commands/init.js` (imports; eager validation after line 76; key-type resolution before the `keyPath` computation at line 130; touch-note + generate call in the apply section at lines 291-296; `profile` object at lines 276-287)

**Interfaces:**
- Consumes (all from Task 1–3):
  - `KEY_TYPES`, `resolveKeyTypeFlags(rawType, rawBits)`, `fileTag(type, param)`, `keyTypeId(type, param)` from `../services/keyTypes.js`
  - `generateSSHKey(email, keyPath, passphrase, type, param)` from `../services/ssh.js`
  - `keyName(host, profileName, tag)` from `../services/hosts.js`
- Produces: profiles saved with a `keyType` field (e.g. `"rsa-4096"`), used by Task 5's `list`.

Design note (spec amendment, see Task 5): the key-type choice determines the *derived key path*, so it is always resolved — from flags, the prompt, or the ed25519 default — before `keyPath` is computed. Reusing an existing key (`--reuse-key` / the reuse confirm) skips generation and the passphrase prompt exactly as today, not the type choice.

- [ ] **Step 1: Add the CLI flags**

In `src/index.js`, add two `.option(...)` lines to the `init` command (after the `--host` option on line 25):

```js
  .option("--key-type <type>", "key algorithm: ed25519 (default), rsa, ecdsa, ed25519-sk, ecdsa-sk")
  .option("--key-bits <n>", "RSA key size (4096, 3072, 2048) or ECDSA curve (384, 521, 256)")
```

- [ ] **Step 2: Wire init.js**

(a) Add to the imports in `src/commands/init.js`:

```js
import {
  KEY_TYPES,
  resolveKeyTypeFlags,
  fileTag,
  keyTypeId
} from "../services/keyTypes.js";
```

(b) Eager flag validation — directly after line 76 (`if (opts.host !== undefined) resolveHostFlag(opts.host);`), add:

```js
  // Same eager pattern as --host: a bad --key-type/--key-bits combo
  // throws here, before any prompt runs or state is touched.
  const flaggedKey =
    opts.keyType !== undefined || opts.keyBits !== undefined
      ? resolveKeyTypeFlags(opts.keyType, opts.keyBits)
      : null;
```

(c) Key-type resolution — insert between `const alias = hostAlias(host, profileName);` (line 129) and the `keyPath` computation (line 130), and extend the `keyPath` line with the tag:

```js
  // The chosen type shapes the derived key filename, so it must be
  // resolved (flags, prompt, or default) before keyPath is computed.
  let keySel;
  if (flaggedKey) {
    keySel = flaggedKey;
  } else if (nonInteractive) {
    keySel = { type: "ed25519", param: undefined };
  } else {
    const type = await select({
      message: "Key type",
      default: "ed25519",
      choices: Object.entries(KEY_TYPES).map(([value, t]) => ({ value, name: t.label }))
    });
    const params = KEY_TYPES[type].params;
    const param = params
      ? await select({
          message: params.name,
          default: params.default,
          choices: params.choices.map((value) => ({ value }))
        })
      : undefined;
    keySel = { type, param };
  }

  const keyPath = path.join(sshDir(), keyName(host, profileName, fileTag(keySel.type, keySel.param)));
```

(d) Profile record — add one field to the `profile` object (after `keyPath,` on line 281):

```js
    keyType: keyTypeId(keySel.type, keySel.param),
```

(e) Generation — inside the `if (!reusedKey) {` block (line 291), add the touch note before the call and pass the type through:

```js
    if (!reusedKey) {
      if (KEY_TYPES[keySel.type].hardware) {
        console.log(chalk.dim("Touch your security key when it blinks — generation will wait for it."));
      }
      await generateSSHKey(gitEmail, keyPath, passphrase, keySel.type, keySel.param);
```

(the `rollback.add` lines and success log that follow stay unchanged).

- [ ] **Step 3: Run the full test suite**

Run: `cd C:\dev\git-ssh; npm test`
Expected: PASS (no test touches init directly; this guards against import/syntax regressions)

- [ ] **Step 4: Verify the fail-fast paths end-to-end (touch no state)**

These exercise the wiring without creating profiles — each must exit 1 with the message shown and must NOT print any prompt first:

```bash
cd C:\dev\git-ssh
node src/index.js init --key-type dsa
# Expected: --key-type: unknown type "dsa". Valid: ed25519, rsa, ecdsa, ed25519-sk, ecdsa-sk.
node src/index.js init --key-type ed25519 --key-bits 2048
# Expected: --key-bits: not applicable to ed25519 keys.
node src/index.js init --key-bits 4096
# Expected: --key-bits: requires --key-type (rsa or ecdsa).
node src/index.js init --key-type rsa --key-bits 1024
# Expected: --key-bits: invalid value for rsa: 1024. Valid: 4096, 3072, 2048.
node src/index.js init --help
# Expected: help text lists --key-type and --key-bits with their choices.
```

Also verify `echo $LASTEXITCODE` (PowerShell) reports `1` for the four failure cases.

- [ ] **Step 5: Commit**

```bash
git -C C:\dev\git-ssh add src/index.js src/commands/init.js
git -C C:\dev\git-ssh commit -m "feat: choose the key algorithm in init via prompt or --key-type/--key-bits"
```

---

### Task 5: list display, docs, spec amendment

**Files:**
- Modify: `src/commands/list.js:22` (the key line)
- Modify: `README.md` (init flags/usage section)
- Modify: `docs/superpowers/specs/2026-07-10-key-algorithm-design.md` (reuse-key prompt sentence)

**Interfaces:**
- Consumes: the `keyType` profile field written by Task 4 (may be absent on profiles created before this feature).
- Produces: nothing consumed downstream.

- [ ] **Step 1: Show the key type in list**

In `src/commands/list.js`, replace line 22:

```js
    console.log(`  key    ${p.keyPath}  (${p.keyType ?? "ed25519"})`);
```

(Profiles created before this feature have no `keyType` field; ed25519 was the only option then, so the fallback is correct by construction.)

- [ ] **Step 2: Update README**

In `README.md`, in the section documenting `init` (find the existing flag list or usage examples for `init`):
- Add `--key-type <type>` and `--key-bits <n>` to the flag list with the same descriptions as `src/index.js`.
- Add a short "Key types" note:

```markdown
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

    git-ssh init --name work --email me@corp.com --host github.com --key-type rsa --key-bits 4096

Hardware-backed `-sk` types need the security key plugged in (and touched)
during generation, and OpenSSH 8.2 or newer.
```

- [ ] **Step 3: Amend the spec's reuse-key sentence**

In `docs/superpowers/specs/2026-07-10-key-algorithm-design.md`, replace the line:

```
- The prompt is skipped when an existing key is adopted via `--reuse-key`
  (no generation happens).
```

with:

```
- The key-type choice always runs first — it determines the derived key
  path (`id_<tag>_…`) that the reuse check then looks at. Adopting an
  existing key (`--reuse-key` or the reuse confirm) skips generation and
  the passphrase prompt, exactly as today — not the type choice.
```

- [ ] **Step 4: Run the full test suite**

Run: `cd C:\dev\git-ssh; npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git -C C:\dev\git-ssh add src/commands/list.js README.md docs/superpowers/specs/2026-07-10-key-algorithm-design.md
git -C C:\dev\git-ssh commit -m "docs: document key-type selection; list shows each profile's key type"
```

---

## Manual hardware checklist (not CI)

With a FIDO2 security key plugged in, on OpenSSH ≥8.2:

1. `git-ssh init --name sk-test --email you@example.com --host github.com --key-type ed25519-sk` — expect the dim touch note, a touch prompt from ssh-keygen, and `id_ed25519_sk_github_sk-test(.pub)` in `~/.ssh`.
2. Unplug the key and repeat with `--name sk-test2` — expect the friendly "plug it in and touch it" error and a clean rollback (no orphan SSH config block; `git-ssh list` shows no `sk-test2`).
3. `git-ssh remove sk-test` to clean up.
