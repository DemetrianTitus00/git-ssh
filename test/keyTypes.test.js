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
