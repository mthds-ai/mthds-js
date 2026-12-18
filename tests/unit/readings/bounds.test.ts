/**
 * The default readings stay bounded on a method that reuses pipes, start where a run starts when
 * a manifest names the main pipe, and never copy a bundle's text into a diagnostic.
 */

import { describe, expect, it } from "vitest";
import {
  defaultReadings,
  READINGS_MAX_DEPTH,
  READINGS_MAX_SITES,
  resolveManifestMainPipe,
} from "../../../src/readings/index.js";
import type { MethodReadings } from "../../../src/readings/index.js";

/** Pipes `l0`…`l<levels>`, each a sequence running the next level twice, the last a PipeLLM: 2^(levels+1) - 1 sites. */
function doubling(levels: number, mainPipe: string | null = "l0"): string {
  let text = `domain = "deep"\n${mainPipe === null ? "" : `main_pipe = "${mainPipe}"\n`}\n`;
  for (let level = 0; level < levels; level += 1) {
    text += `[pipe.l${level}]\ntype = "PipeSequence"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nsteps = [\n  { pipe = "l${level + 1}", result = "text" },\n  { pipe = "l${level + 1}", result = "text" },\n]\n\n`;
  }
  return `${text}[pipe.l${levels}]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nprompt = "x @text"\n`;
}

const codes = (readings: MethodReadings) =>
  readings.diagnostics.map((diagnostic) => diagnostic.code);

const summarize = (domain: string) =>
  `domain = "${domain}"\n[pipe.summarize]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nprompt = "x @text"\n`;

/** Pipes `l0`…`l<levels>`, each a single-step sequence, or a PipeBatch, running the next. */
function chain(levels: number, kind: "sequence" | "batch"): string {
  let text = `domain = "deep"\nmain_pipe = "l0"\n\n`;
  for (let level = 0; level < levels; level += 1) {
    text +=
      kind === "sequence"
        ? `[pipe.l${level}]\ntype = "PipeSequence"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nsteps = [ { pipe = "l${level + 1}", result = "text" } ]\n\n`
        : `[pipe.l${level}]\ntype = "PipeBatch"\ndescription = "x"\ninputs = { texts = "Text[]" }\noutput = "Text[]"\nbranch_pipe_code = "l${level + 1}"\ninput_list_name = "texts"\ninput_item_name = "texts"\n\n`;
  }
  return `${text}[pipe.l${levels}]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { texts = "Text" }\noutput = "Text"\nprompt = "x @texts"\n`;
}

describe("the cap on depth", () => {
  for (const kind of ["sequence", "batch"] as const) {
    it(`reads a chain of a thousand nested ${kind}s up to the cap, well under a second`, () => {
      const started = performance.now();
      const readings = defaultReadings({ bundles: [chain(1000, kind)] });
      expect(performance.now() - started).toBeLessThan(1000);
      expect(Object.keys(readings.sites)).toHaveLength(READINGS_MAX_DEPTH + 1);
      const truncated = readings.diagnostics.filter((d) => d.code === "readings-truncated");
      expect(truncated).toHaveLength(1);
      expect(truncated[0].message).toContain(`${READINGS_MAX_DEPTH} levels of nesting`);
      expect(truncated[0].path?.split("/")).toHaveLength(READINGS_MAX_DEPTH + 2);
      // The pipes below the cap still read, each as a method of its own.
      expect(Object.keys(readings.pipes)).toHaveLength(1001);
    });
  }
});

describe("linear passes", () => {
  it("reads nested batches under the default caps well under a second", () => {
    const started = performance.now();
    const readings = defaultReadings({ bundles: [chain(READINGS_MAX_DEPTH, "batch")] });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(readings.diagnostics).toEqual([]);
    expect(readings.sites["deep.l0"].asOneStep?.stage.source).toEqual({
      from: "derived",
      rule: "stage.writes-main-output",
    });
  });

  it("follows a thread through thousands of batch steps well under a second", () => {
    const steps =
      '  { pipe = "summarize", batch_over = "texts", batch_as = "text", result = "texts" },\n'.repeat(
        4000,
      );
    const bundle = `domain = "d"\nmain_pipe = "main"\n[pipe.main]\ntype = "PipeSequence"\ndescription = "x"\ninputs = { texts = "Text[]" }\noutput = "Text[]"\nsteps = [\n${steps}]\n\n${summarize("d").replace('domain = "d"\n', "")}`;
    const started = performance.now();
    const readings = defaultReadings({ bundles: [bundle] }, { maxSites: 10_000 });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(readings.diagnostics).toEqual([]);
    expect(readings.thread).toHaveLength(12_001);
  });
});

