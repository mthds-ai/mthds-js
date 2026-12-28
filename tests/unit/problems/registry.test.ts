/**
 * The vendored core error registry: the snapshot is the one its source record names, the
 * generated module is the snapshot's, the version is the one this package targets, and every
 * entry holds to the protocol's closed lists. When a checkout of mthds sits beside this repository
 * (`../mthds`) and holds the recorded commit, the snapshot is checked against the registry at that
 * commit too.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CORE_ERROR_BASE_URL,
  CORE_REGISTRY,
  ERROR_CODES,
  ERROR_FAMILIES,
  EXTENSION_PREFIXES,
  MTHDS_ERROR_REGISTRY_VERSION,
} from "../../../src/problems/registry.generated.js";
import { MTHDS_ERROR_REGISTRY_TARGET_VERSION } from "../../../src/problems/registry-target.js";
import {
  PROBLEM_CODE_PATTERN,
  codeFamily,
  familyEntries,
  isBatchStoppingCode,
  isTolerableCode,
  typeUriOf,
} from "../../../src/problems/registry.js";
import { PROBLEM_DOMAINS, RETRY_VERDICTS, STEP_KINDS } from "../../../src/problems/vocabulary.js";
import { templateParams } from "../../../src/problems/build.js";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SNAPSHOT_PATH = `${REPO_ROOT}scripts/registry/mthds-error-registry.json`;
const SOURCE_PATH = `${REPO_ROOT}scripts/registry/mthds-error-registry.source.json`;
const MTHDS_CHECKOUT = `${REPO_ROOT}../mthds`;

interface SnapshotEntry {
  code: string;
  title: string;
  domain: string;
  retry: string;
  raised_as: string;
  status?: number;
  tolerable?: boolean;
  stops_batch?: boolean;
  detail: string;
  steps: Record<string, { kind: string; detail: string }>;
  params?: Record<string, { type: string; optional?: boolean; operator_only?: boolean }>;
}

const snapshotText = readFileSync(SNAPSHOT_PATH, "utf-8");
const snapshot = JSON.parse(snapshotText) as {
  version: string;
  base_url: string;
  extension_prefixes: Array<{ prefix: string }>;
  families: Array<{ family: string }>;
  codes: SnapshotEntry[];
};
const source = JSON.parse(readFileSync(SOURCE_PATH, "utf-8")) as {
  source: string;
  ref: string;
  mthds_commit: string;
  version: string;
  sha256: string;
};

/** Whether the mthds checkout beside this repository holds `commit`. */
function checkoutHolds(commit: string): boolean {
  if (!existsSync(MTHDS_CHECKOUT)) return false;
  const probe = spawnSync("git", ["-C", MTHDS_CHECKOUT, "cat-file", "-e", `${commit}^{commit}`]);
  return probe.status === 0;
}

// CI has no checkout beside this repository, so it skips this check; `make local-test` runs it.
const CHECKOUT_HOLDS_COMMIT = checkoutHolds(source.mthds_commit);

describe("the vendored core error registry", () => {
  it("is the snapshot its source record names, byte for byte", () => {
    const digest = createHash("sha256").update(snapshotText).digest("hex");
    expect(digest).toBe(source.sha256);
  });

  it("is the version this package targets", () => {
    expect(snapshot.version).toBe(source.version);
    expect(MTHDS_ERROR_REGISTRY_VERSION).toBe(snapshot.version);
    expect(MTHDS_ERROR_REGISTRY_TARGET_VERSION).toBe(MTHDS_ERROR_REGISTRY_VERSION);
  });

  it("generates the committed module", () => {
    const check = spawnSync(
      process.execPath,
      [`${REPO_ROOT}scripts/gen-error-registry.mjs`, "--check"],
      {
        encoding: "utf-8",
      },
    );
    expect(check.stderr).toBe("");
    expect(check.status).toBe(0);
  });

  it.runIf(CHECKOUT_HOLDS_COMMIT)(
    `is the registry of the recorded mthds commit, in the checkout beside this repository${
      CHECKOUT_HOLDS_COMMIT ? "" : ` (skipped: no ../mthds checkout holding ${source.mthds_commit})`
    }`,
    () => {
      const atCommit = execFileSync(
        "git",
        [
          "-C",
          MTHDS_CHECKOUT,
          "show",
          `${source.mthds_commit}:docs/spec/openapi/mthds-error-registry.json`,
        ],
        { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 },
      );
      expect(atCommit).toBe(snapshotText);
    },
  );

  it("holds the snapshot's codes, families, base URL and extension prefixes", () => {
    expect(Object.keys(CORE_REGISTRY).sort()).toEqual(snapshot.codes.map((e) => e.code).sort());
    expect(Object.values(ERROR_CODES).sort()).toEqual(Object.keys(CORE_REGISTRY).sort());
    expect(CORE_ERROR_BASE_URL).toBe(snapshot.base_url);
    expect(EXTENSION_PREFIXES.map((ext) => ext.prefix)).toEqual(
      snapshot.extension_prefixes.map((ext) => ext.prefix),
    );
    expect([...ERROR_FAMILIES]).toEqual(snapshot.families.map((family) => family.family));
  });

  describe.each(snapshot.codes.map((entry) => [entry.code, entry] as const))(
    "%s",
    (code, entry) => {
      it("is a code of a core family", () => {
        expect(code).toMatch(PROBLEM_CODE_PATTERN);
        expect(ERROR_FAMILIES as readonly string[]).toContain(codeFamily(code));
        expect(typeUriOf(code)).toBe(`${snapshot.base_url}/${code}`);
      });

      it("takes its domain, retry and step kinds from the protocol's closed lists", () => {
        expect(PROBLEM_DOMAINS as readonly string[]).toContain(entry.domain);
        expect(RETRY_VERDICTS as readonly string[]).toContain(entry.retry);
        for (const step of Object.values(entry.steps)) {
          expect(STEP_KINDS as readonly string[]).toContain(step.kind);
        }
      });

      it("holds well-formed templates naming only parameters it declares", () => {
        const declared = Object.keys(entry.params ?? {});
        const templates = [entry.detail, ...Object.values(entry.steps).map((step) => step.detail)];
        for (const template of templates) {
          for (const name of templateParams(template)) expect(declared).toContain(name);
        }
      });

      it("is the module's entry for it", () => {
        const moduleEntry = CORE_REGISTRY[code as keyof typeof CORE_REGISTRY];
        expect(moduleEntry.title).toBe(entry.title);
        expect(moduleEntry.domain).toBe(entry.domain);
        expect(moduleEntry.retry).toBe(entry.retry);
        expect(moduleEntry.detail).toBe(entry.detail);
        expect(moduleEntry.steps).toEqual(entry.steps);
        expect(moduleEntry.tolerable).toBe(entry.tolerable ?? false);
        expect(isTolerableCode(code)).toBe(entry.tolerable ?? false);
        expect(moduleEntry.stops_batch).toBe(entry.stops_batch ?? false);
        expect(isBatchStoppingCode(code)).toBe(entry.stops_batch ?? false);
      });
    },
  );
});

