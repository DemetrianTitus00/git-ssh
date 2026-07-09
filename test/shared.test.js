import { test } from "node:test";
import assert from "node:assert/strict";

import { validateGitName, validateGitEmail } from "../src/commands/_shared.js";

test("validateGitName rejects empty and control-char names", () => {
  assert.equal(validateGitName("Jean Dupont"), true);
  assert.notEqual(validateGitName("   "), true);
  assert.notEqual(validateGitName("evil\ninjected"), true);
});

test("validateGitEmail accepts addresses and rejects junk", () => {
  assert.equal(validateGitEmail("carole@carryme.fr"), true);
  assert.notEqual(validateGitEmail("not-an-email"), true);
  assert.notEqual(validateGitEmail("a b@c.d"), true);
});
