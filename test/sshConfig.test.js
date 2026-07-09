import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildHostBlock,
  splitHostBlocks,
  upsertHostBlock,
  removeHostBlock,
  getHostBlock
} from "../src/services/sshConfig.js";

test("getHostBlock returns the alias's block text, or null", () => {
  const handWritten = "Host github-work\n    ProxyJump bastion.corp\n    IdentityFile ~/.ssh/custom\n";
  const content = "# prelude\n\n" + handWritten + "\nHost other\n    User git\n";
  assert.equal(getHostBlock(content, "github-work"), handWritten.trimEnd());
  assert.equal(getHostBlock(content, "nope"), null);
});

test("a replaced block can be restored from its captured text", () => {
  const handWritten = "Host github-work\n    ProxyJump bastion.corp\n";
  const original = "# prelude\n" + handWritten;
  const captured = getHostBlock(original, "github-work");

  const overwritten = upsertHostBlock(original, "github-work", BLOCK_A);
  assert.ok(overwritten.includes("IdentityFile"));

  const restored = upsertHostBlock(overwritten, "github-work", captured);
  assert.ok(restored.includes("ProxyJump bastion.corp"));
  assert.ok(!restored.includes("IdentityFile"));
  assert.ok(restored.includes("# prelude"));
});

const BLOCK_A = buildHostBlock("github-work", "github.com", "/keys/work");
const BLOCK_B = buildHostBlock("gitlab-home", "gitlab.com", "/keys/home");

test("IdentityFile path is quoted so spaces do not break parsing", () => {
  const block = buildHostBlock("github-work", "github.com", "C:/Users/Jean Dupont/.ssh/id");
  assert.ok(block.includes('IdentityFile "C:/Users/Jean Dupont/.ssh/id"'));
});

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

test("splitHostBlocks round-trips content exactly (LF, CRLF, no trailing EOL)", () => {
  for (const content of [
    "# c\nHost a\n  IdentityFile x\nHost b\n  IdentityFile y\n",
    "# c\r\nHost a\r\n  IdentityFile x\r\nHost b\r\n",
    "Host a\n  IdentityFile x\nHost b\n  IdentityFile y",
    ""
  ]) {
    assert.equal(splitHostBlocks(content).join(""), content);
  }
});

test("upsert does not glue blocks that lack a blank-line separator", () => {
  const content = "# my config\nHost personal\n    IdentityFile ~/.ssh/id_a\n" + BLOCK_A + "\n";
  const updated = buildHostBlock("github-work", "github.com", "/keys/rotated");
  const result = upsertHostBlock(content, "github-work", updated);
  assert.ok(result.includes("# my config\n"));
  assert.ok(result.includes("Host personal\n    IdentityFile ~/.ssh/id_a\n"));
  assert.ok(!/id_aHost|configHost/.test(result));
});

test("remove without blank-line separators keeps neighbours intact", () => {
  const content = "# my config\nHost personal\n    IdentityFile ~/.ssh/id_a\n" + BLOCK_A + "\n";
  const result = removeHostBlock(content, "personal");
  assert.ok(result.includes("# my config\n"));
  assert.ok(result.includes("Host github-work\n"));
  assert.ok(!/configHost|github-work[^\n]*\n\s*IdentityFile \/keys\/work[^\n]*id_a/.test(result));
  assert.ok(!result.includes("id_a"));
});

test("remove never swallows a following Match block", () => {
  const content = BLOCK_A + "\nMatch host bastion.corp\n    ProxyJump jump.corp\n";
  const result = removeHostBlock(content, "github-work");
  assert.ok(!result.includes("github-work"));
  assert.ok(result.includes("Match host bastion.corp\n    ProxyJump jump.corp\n"));
});