describe("familyEntries", () => {
  it("gives every code of a family, in the registry's order, and nothing for an unknown one", () => {
    const expected = Object.values(CORE_REGISTRY).filter(
      (entry) => codeFamily(entry.code) === "client",
    );
    expect(familyEntries("client")).toEqual(expected);
    expect(familyEntries("client").length).toBeGreaterThan(0);
    expect(familyEntries("no_such_family")).toEqual([]);
  });

  it("keeps its index whole when a caller changes the list it got", () => {
    const first = familyEntries("request");
    const length = first.length;
    first.pop();
    expect(familyEntries("request")).toHaveLength(length);
  });
});

describe("isTolerableCode", () => {
  it("decides on the code, not on its domain", () => {
    expect(CORE_REGISTRY["run.cancelled"].domain).toBe(
      CORE_REGISTRY["model.content_refused"].domain,
    );
    expect(isTolerableCode("model.content_refused")).toBe(true);
    expect(isTolerableCode("run.cancelled")).toBe(false);
  });

  it("reads an extension code from its own registry, one that does not say being not tolerable", () => {
    const extension = {
      "acme.billing.credit_exhausted": { tolerable: true },
      "acme.config.invalid": { tolerable: false },
      "acme.billing.unstated": {},
    };
    expect(isTolerableCode("acme.billing.credit_exhausted", extension)).toBe(true);
    expect(isTolerableCode("acme.config.invalid", extension)).toBe(false);
    expect(isTolerableCode("acme.billing.unstated", extension)).toBe(false);
    expect(isTolerableCode("acme.billing.credit_exhausted")).toBe(false);
  });

  it("does not let an extension registry change a core code", () => {
    expect(isTolerableCode("run.cancelled", { "run.cancelled": { tolerable: true } })).toBe(false);
  });

  it("tolerates no code that no registry declares, an object's own members included", () => {
    expect(isTolerableCode("acme.billing.unheard_of", {})).toBe(false);
    expect(isTolerableCode("constructor", {})).toBe(false);
  });
});

describe("isBatchStoppingCode", () => {
  it("answers for a spent quota, and not for another failure of the same provider", () => {
    expect(isBatchStoppingCode("account.quota_exhausted")).toBe(true);
    expect(isBatchStoppingCode("provider.quota_exhausted")).toBe(true);
    expect(isTolerableCode("provider.rate_limited")).toBe(true);
    expect(isBatchStoppingCode("provider.rate_limited")).toBe(false);
  });

  it("reads an extension code from its own registry, one that does not say stopping no batch", () => {
    const extension = {
      "acme.billing.credit_exhausted": { tolerable: true, stops_batch: true },
      "acme.storage.unavailable": { tolerable: true, stops_batch: false },
      "acme.storage.slow": { tolerable: true },
    };
    expect(isBatchStoppingCode("acme.billing.credit_exhausted", extension)).toBe(true);
    expect(isBatchStoppingCode("acme.storage.unavailable", extension)).toBe(false);
    expect(isBatchStoppingCode("acme.storage.slow", extension)).toBe(false);
    expect(isBatchStoppingCode("acme.billing.credit_exhausted")).toBe(false);
  });

  it("answers no for a code that is not tolerable, whose failure fails the run", () => {
    const extension = {
      "acme.config.invalid": { tolerable: false, stops_batch: true },
      "acme.config.unstated": { stops_batch: true },
    };
    expect(isBatchStoppingCode("acme.config.invalid", extension)).toBe(false);
    expect(isBatchStoppingCode("acme.config.unstated", extension)).toBe(false);
  });

  it("does not let an extension registry change a core code", () => {
    const extension = { "provider.rate_limited": { tolerable: true, stops_batch: true } };
    expect(isBatchStoppingCode("provider.rate_limited", extension)).toBe(false);
  });
});
