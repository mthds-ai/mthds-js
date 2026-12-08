import { describe, it, expect } from "vitest";
import {
  validateManifest,
  collectAllExportedPipes,
} from "../../../../src/package/manifest/validate.js";
import { MTHDS_STANDARD_VERSION } from "../../../../src/package/manifest/schema.js";
import { parseVersion } from "../../../../src/package/semver.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const minimal = `
[package]
name = "tools"
address = "github.com/acme/tools"
version = "1.0.0"
description = "Useful tools."

[exports.default]
pipes = ["do_thing"]
`;

/** Package fields only — no exports (for testing missing exports) */
const packageOnly = `
[package]
name = "tools"
address = "github.com/acme/tools"
version = "1.0.0"
description = "Useful tools."
`;

function toml(extra: string): string {
  return `${packageOnly}\n${extra}`;
}

// ---------------------------------------------------------------------------
// validateManifest — valid manifests
// ---------------------------------------------------------------------------
describe("validateManifest — valid", () => {
  it("accepts minimal valid manifest", () => {
    const r = validateManifest(minimal);
    expect(r.valid).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.manifest).toBeDefined();
    expect(r.manifest!.package.name).toBe("tools");
    expect(r.manifest!.package.address).toBe("github.com/acme/tools");
    expect(r.manifest!.package.version).toBe("1.0.0");
    expect(r.manifest!.package.description).toBe("Useful tools.");
  });

  it("accepts all optional package fields", () => {
    const raw = `
[package]
name          = "legal_tools"
address       = "github.com/acme/legal-tools"
version       = "0.3.0"
description   = "Legal document analysis methods."
display_name  = "Legal Tools"
authors       = ["ACME <legal@acme.com>", "Bob"]
license       = "MIT"
mthds_version = ">=1.0.0"

