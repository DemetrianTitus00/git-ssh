import { test } from "node:test";
import assert from "node:assert/strict";

import { classifyAuthOutput } from "../src/services/ssh.js";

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
