#!/usr/bin/env node
// `make local-test`: runs exactly the tests CI never runs, and nothing else. CI runs on Linux with
// no checkout beside this repository, so it never makes the checks against the `mthds` and
// `conformance` checkouts beside it, nor the lister's cases that need a case-insensitive file
// system, which a macOS host has. Each test below is skipped with its reason in its title on a host
// that lacks what it needs. The run fails when a name matches no test, so renaming one of these
// tests cannot leave it silently unrun, and when a test is skipped without giving its reason.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** Each test CI never runs: its file, and a part of its full name that names it and nothing else. */
const LOCAL_TESTS = [
  {
    file: "tests/unit/problems/registry.test.ts",
    name: "in the checkout beside this repository",
  },
  {
    file: "tests/unit/usage-stats/contract.test.ts",
    name: "when that repository is checked out beside this one",
  },
  {
    file: "tests/unit/method-tree/corpus-vendoring.test.ts",
    name: "when a checkout beside this one holds it",
  },
  {
    file: "tests/unit/method-tree/lister.test.ts",
    name: "a lone file named in another case",
  },
];

const SKIP_REASON = "(skipped: ";

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const files = [...new Set(LOCAL_TESTS.map((test) => test.file))];
const pattern = LOCAL_TESTS.map((test) => escapeRegExp(test.name)).join("|");

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Runs the tests, shows what ran, and answers the exit status. */
function runLocalTests(report) {
  const run = spawnSync(
    "npx",
    [
      "vitest",
      "run",
      "--reporter=verbose",
      "--reporter=json",
      `--outputFile.json=${report}`,
      ...files,
      "-t",
      pattern,
    ],
    {
      cwd: REPO_ROOT,
      encoding: "utf-8",
      stdio: ["inherit", "pipe", "inherit"],
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  // The verbose report lists every test the name filter leaves out as skipped too, and collapses a
  // file whose tests all skipped: show the tests that ran here, and the skips from the JSON report
  // below. Where the JSON report went is a scratch file this script reads and removes.
  for (const line of (run.stdout ?? "").split("\n")) {
    if (line.startsWith("JSON report written to ") || line.includes("↓ ")) continue;
    console.log(line);
  }
  if (run.status !== 0) return run.status ?? 1;

  const results = JSON.parse(readFileSync(report, "utf-8")).testResults.flatMap((file) =>
    file.assertionResults.map((result) => ({
      file: relative(REPO_ROOT, file.name).split("\\").join("/"),
      fullName: result.fullName,
      status: result.status,
    })),
  );
  const problems = [];
  for (const test of LOCAL_TESTS) {
    const matched = results.filter(
      (result) => result.file === test.file && result.fullName.includes(test.name),
    );
    if (matched.length === 0) {
      problems.push(`${test.file}: no test is named "${test.name}"; was it renamed?`);
      continue;
    }
    for (const result of matched) {
      if (result.status === "passed") continue;
      if (result.fullName.includes(SKIP_REASON)) {
        console.log(` ↓ ${test.file} > ${result.fullName}`);
      } else {
        problems.push(`${test.file}: "${result.fullName}" was ${result.status} without a reason`);
      }
    }
  }
  if (problems.length > 0) {
    console.error(
      `make local-test did not run every test CI never runs:\n- ${problems.join("\n- ")}`,
    );
    return 1;
  }
  return 0;
}

const scratch = mkdtempSync(join(tmpdir(), "mthds-local-test-"));
let status;
try {
  status = runLocalTests(join(scratch, "report.json"));
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
process.exit(status);
