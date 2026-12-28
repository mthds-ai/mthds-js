import { describe, it, expect } from "vitest";
import {
  parseMethodsToml,
  serializeManifestToToml,
} from "../../../../src/package/manifest/parser.js";
import { ManifestParseError, ManifestValidationError } from "../../../../src/package/exceptions.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const MINIMAL_TOML = `
[package]
address = "github.com/acme/tools"
version = "1.0.0"
description = "Useful tools."
`;

function toml(extra: string): string {
  return `${MINIMAL_TOML}\n${extra}`;
}

// ---------------------------------------------------------------------------
// parseMethodsToml — valid manifests
// ---------------------------------------------------------------------------
describe("parseMethodsToml — valid", () => {
  it("parses minimal manifest", () => {
    const manifest = parseMethodsToml(MINIMAL_TOML);
    expect(manifest.address).toBe("github.com/acme/tools");
    expect(manifest.version).toBe("1.0.0");
    expect(manifest.description).toBe("Useful tools.");
    expect(manifest.authors).toEqual([]);
    expect(manifest.exports).toEqual({});
  });

  it("parses all optional package fields", () => {
    const raw = `
[package]
address       = "github.com/acme/legal-tools"
version       = "0.3.0"
description   = "Legal document analysis methods."
display_name  = "Legal Tools"
authors       = ["ACME <legal@acme.com>", "Bob"]
license       = "MIT"
mthds_version = ">=1.0.0"
`;
    const manifest = parseMethodsToml(raw);
    expect(manifest.displayName).toBe("Legal Tools");
    expect(manifest.authors).toEqual(["ACME <legal@acme.com>", "Bob"]);
    expect(manifest.license).toBe("MIT");
    expect(manifest.mthdsVersion).toBe(">=1.0.0");
  });

  it("parses flat exports", () => {
    const raw = toml(`
[exports.legal]
pipes = ["classify_document"]
`);
    const manifest = parseMethodsToml(raw);
    expect(manifest.exports["legal"]).toEqual({ pipes: ["classify_document"] });
  });

  it("parses nested hierarchical exports into flat dotted keys", () => {
    const raw = toml(`
[exports.legal]
pipes = ["classify_document"]

[exports.legal.contracts]
pipes = ["extract_clause", "analyze_nda"]
`);
    const manifest = parseMethodsToml(raw);
    expect(manifest.exports["legal"]).toEqual({ pipes: ["classify_document"] });
    expect(manifest.exports["legal.contracts"]).toEqual({
      pipes: ["extract_clause", "analyze_nda"],
    });
  });

  it("parses prerelease version", () => {
    const raw = `
[package]
address = "github.com/acme/tools"
version = "1.0.0-beta.1"
description = "Test."
`;
    const manifest = parseMethodsToml(raw);
    expect(manifest.version).toBe("1.0.0-beta.1");
  });

  it("parses version with build metadata", () => {
    const raw = `
[package]
address = "github.com/acme/tools"
version = "1.0.0+build.42"
description = "Test."
`;
    const manifest = parseMethodsToml(raw);
    expect(manifest.version).toBe("1.0.0+build.42");
  });

  it("parses complete spec example", () => {
    const raw = `
[package]
address       = "github.com/acme/legal-tools"
version       = "0.3.0"
description   = "Legal document analysis methods."
display_name  = "Legal Tools"
authors       = ["ACME <legal@acme.com>"]
license       = "MIT"
mthds_version = ">=1.0.0"

[exports.legal]
pipes = ["classify_document"]

[exports.legal.contracts]
pipes = ["extract_clause", "analyze_nda"]
`;
    const manifest = parseMethodsToml(raw);
    expect(manifest.address).toBe("github.com/acme/legal-tools");
    expect(Object.keys(manifest.exports)).toContain("legal");
    expect(Object.keys(manifest.exports)).toContain("legal.contracts");
  });
});

// ---------------------------------------------------------------------------
// parseMethodsToml — invalid manifests
// ---------------------------------------------------------------------------
describe("parseMethodsToml — invalid", () => {
  it("throws ManifestParseError for invalid TOML syntax", () => {
    expect(() => parseMethodsToml("this is [[ not valid toml")).toThrow(ManifestParseError);
  });

  it("throws ManifestValidationError for missing [package]", () => {
    expect(() => parseMethodsToml("[exports.legal]\npipes = []\n")).toThrow(
      ManifestValidationError,
    );
  });

  it("throws ManifestValidationError for missing address", () => {
    const raw = `
[package]
version = "1.0.0"
description = "Test."
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for invalid address", () => {
    const raw = `
[package]
address = "no-dot/repo"
version = "1.0.0"
description = "Test."
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for missing version", () => {
    const raw = `