[exports.legal]
pipes = ["classify_document"]
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.display_name).toBe("Legal Tools");
    expect(r.manifest!.package.authors).toEqual(["ACME <legal@acme.com>", "Bob"]);
    expect(r.manifest!.package.license).toBe("MIT");
    expect(r.manifest!.package.mthds_version).toBe(">=1.0.0");
  });

  it("accepts flat exports with pipes", () => {
    const raw = toml(`
[exports.legal]
pipes = ["classify_document"]
`);
    const r = validateManifest(raw);
    expect(r.valid).toBe(true);
    expect(r.manifest!.exports!["legal"]!.pipes).toEqual(["classify_document"]);
  });

  it("accepts nested hierarchical exports", () => {
    const raw = toml(`
[exports.legal]
pipes = ["classify_document"]

[exports.legal.contracts]
pipes = ["extract_clause", "analyze_nda"]
`);
    const r = validateManifest(raw);
    expect(r.valid).toBe(true);
    const legal = r.manifest!.exports!["legal"]!;
    expect(legal.pipes).toEqual(["classify_document"]);
    const contracts = legal["contracts"] as { pipes: string[] };
    expect(contracts.pipes).toEqual(["extract_clause", "analyze_nda"]);
  });

  // The complete example of the standard's manifest format, as `v11.1.0` publishes it
  // (mthds/docs/spec/manifest-format.md, "Complete Manifest Example"), copied verbatim:
  // its `mthds_version` floor is the standard's own version, so it passes only once
  // MTHDS_STANDARD_VERSION has followed the cut.
  it("accepts the standard's complete manifest example", () => {
    const raw = `
[package]
name          = "nda_analyzer"
address       = "github.com/acme/legal-tools"
display_name  = "Legal Tools"
version       = "0.3.0"
description   = "Legal document analysis and contract review methods."
authors       = ["ACME Legal Tech <legal@acme.com>"]
license       = "MIT"
mthds_version = ">=11.1.0"
main_pipe     = "analyze_nda"
exclude       = ["drafts/"]
categories    = ["legal", "compliance"]
result_line   = "{{ output.clauses | length }} clauses reviewed"
examples      = ["examples/mutual-nda.json"]

[exports.legal]
pipes = ["classify_document"]

[exports.legal.contracts]
pipes = ["extract_clause", "analyze_nda", "compare_contracts"]

[exports.scoring]
pipes = ["compute_weighted_score"]
`;
    const r = validateManifest(raw);
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.mthds_version).toBe(">=11.1.0");
    expect(r.manifest!.package.categories).toEqual(["legal", "compliance"]);
    expect(r.manifest!.package.result_line).toBe("{{ output.clauses | length }} clauses reviewed");
    expect(r.manifest!.package.examples).toEqual(["examples/mutual-nda.json"]);
  });

  it("accepts valid name", () => {
    const raw = `
[package]
name = "my_tool"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."

[exports.tools]
pipes = ["do_thing"]
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.name).toBe("my_tool");
  });

  it("accepts main_pipe that is listed in exports", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
main_pipe = "classify_document"

[exports.legal]
pipes = ["classify_document", "summarize"]
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.main_pipe).toBe("classify_document");
  });

  it("accepts main_pipe in nested exports", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
main_pipe = "extract_clause"

[exports.legal]
pipes = ["classify_document"]

[exports.legal.contracts]
pipes = ["extract_clause"]
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// validateManifest — invalid manifests
// ---------------------------------------------------------------------------
describe("validateManifest — invalid", () => {
  it("rejects missing [package] section", () => {
    const r = validateManifest("[exports]\n");
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package] section is required"));
  });

  it("rejects missing address", () => {
    const raw = `
[package]
name = "tools"
version = "1.0.0"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.address]"));
  });

  it("rejects missing version", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.version]"));
  });

  it("rejects missing description", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.description]"));
  });

  it("rejects missing name", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.name]"));
  });

  it("rejects invalid name", () => {
    const raw = `
[package]
name = "UPPERCASE"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.name]"));
  });

  it("rejects address without hostname dot", () => {
    const raw = `
[package]
name = "tools"
address = "acme/tools"
version = "1.0.0"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("hostname must contain a dot"));
  });

  it("rejects invalid semver version", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "not-semver"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("valid semver"));
  });

  it("rejects empty description", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = ""
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.description]"));
  });

  it("rejects display_name over 25 chars", () => {
    const longName = "A".repeat(26);
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
display_name = "${longName}"
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("at most 25 characters"));
  });

  it("rejects authors that is not an array", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
authors = "single-string"
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.authors] must be an array"));
  });

  it("rejects license that is not a string", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
license = 42
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("[package.license] must be a string"));
  });

  it("rejects reserved export prefix (native)", () => {
    const raw = toml(`
[exports.native]
pipes = ["do_thing"]
`);
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining('reserved prefix "native"'));
  });

  it("rejects reserved export prefix (mthds)", () => {
    const raw = toml(`
[exports.mthds]
pipes = ["do_thing"]
`);
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining('reserved prefix "mthds"'));
  });

  it("rejects reserved export prefix (pipelex)", () => {
    const raw = toml(`
[exports.pipelex]
pipes = ["do_thing"]
`);
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining('reserved prefix "pipelex"'));
  });

  it("rejects non-snake_case pipe name in exports", () => {
    const raw = toml(`
[exports.legal]
pipes = ["BadName"]
`);
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining('"BadName" must be snake_case'));
  });

  it("rejects any dependencies section with generic error", () => {
    const raw = toml(`
[exports.legal]
pipes = ["do_thing"]

[dependencies]
dep = { address = "github.com/a/b", version = "1.0.0" }
`);
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("not supported"));
  });

  it("rejects malformed TOML", () => {
    const r = validateManifest("this is [[ not valid toml");
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("TOML parse error"));
  });

  it("collects multiple errors at once", () => {
    const raw = `
[package]
name = "tools"
address = "no-dot"
version = "bad"
description = ""
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("accepts a manifest with no exports, as the manifest format allows", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.errors).toEqual([]);
    expect(r.valid).toBe(true);
    expect(r.manifest!.exports).toBeUndefined();
  });

  it("accepts a main_pipe that no export domain lists, since it is auto-exported", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
main_pipe = "review_nda"

[exports.legal]
pipes = ["classify_document"]
`;
    const r = validateManifest(raw);
    expect(r.errors).toEqual([]);
    expect(r.manifest!.package.main_pipe).toBe("review_nda");
  });

  it("accepts a main_pipe with no exports at all", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
main_pipe = "review_nda"
`;
    expect(validateManifest(raw).valid).toBe(true);
  });

  it("still checks an exports section that is present", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."

[exports.native]
pipes = ["NotSnake"]
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("reserved prefix"));
    expect(r.errors).toContainEqual(expect.stringContaining("must be snake_case"));
  });

  it("rejects an exports key that is not a table", () => {
    const raw = `exports = "legal"

[package]
name = "tools"
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContain("[exports] must be a table of export domains.");
  });
});

