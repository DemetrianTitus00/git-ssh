import { test } from "node:test";
import assert from "node:assert/strict";

import { classifyAuthOutput, sshTestArgs } from "../src/services/ssh.js";

test("connectivity check never blocks on interactive prompts", () => {
  const args = sshTestArgs("github-work");
  assert.ok(args.includes("BatchMode=yes"), "must set BatchMode so ssh fails instead of prompting");
  assert.equal(args[args.length - 1], "git@github-work");
});

test("recognizes GitHub success banner", () => {
  assert.ok(
    classifyAuthOutput(
      "Hi demetrian! You've successfully authenticated, but GitHub does not provide shell access."
    )
  );
});

test("recognizes GitLab success banner", () => {
  assert.ok(classifyAuthOutput("Welcome to GitLab, @demetrian!"));
});

test("recognizes Bitbucket success banner", () => {
  assert.ok(classifyAuthOutput("logged in as demetrian"));
});

test("rejects permission-denied output", () => {
  assert.ok(!classifyAuthOutput("git@github.com: Permission denied (publickey)."));
});

test("rejects empty output", () => {
  assert.ok(!classifyAuthOutput(""));
});
