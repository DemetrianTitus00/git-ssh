import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildHostBlock,
  splitHostBlocks,
  upsertHostBlock,
  removeHostBlock
} from "../src/services/sshConfig.js";

const BLOCK_A = buildHostBlock("github-work", "github.com", "/keys/work");
const BLOCK_B = buildHostBlock("gitlab-home", "gitlab.com", "/keys/home");

test("appends a block to empty content", () => {
  const result = upsertHostBlock("", "github-work", BLOCK_A);
  assert.equal(result, BLOCK_A + "\n");
});

test("appends after existing content, preserving it", () => {
  const result = upsertHostBlock(BLOCK_A + "\n", "gitlab-home", BLOCK_B);
  assert.ok(result.includes("Host github-work"));
  assert.ok(result.includes("Host gitlab-home"));
});

test("replaces an existing block instead of duplicating", () => {
  const updated = buildHostBlock("github-work", "github.com", "/keys/rotated");
  const result = upsertHostBlock(BLOCK_A + "\n" + BLOCK_B + "\n", "github-work", updated);
  assert.equal(result.match(/Host github-work/g).length, 1);
  assert.ok(result.includes("/keys/rotated"));
  assert.ok(!result.includes("/keys/work\n"));
  assert.ok(result.includes("Host gitlab-home"));
});

test("does not match aliases by prefix", () => {
  const result = upsertHostBlock(BLOCK_A + "\n", "github-work2", BLOCK_B);
  assert.ok(result.includes("Host github-work\n") || result.includes("Host github-work\r\n"));
  assert.equal(result.match(/Host /g).length, 2);
});

test("removeHostBlock removes only the targeted block", () => {
  const content = BLOCK_A + "\n\n" + BLOCK_B + "\n";
  const result = removeHostBlock(content, "github-work");
  assert.ok(!result.includes("github-work"));
  assert.ok(result.includes("Host gitlab-home"));
});

test("removeHostBlock leaves unrelated preamble intact", () => {
  const content = "# my settings\nStrictHostKeyChecking ask\n\n" + BLOCK_A + "\n";
  const result = removeHostBlock(content, "github-work");
  assert.ok(result.includes("# my settings"));
  assert.ok(!result.includes("github-work"));
});

test("splitHostBlocks keeps preamble as first segment", () => {
  const content = "# comment\n\n" + BLOCK_A + "\n" + BLOCK_B;
  const segments = splitHostBlocks(content);
  assert.equal(segments.length, 3);
  assert.ok(segments[0].startsWith("# comment"));
});
