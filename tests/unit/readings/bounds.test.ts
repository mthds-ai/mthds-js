/**
 * The default readings stay bounded on a method that reuses pipes, start where a run starts when
 * a manifest names the main pipe, and never copy a bundle's text into a diagnostic.
 */

import { describe, expect, it } from "vitest";
import {
  defaultReadings,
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

  it("counts the walks from the pipes the main pipe never runs", () => {
    // The main pipe runs nothing else; l0's own walk would add 2^13 - 1 sites.
    const bundle = `${doubling(12, "lone")}\n[pipe.lone]\ntype = "PipeLLM"\ndescription = "x"\ninputs = { text = "Text" }\noutput = "Text"\nprompt = "x @text"\n`;
    const started = performance.now();
    const readings = defaultReadings({ bundles: [bundle] });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(Object.keys(readings.sites)).toEqual(["deep.lone"]);
    expect(codes(readings)).toEqual(["readings-truncated"]);
    expect(readings.diagnostics[0].path).toBeUndefined();
    expect(readings.diagnostics[0].message).toContain("main pipe's 1 sites are all kept");
    // The pipes read before the cap keep their readings; l0, whose walk the cap ended, kept its root's.
    expect(readings.pipes["deep.lone"].sites).toEqual(["deep.lone"]);
    expect(readings.pipes["deep.l0"]).toBeDefined();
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

  it("is the bundles' own main pipe when undefined", () => {
    expect(defaultReadings({ bundles: [doubling(2)] }).mainPipe).toBe("deep.l0");
  });
});

describe("resolveManifestMainPipe", () => {
  const bundles = [summarize("alpha"), summarize("beta")];

  it("resolves a bare code through the one exporting domain that defines it", () => {
    const manifest = '[package]\nmain_pipe = "summarize"\n[exports.alpha]\npipes = ["summarize"]\n';
    expect(resolveManifestMainPipe(manifest, bundles)).toBe("alpha.summarize");
    const readings = defaultReadings({
      bundles,
      mainPipe: resolveManifestMainPipe(manifest, bundles),
    });
    expect(readings.mainPipe).toBe("alpha.summarize");
    expect(codes(readings)).not.toContain("ambiguous-main-pipe");
  });

  it("reads a nested exports table as a dotted domain", () => {
    const nested = [summarize("legal.contracts"), summarize("beta")];
    const manifest =
      '[package]\nmain_pipe = "summarize"\n[exports.legal.contracts]\npipes = ["summarize"]\n';
    expect(resolveManifestMainPipe(manifest, nested)).toBe("legal.contracts.summarize");
  });

  it("gives null for a manifest naming no main pipe, or that cannot be read", () => {
    expect(resolveManifestMainPipe('[package]\naddress = "x"\n', bundles)).toBeNull();
    expect(resolveManifestMainPipe("", bundles)).toBeNull();
    expect(resolveManifestMainPipe("[package\n", bundles)).toBeNull();
  });

  it("keeps the name as written when the exports do not settle it", () => {
    expect(resolveManifestMainPipe('[package]\nmain_pipe = "summarize"\n', bundles)).toBe(
      "summarize",
    );
    const both =
      '[package]\nmain_pipe = "summarize"\n[exports.alpha]\npipes = ["summarize"]\n[exports.beta]\npipes = ["summarize"]\n';
    expect(resolveManifestMainPipe(both, bundles)).toBe("summarize");
    expect(resolveManifestMainPipe('[package]\nmain_pipe = "beta.summarize"\n', bundles)).toBe(
      "beta.summarize",
    );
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