[package]
address = "github.com/a/b"
description = "Test."
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for invalid semver version", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "not-semver"
description = "Test."
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for missing description", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for empty description", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "  "
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for display_name over 128 chars", () => {
    const longName = "A".repeat(129);
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
display_name = "${longName}"
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for non-array authors", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
authors = "single-string"
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for non-string license", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
license = 42
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for reserved export domain (native)", () => {
    const raw = toml(`
[exports.native]
pipes = ["do_thing"]
`);
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/reserved/);
  });

  it("throws ManifestValidationError for reserved export domain (mthds)", () => {
    const raw = toml(`
[exports.mthds]
pipes = ["do_thing"]
`);
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for reserved export domain (pipelex)", () => {
    const raw = toml(`
[exports.pipelex]
pipes = ["do_thing"]
`);
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });

  it("throws ManifestValidationError for non-snake_case pipe name", () => {
    const raw = toml(`
[exports.legal]
pipes = ["BadName"]
`);
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/snake_case/);
  });

  it("throws ManifestValidationError for any dependencies section", () => {
    const raw = toml(`
[dependencies]
dep = { address = "github.com/a/b", version = "1.0.0" }
`);
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/dependencies/);
  });

  it("throws ManifestValidationError for unknown top-level section", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "Test."

[unknown_section]
foo = "bar"
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/Unknown sections/);
  });

  it("throws ManifestValidationError for unknown keys in [package] (e.g. typo 'licence')", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
licence = "MIT"
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/Unknown keys in \[package\]/);
    expect(() => parseMethodsToml(raw)).toThrow(/licence/);
  });

  it("throws ManifestValidationError for multiple unknown keys in [package]", () => {
    const raw = `
[package]
address = "github.com/a/b"
version = "1.0.0"
description = "Test."
licence = "MIT"
homepage = "https://example.com"
`;
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/homepage/);
    expect(() => parseMethodsToml(raw)).toThrow(/licence/);
  });

  it("throws ManifestValidationError for dependencies even with extra keys", () => {
    const raw = toml(`
[dependencies.dep]
address = "github.com/a/b"
version = "^1.0.0"
branch = "main"
`);
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/dependencies/);
  });

  it("throws ManifestValidationError for invalid domain path in exports", () => {
    const raw = toml(`
[exports.INVALID]
pipes = ["some_pipe"]
`);
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
  });
});

// ---------------------------------------------------------------------------
// serializeManifestToToml
// ---------------------------------------------------------------------------
describe("a main_pipe is listed under [exports]", () => {
  const withMainPipe = (exports: string) => `
[package]
address = "github.com/acme/tools"
version = "1.0.0"
description = "Useful tools."
main_pipe = "review_nda"
${exports}`;

  it("reads one that a nested domain lists", () => {
    const manifest = parseMethodsToml(
      withMainPipe('[exports.legal.contracts]\npipes = ["review_nda"]\n'),
    );
    expect(manifest.mainPipe).toBe("review_nda");
  });

  it.each([
    ["no exports at all", ""],
    ["a domain listing other pipes", '[exports.legal]\npipes = ["compare_nda"]\n'],
  ])("refuses one with %s", (_topic, exports) => {
    expect(() => parseMethodsToml(withMainPipe(exports))).toThrow(
      '"review_nda" is not listed in any domain under [exports]',
    );
  });
});

describe("serializeManifestToToml", () => {
  it("serializes minimal manifest", () => {
    const manifest = parseMethodsToml(MINIMAL_TOML);
    const output = serializeManifestToToml(manifest);
    expect(output).toContain("github.com/acme/tools");
    expect(output).toContain("1.0.0");
    expect(output).toContain("Useful tools.");
  });

  it("serializes name and main_pipe when present", () => {
    const raw = `
[package]
address = "github.com/acme/tools"
version = "1.0.0"
description = "Useful tools."
name = "acme_tools"
main_pipe = "classify_document"

[exports.legal]
pipes = ["classify_document"]
`;
    const manifest = parseMethodsToml(raw);
    const output = serializeManifestToToml(manifest);
    expect(output).toContain('name = "acme_tools"');
    expect(output).toContain('main_pipe = "classify_document"');
  });

  it("serializes exports as nested TOML tables", () => {
    const raw = toml(`
[exports.legal.contracts]
pipes = ["extract_clause"]
`);
    const manifest = parseMethodsToml(raw);
    const output = serializeManifestToToml(manifest);
    expect(output).toContain("exports");
    expect(output).toContain("extract_clause");
  });

  it("round-trips: parse -> serialize -> parse produces same data", () => {
    const raw = `
[package]
address       = "github.com/acme/legal-tools"
version       = "0.3.0"
description   = "Legal document analysis methods."
display_name  = "Legal Tools"
authors       = ["ACME <legal@acme.com>"]
license       = "MIT"
name          = "legal_tools"
main_pipe     = "classify_document"

[exports.legal]
pipes = ["classify_document"]

[exports.legal.contracts]
pipes = ["extract_clause", "analyze_nda"]
`;
    const first = parseMethodsToml(raw);
    const serialized = serializeManifestToToml(first);
    const second = parseMethodsToml(serialized);

    expect(second.address).toBe(first.address);
    expect(second.version).toBe(first.version);
    expect(second.description).toBe(first.description);
    expect(second.displayName).toBe(first.displayName);
    expect(second.authors).toEqual(first.authors);
    expect(second.license).toBe(first.license);
    expect(second.name).toBe(first.name);
    expect(second.mainPipe).toBe(first.mainPipe);
    expect(second.exports).toEqual(first.exports);
  });
});

