import { test } from "node:test";
import assert from "node:assert/strict";

import {
  resolveHost,
  resolveHostFlag,
  hostAlias,
  keyName,
  KNOWN_HOSTS
} from "../src/services/hosts.js";

test("resolveHostFlag maps known hosts and treats the rest as custom", () => {
  assert.deepEqual(resolveHostFlag("github.com"), {
    hostChoice: "github.com",
    customHostname: undefined
  });
  assert.deepEqual(resolveHostFlag("git.company.com"), {
    hostChoice: "custom",
    customHostname: "git.company.com"
  });
  assert.throws(() => resolveHostFlag("foo bar"), /Invalid host/);
});

test("resolveHostFlag catches dotless typos instead of minting bogus custom hosts", () => {
  // "github" would otherwise become a custom profile for hostname
  // "github" — a silent, useless profile in a script.
  assert.throws(() => resolveHostFlag("github"), /github\.com/);
  assert.throws(() => resolveHostFlag("gitlab"), /gitlab\.com/);
  assert.throws(() => resolveHostFlag("gitbox"), /full hostname/);
});

test("resolveHostFlag treats host values case-insensitively, as DNS does", () => {
  assert.equal(resolveHostFlag("GITHUB.COM").hostChoice, "github.com");
  assert.throws(() => resolveHostFlag("GitHub"), /github\.com/);
});

test("resolveHost returns known host info", () => {
  const host = resolveHost("github.com");
  assert.equal(host.hostname, "github.com");
  assert.equal(host.short, "github");
  assert.ok(host.settingsUrl.includes("github.com"));
});

test("resolveHost handles custom hostnames", () => {
  const host = resolveHost("custom", "git.company.com");
  assert.equal(host.hostname, "git.company.com");
  assert.equal(host.short, "git");
  assert.equal(host.settingsUrl, null);
});

test("resolveHost rejects custom without hostname", () => {
  assert.throws(() => resolveHost("custom", "  "));
  assert.throws(() => resolveHost("custom", undefined));
});

test("alias and key name derive from host and profile", () => {
  const host = KNOWN_HOSTS["gitlab.com"];
  assert.equal(hostAlias(host, "work"), "gitlab-work");
  assert.equal(keyName(host, "work"), "id_ed25519_gitlab_work");
});

test("keyName embeds the key-type tag, defaulting to ed25519", () => {
  const host = KNOWN_HOSTS["github.com"];
  assert.equal(keyName(host, "work"), "id_ed25519_github_work");
  assert.equal(keyName(host, "work", "rsa4096"), "id_rsa4096_github_work");
  assert.equal(keyName(host, "work", "ed25519_sk"), "id_ed25519_sk_github_work");
});