// ---------------------------------------------------------------------------
// validateManifest — package.mthds_version
//
// The constraint is evaluated against MTHDS_STANDARD_VERSION rather than
// compared to it, so these cases are written relative to the constant and stay
// true across a cut of the standard.
// ---------------------------------------------------------------------------
describe("validateManifest — package.mthds_version", () => {
  const withConstraint = (constraint: string): string => `
[package]
name = "tools"
address = "github.com/acme/tools"
version = "1.0.0"
description = "Useful tools."
mthds_version = ${JSON.stringify(constraint)}

[exports.default]
pipes = ["do_thing"]
`;

  const current = parseVersion(MTHDS_STANDARD_VERSION);
  // Below any standard version this package will plausibly implement, and — unlike
  // decrementing a component — genuinely lower whatever the constant becomes.
  const older = "0.0.1";
  const newerMajor = `${current.major + 1}.0.0`;

  it("accepts a floor the standard version satisfies", () => {
    const r = validateManifest(withConstraint(`>=${older}`));
    expect(r.valid).toBe(true);
  });

  it("accepts an exact match on the standard version", () => {
    const r = validateManifest(withConstraint(`==${MTHDS_STANDARD_VERSION}`));
    expect(r.valid).toBe(true);
  });

  it("accepts a compound constraint bracketing the standard version", () => {
    const r = validateManifest(withConstraint(`>=${MTHDS_STANDARD_VERSION}, <${newerMajor}`));
    expect(r.valid).toBe(true);
  });

  it("accepts a wildcard", () => {
    expect(validateManifest(withConstraint("*")).valid).toBe(true);
  });

  it("rejects a floor above the standard version", () => {
    const r = validateManifest(withConstraint(`>=${newerMajor}`));
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(
      expect.stringContaining(
        `is not satisfied by the MTHDS standard version this implementation implements (${MTHDS_STANDARD_VERSION})`,
      ),
    );
  });

  it("rejects a not-equal excluding the standard version", () => {
    const r = validateManifest(withConstraint(`!=${MTHDS_STANDARD_VERSION}`));
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("is not satisfied"));
  });

  it("rejects a malformed constraint", () => {
    const r = validateManifest(withConstraint("not-a-constraint"));
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("is not a valid version constraint"));
  });

  it("rejects a non-string mthds_version", () => {
    const raw = `
[package]
name = "tools"
address = "github.com/acme/tools"
version = "1.0.0"
description = "Useful tools."
mthds_version = 2

[exports.default]
pipes = ["do_thing"]
`;
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(
      expect.stringContaining("[package.mthds_version] must be a string."),
    );
  });

  it("accepts a manifest with no mthds_version at all", () => {
    expect(validateManifest(minimal).valid).toBe(true);
  });

  // The user-visible consequence of the standard's cut, pinned explicitly: a
  // manifest written against the pre-cut standard installs only if its constraint
  // was an open floor. Written as literals rather than derived from the constant,
  // because the question these ask is what happens to the manifests already
  // published against 1.0.0 — a fixed population that a later cut does not move.
  describe("manifests written against the pre-cut standard", () => {
    it.each(["1.0.0", "==1.0.0", "^1.0.0", "~1.0.0", "1.*", ">=1.0.0, <2.0.0"])(
      "refuses %s, so the installer skips the method",
      (constraint) => {
        const r = validateManifest(withConstraint(constraint));
        expect(r.valid).toBe(false);
        expect(r.errors).toContainEqual(expect.stringContaining("is not satisfied"));
      },
    );

    it.each([">=1.0.0", "*"])("keeps accepting %s", (constraint) => {
      expect(validateManifest(withConstraint(constraint)).valid).toBe(true);
    });
  });

  it("reports a constraint the regex admits but the evaluator cannot compile", () => {
    // The regex allows a prerelease suffix on a partial version; npm's Range does
    // not read it. The two acceptors are deliberately not identical, so this
    // reaches the `malformed` verdict rather than the shape error.
    const r = validateManifest(withConstraint(">=1.0-beta"));
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining("could not be evaluated"));
  });
});

