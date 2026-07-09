import { test } from "node:test";
import assert from "node:assert/strict";

import { hasControlChars, assertConfigSafe } from "../src/utils/validate.js";
import { isValidHostname, resolveHost } from "../src/services/hosts.js";
import { buildHostBlock } from "../src/services/sshConfig.js";
import { writeProfileGitconfig } from "../src/services/git.js";

test("hasControlChars flags newlines, tabs and DEL but not normal text", () => {
  assert.ok(hasControlChars("evil\ninjected"));
  assert.ok(hasControlChars("a\tb"));
  assert.ok(hasControlChars("x\u007f"));
  assert.ok(!hasControlChars("Jean Dupont"));
  assert.ok(!hasControlChars("O'Brien-Smith"));
});

test("hasControlChars covers the full C0 range and DEL, not printable Unicode", () => {
  assert.ok(hasControlChars("\u0000")); // NUL
  assert.ok(hasControlChars("\u001b")); // ESC
  assert.ok(hasControlChars("\u001f")); // US — top of the C0 range
  assert.ok(hasControlChars("\u007f")); // DEL
  assert.ok(!hasControlChars("Éloïse Müller")); // accented letters are fine
  assert.ok(!hasControlChars("名前")); // non-Latin text is fine
});

test("assertConfigSafe throws naming the offending field", () => {
  assert.throws(() => assertConfigSafe({ gitName: "x\ncore" }), /gitName/);
  assert.doesNotThrow(() => assertConfigSafe({ gitName: "Fine Name" }));
});

test("isValidHostname accepts DNS names and rejects injection vectors", () => {
  assert.ok(isValidHostname("github.com"));
  assert.ok(isValidHostname("git.company.co.uk"));
  assert.ok(!isValidHostname("a/../../etc/x")); // path traversal
  assert.ok(!isValidHostname("foo bar")); // Host-line splitting
  assert.ok(!isValidHostname("evil\nProxyCommand calc")); // newline injection
  assert.ok(!isValidHostname(""));
});

test("resolveHost rejects a malicious custom hostname", () => {
  assert.throws(() => resolveHost("custom", "a/../../x.com"), /Invalid hostname/);
  assert.throws(() => resolveHost("custom", "foo bar"), /Invalid hostname/);
});

test("buildHostBlock refuses a newline-bearing value", () => {
  assert.throws(
    () => buildHostBlock("github-work", "github.com\n    ProxyCommand calc", "/k"),
    /control characters/
  );
});

test("writeProfileGitconfig refuses a newline-bearing git name", async () => {
  await assert.rejects(
    () =>
      writeProfileGitconfig({
        name: "x",
        gitName: "evil\n[core]\n\tsshCommand = calc",
        gitEmail: "e@x.co",
        alias: "github-x",
        hostname: "github.com"
      }),
    /control characters/
  );
});