// ---------------------------------------------------------------------------
// [package] exclude
// ---------------------------------------------------------------------------
describe("parseMethodsToml — exclude", () => {
  const withExclude = (value: string): string =>
    MINIMAL_TOML.replace("[package]\n", `[package]\nexclude = ${value}\n`);

  it("reads the patterns and serializes them back", () => {
    const manifest = parseMethodsToml(withExclude('["samples/", "*.psd"]'));
    expect(manifest.exclude).toEqual(["samples/", "*.psd"]);
    expect(parseMethodsToml(serializeManifestToToml(manifest)).exclude).toEqual([
      "samples/",
      "*.psd",
    ]);
  });

  it("leaves exclude out when the manifest has none", () => {
    expect(parseMethodsToml(MINIMAL_TOML).exclude).toBeUndefined();
  });

  it("refuses a pattern holding a line break, or exclude that is not a list of strings", () => {
    expect(() => parseMethodsToml(withExclude('["a\\nb"]'))).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(withExclude('"samples/"'))).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(withExclude("[1]"))).toThrow(ManifestValidationError);
  });
});

// ---------------------------------------------------------------------------
// [package] categories
// ---------------------------------------------------------------------------
describe("parseMethodsToml — categories", () => {
  const withCategories = (value: string): string =>
    MINIMAL_TOML.replace("[package]\n", `[package]\ncategories = ${value}\n`);

  it("reads the categories and serializes them back", () => {
    const manifest = parseMethodsToml(withCategories('["legal", "customer-support"]'));
    expect(manifest.categories).toEqual(["legal", "customer-support"]);
    expect(serializeManifestToToml(manifest)).toContain(
      'categories = [ "legal", "customer-support" ]',
    );
    expect(parseMethodsToml(serializeManifestToToml(manifest)).categories).toEqual([
      "legal",
      "customer-support",
    ]);
  });

  it("leaves categories out when the manifest has none, and writes none back", () => {
    const manifest = parseMethodsToml(MINIMAL_TOML);
    expect(manifest.categories).toBeUndefined();
    expect(serializeManifestToToml(manifest)).not.toContain("categories");
  });

  it("accepts an empty array, and carries it as written", () => {
    const manifest = parseMethodsToml(withCategories("[]"));
    expect(manifest.categories).toEqual([]);
    expect(parseMethodsToml(serializeManifestToToml(manifest)).categories).toEqual([]);
  });

  it("accepts a repeated entry, and carries it as written", () => {
    const manifest = parseMethodsToml(withCategories('["legal", "finance", "legal"]'));
    expect(manifest.categories).toEqual(["legal", "finance", "legal"]);
    expect(parseMethodsToml(serializeManifestToToml(manifest)).categories).toEqual([
      "legal",
      "finance",
      "legal",
    ]);
  });

  it("keeps the order the manifest writes", () => {
    const manifest = parseMethodsToml(withCategories('["sales", "legal"]'));
    expect(parseMethodsToml(serializeManifestToToml(manifest)).categories).toEqual([
      "sales",
      "legal",
    ]);
  });

  it.each(["no-catalog-knows-this", "3d-printing", "2026", "a", "a-1-b"])(
    "accepts %s, a value no list names but the pattern admits",
    (slug) => {
      expect(parseMethodsToml(withCategories(JSON.stringify([slug]))).categories).toEqual([slug]);
    },
  );

  it.each([
    ["an uppercase letter", "Legal"],
    ["an underscore", "customer_support"],
    ["a doubled hyphen", "customer--support"],
    ["a leading hyphen", "-legal"],
    ["a trailing hyphen", "legal-"],
    ["nothing at all", ""],
    ["a space", "customer support"],
    ["a line break after a valid slug", "legal\n"],
    ["a line break before a valid slug", "\nlegal"],
    ["a letter outside ASCII", "légal"],
    ["a dot", "legal.contracts"],
  ])("refuses an entry holding %s", (_topic, slug) => {
    const raw = withCategories(JSON.stringify(["finance", slug]));
    expect(() => parseMethodsToml(raw)).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(raw)).toThrow(/\[package\.categories\]/);
    expect(() => parseMethodsToml(raw)).toThrow(JSON.stringify(slug));
  });

  it("refuses categories that is not a list of strings", () => {
    expect(() => parseMethodsToml(withCategories('"legal"'))).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(withCategories("[1]"))).toThrow(ManifestValidationError);
    expect(() => parseMethodsToml(withCategories('[["legal"]]'))).toThrow(ManifestValidationError);
  });
});