// ---------------------------------------------------------------------------
// collectAllExportedPipes
// ---------------------------------------------------------------------------
describe("collectAllExportedPipes", () => {
  it("collects pipes from flat exports", () => {
    const exports = {
      legal: { pipes: ["classify", "summarize"] },
    };
    expect(collectAllExportedPipes(exports)).toEqual(["classify", "summarize"]);
  });

  it("collects pipes from nested exports", () => {
    const exports = {
      legal: {
        pipes: ["classify"],
        contracts: { pipes: ["extract_clause", "analyze_nda"] },
      },
    };
    const pipes = collectAllExportedPipes(exports);
    expect(pipes).toContain("classify");
    expect(pipes).toContain("extract_clause");
    expect(pipes).toContain("analyze_nda");
    expect(pipes).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// validateManifest — package.exclude
// ---------------------------------------------------------------------------
describe("validateManifest — package.exclude", () => {
  const withExclude = (value: string): string =>
    minimal.replace("[package]\n", `[package]\nexclude = ${value}\n`);

  it("accepts a list of patterns", () => {
    const r = validateManifest(withExclude('["samples/", "!keep.csv"]'));
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.exclude).toEqual(["samples/", "!keep.csv"]);
  });

  it("rejects a pattern holding a line break, and a value that is not a list of strings", () => {
    for (const value of ['["a\\rb"]', '"samples/"', "[1]"]) {
      const r = validateManifest(withExclude(value));
      expect(r.valid).toBe(false);
      expect(r.errors).toContainEqual(expect.stringContaining("[package.exclude]"));
    }
  });
});

// ---------------------------------------------------------------------------
// validateManifest — package.categories
// ---------------------------------------------------------------------------
describe("validateManifest — package.categories", () => {
  const withCategories = (value: string): string =>
    minimal.replace("[package]\n", `[package]\ncategories = ${value}\n`);

  it("accepts a list of slugs, and leaves it on the manifest", () => {
    const r = validateManifest(withCategories('["legal", "customer-support"]'));
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.categories).toEqual(["legal", "customer-support"]);
  });

  it("leaves categories off a manifest that declares none", () => {
    const r = validateManifest(minimal);
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.categories).toBeUndefined();
  });

  it("accepts an empty array", () => {
    const r = validateManifest(withCategories("[]"));
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.categories).toEqual([]);
  });

  it("accepts a repeated entry", () => {
    const r = validateManifest(withCategories('["legal", "legal"]'));
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.categories).toEqual(["legal", "legal"]);
  });

  it("accepts a value no list names, when the pattern admits it", () => {
    const r = validateManifest(withCategories('["no-catalog-knows-this", "3d-printing"]'));
    expect(r.valid).toBe(true);
  });

  it.each(["Legal", "customer_support", "customer--support", "-legal", "legal-", "", "legal\n"])(
    "rejects the entry %j, naming it",
    (slug) => {
      const r = validateManifest(withCategories(JSON.stringify(["finance", slug])));
      expect(r.valid).toBe(false);
      expect(r.errors).toContainEqual(expect.stringContaining("[package.categories]"));
      expect(r.errors).toContainEqual(expect.stringContaining(JSON.stringify(slug)));
    },
  );

  it("reports each entry that breaks the pattern", () => {
    const r = validateManifest(withCategories('["Legal", "finance", "customer_support"]'));
    expect(r.valid).toBe(false);
    expect(r.errors).toHaveLength(2);
  });

  it("rejects a value that is not a list of strings", () => {
    for (const value of ['"legal"', "[1]", '[["legal"]]']) {
      const r = validateManifest(withCategories(value));
      expect(r.valid).toBe(false);
      expect(r.errors).toContainEqual(expect.stringContaining("[package.categories]"));
    }
  });
});

// ---------------------------------------------------------------------------
// validateManifest — package.result_line and package.examples
// ---------------------------------------------------------------------------

