/**
 * The vendored method-tree corpus is the conformance repository's file, byte for byte: its bytes
 * hash to what tests/fixtures/method-tree-corpus.source.json recorded when it was copied, and they
 * equal the file at the recorded commit in the conformance checkout beside this repository, when
 * that checkout holds the commit. Re-vendor with `make vendor-tree-corpus`, never by hand.
 */

import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CORPUS_PATH, CORPUS_SOURCE_PATH, loadCorpus } from "./corpus.js";

interface SourceRecord {
  source: string;
  conformance_commit: string;
  uncommitted_changes_at_copy: boolean;
  sha256: string;
}

// tests/fixtures/ sits two levels below the repository, whose siblings hold `conformance`.
const CONFORMANCE = join(dirname(CORPUS_PATH), "..", "..", "..", "conformance");
const record = JSON.parse(readFileSync(CORPUS_SOURCE_PATH, "utf-8")) as SourceRecord;

/** Whether the conformance checkout beside this repository holds `commit`. */
function checkoutHolds(commit: string): boolean {
  if (!existsSync(join(CONFORMANCE, ".git"))) return false;
  const probe = spawnSync("git", ["-C", CONFORMANCE, "cat-file", "-e", `${commit}^{commit}`]);
  return probe.status === 0;
}

// CI has no checkout beside this repository, so it skips this check; `make local-test` runs it.
// Fetching a commit the checkout does not hold yet is the developer's call.
const CHECKOUT_HOLDS_COMMIT = checkoutHolds(record.conformance_commit);

describe("the vendored method-tree corpus", () => {
  const bytes = readFileSync(CORPUS_PATH);

  it("is the file its source record names, unedited since it was copied", () => {
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(record.sha256);
    expect(record.conformance_commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("is a corpus this package reads", () => {
    const corpus = loadCorpus();
    expect(corpus.corpus).toBe("mthds-method-tree");
    expect(corpus.format).toBe(1);
  });

  it.runIf(CHECKOUT_HOLDS_COMMIT)(
    `is the conformance repository's file at the recorded commit, when a checkout beside this one holds it${
      CHECKOUT_HOLDS_COMMIT
        ? ""
        : ` (skipped: no ../conformance checkout holding ${record.conformance_commit})`
    }`,
    () => {
      const corpusPath = record.source.replace(/^conformance\//, "");
      // The recorded commit, not the working tree, which may be on another branch or edited.
      const committedBytes = execFileSync(
        "git",
        ["-C", CONFORMANCE, "show", `${record.conformance_commit}:${corpusPath}`],
        { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 },
      );
      expect(bytes.equals(committedBytes)).toBe(true);
    },
  );
});