// ---------------------------------------------------------------------------
// [package] result_line and examples
// ---------------------------------------------------------------------------

describe("parseMethodsToml — result_line and examples", () => {
  const RESULT_LINE =
    "{{ output.clauses | selectattr('verdict', 'equalto', 'negotiate') | list | length }} to negotiate";
  const withKeys = (lines: string): string =>
    `${MINIMAL_TOML.replace("[package]\n", `[package]\n${lines}\n`)}\n[exports.legal]\npipes = ["review_nda"]\n`;

  function refusal(raw: string): ManifestValidationError {
    try {
      parseMethodsToml(raw);
    } catch (err) {
      if (err instanceof ManifestValidationError) return err;
      throw err;
    }
    throw new Error("the manifest was accepted");
  }

  it("reads both keys beside main_pipe and serializes them back as written", () => {
    const manifest = parseMethodsToml(
      withKeys(
        `main_pipe = "review_nda"\nresult_line = "${RESULT_LINE}"\nexamples = ["examples/mutual-nda.json", "examples/b.json"]`,
      ),
    );
    expect(manifest.resultLine).toBe(RESULT_LINE);
    expect(manifest.examples).toEqual(["examples/mutual-nda.json", "examples/b.json"]);
    expect(parseMethodsToml(serializeManifestToToml(manifest))).toEqual(manifest);
  });

  it("leaves both keys out when the manifest declares neither, and writes neither back", () => {
    const manifest = parseMethodsToml(withKeys('main_pipe = "review_nda"'));
    expect(manifest.resultLine).toBeUndefined();
    expect(manifest.examples).toBeUndefined();
    const output = serializeManifestToToml(manifest);
    expect(output).not.toContain("result_line");
    expect(output).not.toContain("examples");
  });

  it("accepts an empty examples array without main_pipe, carrying it as written", () => {
    const manifest = parseMethodsToml(withKeys("examples = []"));
    expect(manifest.examples).toEqual([]);
    expect(parseMethodsToml(serializeManifestToToml(manifest)).examples).toEqual([]);
  });

  it.each([
    [
      "a result line with no main pipe to read",
      'result_line = "{{ output.total }} due"',
      "result_line_without_main_pipe",
    ],
    ["an empty result line", 'main_pipe = "review_nda"\nresult_line = ""', "result_line_invalid"],
    [
      "a result line of white space only",
      'main_pipe = "review_nda"\nresult_line = " \\n "',
      "result_line_invalid",
    ],
    [
      "a blank result line with no main pipe, refused for the blank first",
      'result_line = " "',
      "result_line_invalid",
    ],
    [
      "examples with no main pipe to fill",
      'examples = ["examples/mutual-nda.json"]',
      "examples_without_main_pipe",
    ],
  ])("refuses %s, naming the reason", (_topic, lines, reason) => {
    expect(refusal(withKeys(lines)).reason).toBe(reason);
  });

  it.each([
    ["a result line that is not a string", 'main_pipe = "review_nda"\nresult_line = 3'],
    ["examples that are not an array", 'main_pipe = "review_nda"\nexamples = "examples/a.json"'],
    ["an example entry that is not a string", 'main_pipe = "review_nda"\nexamples = [3]'],
  ])("refuses %s with no reason of the format's", (_topic, lines) => {
    expect(refusal(withKeys(lines)).reason).toBeUndefined();
  });

  it("leaves the template and the example files to the runtime", () => {
    const manifest = parseMethodsToml(
      withKeys(
        'main_pipe = "review_nda"\nresult_line = "{{ counterparty "\nexamples = ["inputs.json"]',
      ),
    );
    expect(manifest.resultLine).toBe("{{ counterparty ");
    expect(manifest.examples).toEqual(["inputs.json"]);
  });
});