describe("validateManifest — package.result_line and package.examples", () => {
  const withKeys = (lines: string): string =>
    minimal.replace("[package]\n", `[package]\n${lines}\n`);
  const RESULT_LINE =
    "{{ output.clauses | selectattr('verdict', 'equalto', 'negotiate') | list | length }} to negotiate";

  it("carries both keys beside main_pipe, as written", () => {
    const r = validateManifest(
      withKeys(
        `main_pipe = "do_thing"\nresult_line = "${RESULT_LINE}"\nexamples = ["examples/a.json", "examples/b.json"]`,
      ),
    );
    expect(r.errors).toEqual([]);
    expect(r.manifest!.package.result_line).toBe(RESULT_LINE);
    expect(r.manifest!.package.examples).toEqual(["examples/a.json", "examples/b.json"]);
  });

  it("leaves both keys off a manifest that declares neither", () => {
    const r = validateManifest(withKeys('main_pipe = "do_thing"'));
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.result_line).toBeUndefined();
    expect(r.manifest!.package.examples).toBeUndefined();
  });

  it("accepts an empty examples array without main_pipe, carrying it as written", () => {
    const r = validateManifest(withKeys("examples = []"));
    expect(r.valid).toBe(true);
    expect(r.manifest!.package.examples).toEqual([]);
  });

  it.each([
    [
      "a result line with no main pipe to read",
      'result_line = "{{ output.total }} due"',
      "requires [package.main_pipe]",
    ],
    [
      "examples with no main pipe to fill",
      'examples = ["examples/a.json"]',
      "requires [package.main_pipe]",
    ],
    ["an empty result line", 'main_pipe = "do_thing"\nresult_line = ""', "must not be empty"],
    [
      "a result line of white space only",
      'main_pipe = "do_thing"\nresult_line = " \\n "',
      "must not be empty",
    ],
    [
      "a result line that is not a string",
      'main_pipe = "do_thing"\nresult_line = 3',
      "must be a string",
    ],
    [
      "examples that are not an array",
      'main_pipe = "do_thing"\nexamples = "examples/a.json"',
      "must be an array of strings",
    ],
    [
      "an example entry that is not a string",
      'main_pipe = "do_thing"\nexamples = [3]',
      "must contain only strings",
    ],
  ])("rejects %s", (_topic, lines, message) => {
    const r = validateManifest(withKeys(lines));
    expect(r.valid).toBe(false);
    expect(r.errors).toContainEqual(expect.stringContaining(message));
  });

  it("reports every presentation fault at once", () => {
    const r = validateManifest(withKeys('result_line = " "\nexamples = ["examples/a.json"]'));
    expect(r.valid).toBe(false);
    expect(r.errors).toHaveLength(3);
  });

  it("leaves the template and the example files to the runtime", () => {
    const r = validateManifest(
      withKeys(
        'main_pipe = "do_thing"\nresult_line = "{{ counterparty "\nexamples = ["inputs.json"]',
      ),
    );
    expect(r.errors).toEqual([]);
  });
});

describe("validateManifest — a main_pipe of the wrong type", () => {
  it("refuses a table whose keys shadow toString and valueOf without throwing", () => {
    const raw = minimal.replace(
      "[package]\n",
      '[package]\nmain_pipe = { toString = 1, valueOf = 1 }\nresult_line = "{{ output.total }} due"\n',
    );
    const r = validateManifest(raw);
    expect(r.valid).toBe(false);
    expect(r.errors).toContain("[package.main_pipe] must be a string.");
    expect(r.errors).not.toContainEqual(expect.stringContaining("requires [package.main_pipe]"));
  });
});

describe("validateManifest — presentation keys of the wrong type without main_pipe", () => {
  it.each([
    [
      "a result line that is not a string",
      "result_line = 3",
      "[package.result_line] must be a string.",
    ],
    [
      "examples that are not an array",
      'examples = "examples/a.json"',
      "[package.examples] must be an array of strings.",
    ],
    [
      "an example entry that is not a string",
      "examples = [3]",
      "[package.examples] must contain only strings.",
    ],
  ])("reports both the type and the missing main_pipe for %s", (_topic, line, typeError) => {
    const r = validateManifest(minimal.replace("[package]\n", `[package]\n${line}\n`));
    expect(r.valid).toBe(false);
    expect(r.errors).toContain(typeError);
    expect(r.errors).toContainEqual(expect.stringContaining("requires [package.main_pipe]"));
    expect(r.errors).toHaveLength(2);
  });
});