describe("the cap on sites", () => {
  it("reads a 14-level doubling bundle well under a second, and says it stopped", () => {
    const started = performance.now();
    const readings = defaultReadings({ bundles: [doubling(14)] });
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(1000);
    expect(Object.keys(readings.sites)).toHaveLength(READINGS_MAX_SITES);
    const truncated = readings.diagnostics.filter((d) => d.code === "readings-truncated");
    expect(truncated).toHaveLength(1);
    expect(truncated[0].severity).toBe("warning");
    expect(truncated[0].message).toContain(`${READINGS_MAX_SITES} sites`);
    expect(truncated[0].path).toMatch(/^deep\.l0\//);
    expect(readings.mainPipe).toBe("deep.l0");
  });

  it("reads a method under the cap whole, with no diagnostic", () => {
    const readings = defaultReadings({ bundles: [doubling(9)] });
    expect(Object.keys(readings.sites)).toHaveLength(2 ** 10 - 1);
    expect(readings.diagnostics).toEqual([]);
  });

  it("takes the cap a caller asks for, and keeps that many sites", () => {
    const readings = defaultReadings({ bundles: [doubling(3)] }, { maxSites: 5 });
    expect(Object.keys(readings.sites)).toHaveLength(5);
    expect(codes(readings)).toEqual(["readings-truncated"]);
    expect(readings.diagnostics[0].message).toContain("the 5 sites first met");
    // Every site kept still reads, and the pipes the main pipe never runs are not read.
    for (const site of Object.values(readings.sites)) expect(site.stage).toBeDefined();
    const uncapped = defaultReadings({ bundles: [doubling(3)] }, { maxSites: 15 });
    expect(Object.keys(uncapped.sites)).toHaveLength(15);
    expect(uncapped.diagnostics).toEqual([]);
  });

  it("counts the reads of the pipes the main pipe never runs", () => {
    // The main pipe runs nothing else; l0…l12 each read as a method of their own.
    const bundle = `${doubling(12, "lone")}\n[pipe.lone]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nprompt = "x @text"\n`;
    const readings = defaultReadings({ bundles: [bundle] }, { maxSites: 4 });
    expect(Object.keys(readings.sites)).toEqual(["deep.lone"]);
    expect(codes(readings)).toEqual(["readings-truncated"]);
    expect(readings.diagnostics[0].path).toBeUndefined();
    expect(readings.diagnostics[0].message).toContain("main pipe's 1 sites are kept");
    // The pipes read before the cap keep their readings, the others are left out.
    expect(Object.keys(readings.pipes)).toEqual(["deep.lone", "deep.l0", "deep.l1", "deep.l2"]);
  });

  it("refuses a cap that is not a positive integer", () => {
    for (const maxSites of [0, -1, 1.5, Number.NaN])
      expect(() => defaultReadings({ bundles: [doubling(1)] }, { maxSites })).toThrow(RangeError);
  });
});

describe("a main pipe naming no entry", () => {
  it("reads no site and no input, and every pipe as its own main pipe", () => {
    const readings = defaultReadings({ bundles: [doubling(2)], mainPipe: null });
    expect(readings.mainPipe).toBeNull();
    expect(readings.sites).toEqual({});
    expect(readings.inputs).toEqual([]);
    expect(codes(readings)).toEqual(["missing-main-pipe"]);
    expect(Object.keys(readings.pipes).sort()).toEqual(["deep.l0", "deep.l1", "deep.l2"]);
    for (const pipe of Object.values(readings.pipes)) expect(pipe.sites).toEqual([]);
  });

  it("reads every pipe of a doubling bundle, each controller alone", () => {
    const readings = defaultReadings({ bundles: [doubling(14)], mainPipe: null });
    expect(Object.keys(readings.pipes)).toHaveLength(15);
    expect(codes(readings)).toEqual(["missing-main-pipe"]);
    expect(readings.pipes["deep.l0"].stage).toEqual({
      value: null,
      source: { from: "derived", rule: "stage.group" },
    });
    expect(readings.pipes["deep.l14"].stage).toEqual({
      value: "drafting",
      source: { from: "derived", rule: "stage.writes-main-output" },
    });
  });

  it("is the bundles' own main pipe when undefined", () => {
    expect(defaultReadings({ bundles: [doubling(2)] }).mainPipe).toBe("deep.l0");
  });
});

describe("the main pipe a manifest names", () => {
  const bundles = [summarize("alpha"), summarize("beta")];
  const manifest = (exports: string, mainPipe = 'main_pipe = "summarize"\n') =>
    `[package]\n${mainPipe}${exports}`;
  const ALPHA = '[exports.alpha]\npipes = ["summarize"]\n';
  const BETA = '[exports.beta]\npipes = ["summarize"]\n';

  it("resolves a bare code through the one exporting domain that defines it", () => {
    expect(resolveManifestMainPipe(manifest(ALPHA), bundles)).toEqual({
      mainPipe: "alpha.summarize",
      diagnostics: [],
    });
    const readings = defaultReadings({ bundles, manifest: manifest(ALPHA) });
    expect(readings.mainPipe).toBe("alpha.summarize");
    expect(readings.diagnostics).toEqual([]);
  });

  it("reads a nested exports table as a dotted domain", () => {
    const nested = [summarize("legal.contracts"), summarize("beta")];
    const text = manifest('[exports.legal.contracts]\npipes = ["summarize"]\n');
    expect(resolveManifestMainPipe(text, nested).mainPipe).toBe("legal.contracts.summarize");
  });

  it("reads an exports table nested thousands deep without exhausting the stack", () => {
    const path = Array.from({ length: 3000 }, () => "a").join(".");
    const deep = [summarize(path)];
    const text = manifest(`[exports.${path}]\npipes = ["summarize"]\n`);
    expect(resolveManifestMainPipe(text, deep).mainPipe).toBe(`${path}.summarize`);
  });

  it("gives no entry for a manifest naming no main pipe", () => {
    const readings = defaultReadings({ bundles, manifest: manifest(ALPHA, "") });
    expect(readings.mainPipe).toBeNull();
    expect(readings.sites).toEqual({});
    expect(codes(readings)).toEqual(["missing-main-pipe"]);
    expect(readings.diagnostics[0].message).toContain("METHODS.toml declares no main_pipe");
  });

  it("gives no entry where a run would be refused, with the runner's reason", () => {
    const refused: [string, string, readonly string[]][] = [
      // Several exporting domains define it: ambiguous.
      [manifest(ALPHA + BETA), "ambiguous-main-pipe", bundles],
      // The exporting domain does not define it, though another domain does: unresolved.
      [manifest(ALPHA), "unresolved-pipe-ref", [summarize("beta")]],
      // No domain exports it: refused, even where one domain alone holds it.
      [manifest(""), "main-pipe-not-exported", [summarize("beta")]],
      // A qualified name is no pipe code an export lists.
      [manifest(ALPHA, 'main_pipe = "alpha.summarize"\n'), "main-pipe-not-exported", bundles],
      // Two bundles of the exporting domain define it: ambiguous, as two entry candidates.
      [manifest(ALPHA), "ambiguous-main-pipe", [summarize("alpha"), summarize("alpha")]],
      [manifest(ALPHA, "main_pipe = 3\n"), "invalid-manifest", bundles],
      ["[package\n", "invalid-manifest", bundles],
    ];
    for (const [text, code, methodBundles] of refused) {
      const resolved = resolveManifestMainPipe(text, methodBundles);
      expect(resolved.mainPipe, code).toBeNull();
      expect(
        resolved.diagnostics.map((d) => [d.severity, d.code]),
        code,
      ).toEqual([["error", code]]);
      const readings = defaultReadings({ bundles: methodBundles, manifest: text });
      expect(readings.mainPipe, code).toBeNull();
      expect(readings.sites, code).toEqual({});
      expect(codes(readings), code).toContain(code);
      expect(codes(readings), code).not.toContain("missing-main-pipe");
    }
  });

  it("gives way to a main pipe the caller names", () => {
    const readings = defaultReadings({
      bundles,
      manifest: manifest(""),
      mainPipe: "beta.summarize",
    });
    expect(readings.mainPipe).toBe("beta.summarize");
    expect(readings.diagnostics).toEqual([]);
  });

  it("never copies the manifest's text into its diagnostic", () => {
    const text =
      '[package]\nsecret = "SECRET ONE"\nmain_pipe = = "SECRET TWO"\nx = "SECRET THREE"\n';
    const [diagnostic] = resolveManifestMainPipe(text, bundles).diagnostics;
    expect(diagnostic.message).toMatch(/^METHODS\.toml cannot be read: .+ \(line 3, column \d+\)/);
    expect(diagnostic.message).not.toMatch(/SECRET/);
  });
});

describe("a TOML parse error", () => {
  it("reports where the bundle breaks, never its text", () => {
    const bundle = [
      'domain = "t"',
      'prompt = "SECRET LINE ONE"',
      'broken = = "SECRET LINE TWO"',
      'system = "SECRET LINE THREE"',
    ].join("\n");
    const readings = defaultReadings({ bundles: [{ name: "leaky.mthds", content: bundle }] });
    const [diagnostic] = readings.diagnostics;
    expect(diagnostic.code).toBe("toml-parse-error");
    expect(diagnostic.message).toMatch(
      /^leaky\.mthds: Invalid TOML document: .+ \(line 3, column \d+\)$/,
    );
    expect(diagnostic.message).not.toMatch(/SECRET|broken|prompt|system/);
    expect(diagnostic.message).not.toContain("\n");
  });
});
