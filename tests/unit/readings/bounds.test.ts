/**
 * The default readings stay bounded on a method that reuses pipes, start where a run starts when
 * a manifest names the main pipe, and never copy a bundle's text into a diagnostic.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  defaultReadings,
  READINGS_MAX_DEPTH,
  READINGS_MAX_SITES,
  resolveManifestMainPipe,
} from "../../../src/readings/index.js";
import type { MethodReadings } from "../../../src/readings/index.js";
import { readMethodDecls } from "../../../src/readings/bundles.js";
import { pipesRunFrom } from "../../../src/readings/walk.js";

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
      // The pipes the walk did not reach before it stopped have no reading, and the diagnostic names them.
      expect(Object.keys(readings.pipes)).toHaveLength(READINGS_MAX_DEPTH + 1);
      expect(readings.pipes["deep.l201"]).toBeUndefined();
      expect(truncated[0].message).toContain(
        "the 800 pipes the main pipe runs that the walk did not reach before it stopped have no reading: deep.l201, deep.l202,",
      );
      expect(truncated[0].message).toContain("deep.l210, and 790 more");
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
  /** The pipe declared without an implementation, as a bundle of contracts declares it. */
  const signature = (domain: string, input = "text") =>
    `domain = "${domain}"\n[pipe.summarize]\ndescription = "x"\ninputs = { ${input} = "Text" }\noutput = "Text"\n`;
  /** The pipe defined as a sequence of one step, so that its definition has a site a signature has not. */
  const sequence = (domain: string) =>
    `domain = "${domain}"\n[pipe.summarize]\ntype = "PipeSequence"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nsteps = [ { pipe = "write", result = "text" } ]\n`;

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

  it("names each ambiguous domain once, however many of its bundles declare the pipe", () => {
    const resolved = resolveManifestMainPipe(manifest(ALPHA + BETA), [
      signature("alpha"),
      ...bundles,
    ]);
    expect(resolved.mainPipe).toBeNull();
    expect(resolved.diagnostics.map((d) => d.code)).toEqual(["ambiguous-main-pipe"]);
    expect(resolved.diagnostics[0].message).toContain("(alpha.summarize, beta.summarize)");
  });

  it("takes a signature and its definition in one domain as one main pipe, read from the definition", () => {
    const definition = `${sequence("alpha")}\n[pipe.write]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nprompt = "x @text"\n`;
    for (const split of [
      [signature("alpha"), definition],
      [definition, signature("alpha")],
      [signature("alpha"), definition, summarize("beta")],
    ]) {
      expect(resolveManifestMainPipe(manifest(ALPHA), split)).toEqual({
        mainPipe: "alpha.summarize",
        diagnostics: [],
      });
      const readings = defaultReadings({ bundles: split, manifest: manifest(ALPHA) });
      expect(readings.mainPipe).toBe("alpha.summarize");
      expect(readings.diagnostics).toEqual([]);
      // Only the definition runs a step: a signature has its own site and none below it.
      expect(Object.keys(readings.sites)).toEqual(["alpha.summarize", "alpha.summarize/step_1"]);
    }
  });

  it("starts at a pipe that one domain only declares as signatures, read from the first", () => {
    const signatures = [signature("alpha"), signature("alpha", "later")];
    expect(resolveManifestMainPipe(manifest(ALPHA), signatures)).toEqual({
      mainPipe: "alpha.summarize",
      diagnostics: [],
    });
    const readings = defaultReadings({ bundles: signatures, manifest: manifest(ALPHA) });
    expect(readings.mainPipe).toBe("alpha.summarize");
    expect(Object.keys(readings.sites)).toEqual(["alpha.summarize"]);
    expect(readings.inputs.map((input) => input.name)).toEqual(["text"]);
    expect(codes(readings)).toEqual(["duplicate-pipe"]);
  });

  it("reads the first of two definitions in one domain, with a duplicate-pipe warning", () => {
    const readings = defaultReadings({
      bundles: [summarize("alpha"), sequence("alpha")],
      manifest: manifest(ALPHA),
    });
    expect(readings.mainPipe).toBe("alpha.summarize");
    expect(Object.keys(readings.sites)).toEqual(["alpha.summarize"]);
    expect(codes(readings)).toEqual(["duplicate-pipe"]);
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

describe("a pipe the walk did not reach before a cap stopped it", () => {
  const lone = `[pipe.lone]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { texts = "Text" }\noutput = "Text"\nprompt = "x @texts"\n`;
  // A pipe the main pipe never runs, which runs a pipe the walk did not reach before it stopped.
  const loneSequence = `[pipe.lone_sequence]\ntype = "PipeSequence"\ndescription = "x"\ninputs = { texts = "Text" }\noutput = "Text"\nsteps = [ { pipe = "l203", result = "texts" } ]\n`;

  it("has no reading past the cap on depth, and the diagnostic names it", () => {
    const readings = defaultReadings({
      bundles: [`${chain(203, "sequence")}\n${lone}\n${loneSequence}`],
    });
    expect(Object.keys(readings.sites)).toHaveLength(READINGS_MAX_DEPTH + 1);
    for (const pipe of ["deep.l201", "deep.l202", "deep.l203"])
      expect(readings.pipes[pipe], pipe).toBeUndefined();
    expect(readings.pipes["deep.l200"].sites).toEqual([
      ["deep.l0", ...Array<string>(READINGS_MAX_DEPTH).fill("step_1")].join("/"),
    ]);
    const truncated = readings.diagnostics.filter((d) => d.code === "readings-truncated");
    expect(truncated).toHaveLength(1);
    expect(truncated[0].message).toContain(
      "the 3 pipes the main pipe runs that the walk did not reach before it stopped have no reading: deep.l201, deep.l202, deep.l203",
    );
  });

  it("names a step after the one that went too deep, though it sits one level below the main pipe", () => {
    const main = `[pipe.main]\ntype = "PipeSequence"\ndescription = "x"\ninputs = { texts = "Text" }\noutput = "Text"\nsteps = [ { pipe = "l0", result = "texts" }, { pipe = "sibling", result = "texts" } ]\n`;
    const sibling = lone.replace("[pipe.lone]", "[pipe.sibling]");
    const bundle = `${chain(203, "sequence").replace('main_pipe = "l0"', 'main_pipe = "main"')}\n${main}\n${sibling}`;
    const readings = defaultReadings({ bundles: [bundle] });
    expect(readings.mainPipe).toBe("deep.main");
    expect(readings.sites["deep.main/step_2"]).toBeUndefined();
    expect(readings.pipes["deep.sibling"]).toBeUndefined();
    const truncated = readings.diagnostics.filter((d) => d.code === "readings-truncated");
    expect(truncated).toHaveLength(1);
    expect(truncated[0].message).toContain(
      "the 5 pipes the main pipe runs that the walk did not reach before it stopped have no reading: deep.l200, deep.l201, deep.l202, deep.l203, deep.sibling",
    );
  });

  it("leaves the pipes the main pipe never runs read root-only beside a walk the cap on depth stopped", () => {
    const readings = defaultReadings({
      bundles: [`${chain(203, "sequence")}\n${lone}\n${loneSequence}`],
    });
    expect(readings.pipes["deep.lone"]).toEqual({
      pipe: "deep.lone",
      sites: [],
      stage: { value: "drafting", source: { from: "derived", rule: "stage.writes-main-output" } },
      task: { value: "writing", source: { from: "derived", rule: "task.text-output" } },
      focus: { value: "standard", source: { from: "derived", rule: "focus.standard" } },
      stakes: { value: null, source: { from: "derived", rule: "stakes.unstated" } },
    });
    expect(readings.pipes["deep.lone_sequence"].sites).toEqual([]);
    expect(readings.pipes["deep.lone_sequence"].stage?.source).toEqual({
      from: "derived",
      rule: "stage.group",
    });
    // Read alone, it adds one site to the budget and none for the pipe it runs.
    expect(Object.keys(readings.pipes)).toHaveLength(READINGS_MAX_DEPTH + 3);
  });

  it("has no reading past the cap on sites, and the diagnostic names it", () => {
    const readings = defaultReadings({ bundles: [doubling(3)] }, { maxSites: 3 });
    expect(Object.keys(readings.sites)).toEqual([
      "deep.l0",
      "deep.l0/step_1",
      "deep.l0/step_1/step_1",
    ]);
    expect(Object.keys(readings.pipes)).toEqual(["deep.l0", "deep.l1", "deep.l2"]);
    expect(codes(readings)).toEqual(["readings-truncated"]);
    expect(readings.diagnostics[0].message).toContain(
      "the 1 pipe the main pipe runs that the walk did not reach before it stopped has no reading: deep.l3",
    );
  });

  it("names no pipe when the cap left out none the main pipe runs", () => {
    const readings = defaultReadings({ bundles: [doubling(3)] }, { maxSites: 5 });
    expect(Object.keys(readings.pipes)).toEqual(["deep.l0", "deep.l1", "deep.l2", "deep.l3"]);
    expect(readings.diagnostics[0].message).not.toContain("no reading");
  });
});

describe("the pipes the main pipe runs", () => {
  const FIXTURES = join(import.meta.dirname, "..", "..", "fixtures", "readings");
  /** A method exercising every kind of reference: steps, a batch step, branches, outcomes, a PipeBatch, a cycle, `fail`, `continue`, an unresolved reference and a dependency's pipe. */
  const references = `domain = "g"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "x"
inputs = { texts = "Text[]", flag = "Text" }
output = "Text"
steps = [
  { pipe = "route", result = "routed" },
  { pipe = "each", batch_over = "texts", batch_as = "text", result = "eaches" },
  { pipe = "fan", result = "fanned" },
  { pipe = "missing", result = "nothing" },
  { pipe = "lib->other.summarize", result = "summary" },
]
[pipe.route]
type = "PipeCondition"
description = "x"
inputs = { flag = "Text" }
output = "Text"
expression = "flag"
default_outcome = "fallback"
outcomes = { yes = "main", no = "fail", skip = "continue", other = "g.answer" }
[pipe.fan]
type = "PipeParallel"
description = "x"
inputs = { texts = "Text[]" }
output = "Text"
branches = [ { pipe = "batched", result = "a" } ]
[pipe.batched]
type = "PipeBatch"
description = "x"
inputs = { texts = "Text[]" }
output = "Text[]"
branch_pipe_code = "each"
input_list_name = "texts"
input_item_name = "text"
${["each", "fallback", "answer", "never"]
  .map(
    (code) =>
      `[pipe.${code}]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nprompt = "x @text"\n`,
  )
  .join("")}
[pipe.never_sequence]
type = "PipeSequence"
description = "x"
inputs = { text = "Text" }
output = "Text"
steps = [ { pipe = "answer", result = "text" } ]
`;

  /** The pipes a chain of references leads to from the main pipe, and the pipes with a site. */
  function bothSides(bundles: string[]): { reached: string[]; withSites: string[] } {
    const readings = defaultReadings({ bundles });
    expect(codes(readings)).not.toContain("readings-truncated");
    const decls = readMethodDecls(bundles, []);
    const main = readings.mainPipe as string;
    const dot = main.lastIndexOf(".");
    const entry = decls.domains.get(main.slice(0, dot))?.pipes.get(main.slice(dot + 1));
    if (entry === undefined) throw new Error(`no main pipe ${main}`);
    const reached = [...pipesRunFrom(decls, entry)].map((pipe) => `${pipe.domain}.${pipe.code}`);
    const withSites = Object.values(readings.pipes)
      .filter((pipe) => pipe.sites.length > 0)
      .map((pipe) => pipe.pipe);
    return { reached: reached.sort(), withSites: withSites.sort() };
  }

  it("are the pipes with a site when no cap stops the walk, in every example method", () => {
    const names = readdirSync(FIXTURES).filter((name) => name.endsWith(".mthds"));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const { reached, withSites } = bothSides([readFileSync(join(FIXTURES, name), "utf-8")]);
      expect(reached, name).toEqual(withSites);
    }
  });

  it("follow every kind of reference, a cycle ending the tree, and nothing else", () => {
    const { reached, withSites } = bothSides([references]);
    expect(reached).toEqual(withSites);
    expect(reached).toEqual(
      ["g.answer", "g.batched", "g.each", "g.fallback", "g.fan", "g.main", "g.route"].sort(),
    );
  });

  it("are the pipes with a site in a doubling bundle and a chain under the caps", () => {
    for (const bundle of [doubling(9), chain(READINGS_MAX_DEPTH, "batch")]) {
      const { reached, withSites } = bothSides([bundle]);
      expect(reached).toEqual(withSites);
    }
  });
});

describe("several bundles declaring a main pipe", () => {
  const declaring = (domain: string, mainPipe: string, code = "summarize") =>
    `domain = "${domain}"\nmain_pipe = "${mainPipe}"\n[pipe.${code}]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nprompt = "x @text"\n`;

  it("give no entry and an error when they name different pipes", () => {
    const readings = defaultReadings({
      bundles: [declaring("alpha", "summarize"), declaring("beta", "summarize")],
    });
    expect(readings.mainPipe).toBeNull();
    expect(readings.sites).toEqual({});
    expect(readings.inputs).toEqual([]);
    expect(readings.diagnostics).toHaveLength(1);
    expect(readings.diagnostics[0]).toMatchObject({
      severity: "error",
      code: "ambiguous-main-pipe",
    });
    expect(readings.diagnostics[0].message).toContain("alpha.summarize, beta.summarize");
    // Every pipe reads as the main pipe of a method of its own.
    expect(Object.keys(readings.pipes)).toEqual(["alpha.summarize", "beta.summarize"]);
    for (const pipe of Object.values(readings.pipes)) expect(pipe.sites).toEqual([]);
  });

  it("give no entry and an error even when they name the same pipe", () => {
    const readings = defaultReadings({
      bundles: [declaring("alpha", "summarize"), declaring("alpha", "summarize", "other")],
    });
    expect(readings.mainPipe).toBeNull();
    expect(readings.diagnostics).toHaveLength(1);
    expect(readings.diagnostics[0]).toMatchObject({
      severity: "error",
      code: "ambiguous-main-pipe",
    });
    expect(readings.diagnostics[0].message).toContain("alpha.summarize, alpha.summarize");
  });

  it("read the one bundle's main_pipe in its own domain only", () => {
    // alpha declares summarize, which only beta defines: no entry, never beta.summarize.
    const alpha = `domain = "alpha"\nmain_pipe = "summarize"\n${summarize("alpha").replace('domain = "alpha"\n', "").replace("summarize]", "other]")}`;
    const readings = defaultReadings({ bundles: [alpha, summarize("beta")] });
    expect(readings.mainPipe).toBeNull();
    expect(readings.diagnostics).toEqual([
      expect.objectContaining({ severity: "error", code: "unresolved-pipe-ref" }),
    ]);
    expect(readings.diagnostics[0].message).toContain('"alpha.summarize"');
    expect(Object.keys(readings.pipes)).toEqual(["alpha.other", "beta.summarize"]);
  });

  it("refuse a bundle main_pipe that is not a bare pipe code", () => {
    const readings = defaultReadings({ bundles: [declaring("alpha", "alpha.summarize")] });
    expect(readings.mainPipe).toBeNull();
    expect(readings.diagnostics).toEqual([
      expect.objectContaining({ severity: "error", code: "unresolved-pipe-ref" }),
    ]);
    expect(readings.diagnostics[0].message).toContain("not a pipe code");
  });

  it("read from the one bundle declaring a main_pipe", () => {
    const readings = defaultReadings({
      bundles: [declaring("alpha", "summarize"), summarize("beta")],
    });
    expect(readings.mainPipe).toBe("alpha.summarize");
    expect(codes(readings)).toEqual([]);
  });

  it("give way to a main pipe the caller names", () => {
    const readings = defaultReadings({
      bundles: [declaring("alpha", "summarize"), declaring("beta", "summarize")],
      mainPipe: "beta.summarize",
    });
    expect(readings.mainPipe).toBe("beta.summarize");
    expect(codes(readings)).toEqual([]);
  });
});

describe("outcome keys that read as numbers", () => {
  it("read in one pass over a bundle of thousands of conditions, well under a second", () => {
    const count = 2000;
    const steps = Array.from(
      { length: count },
      (_, index) => `  { pipe = "c${index}", result = "flag" },\n`,
    ).join("");
    let bundle = `domain = "d"\nmain_pipe = "main"\n[pipe.main]\ntype = "PipeSequence"\ndescription = "x"\ninputs = { flag = "Text" }\noutput = "Text"\nsteps = [\n${steps}]\n`;
    for (let index = 0; index < count; index += 1)
      bundle += `[pipe.c${index}]\ntype = "PipeCondition"\ndescription = "x"\ninputs = { flag = "Text" }\noutput = "Text"\nexpression = "flag"\noutcomes = { "3" = "a", "1" = "b", "2" = "a" }\n`;
    bundle += ["a", "b"]
      .map(
        (code) =>
          `[pipe.${code}]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { flag = "Text" }\noutput = "Text"\nprompt = "x @flag"\n`,
      )
      .join("");
    const started = performance.now();
    const readings = defaultReadings({ bundles: [bundle] }, { maxSites: 10 * count });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(codes(readings)).toEqual([]);
    // The keys keep the order the bundle writes them in, the first naming each group.
    expect(
      Object.keys(readings.sites).filter((path) => path.startsWith("d.main/step_2000/")),
    ).toEqual(["d.main/step_2000/outcome_3", "d.main/step_2000/outcome_1"]);
  });
});
