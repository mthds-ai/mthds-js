/**
 * The default readings on methods the first review round found read wrongly: package-qualified
 * concepts, bare main pipes, numeric outcome keys, names that are also Object properties, the
 * values a controller site makes beside its output, and the entries a bundle reader drops.
 */

import { describe, expect, it } from "vitest";
import { defaultReadings, routedPath } from "../../../src/readings/index.js";
import type { MethodReadings } from "../../../src/readings/index.js";

const read = (bundles: string[], mainPipe?: string) => defaultReadings({ bundles, mainPipe });

const llm = (code: string, inputs: string, output: string) =>
  `[pipe.${code}]\ntype = "PipeLLM"\ndescription = "x"\ninputs = ${inputs}\noutput = "${output}"\nprompt = "x"\n`;

const codes = (readings: MethodReadings) =>
  readings.diagnostics.map((diagnostic) => diagnostic.code);

describe("package-qualified concepts", () => {
  const readings = read([
    `domain = "t"
main_pipe = "m"
[concept.Brief]
description = "x"
refines = "lib->legal.Contract"
${llm("m", '{ doc = { concept = "lib->legal.Contract", hints = { role = "reference" } }, other = "Document", brief = "Brief" }', "lib->legal.Review")}`,
  ]);

  it("keeps a slot typed by a dependency's concept, and its stated role", () => {
    expect(readings.inputs.map((input) => [input.name, input.concept])).toEqual([
      ["doc", "lib->legal.Contract"],
      ["other", "native.Document"],
      ["brief", "t.Brief"],
    ]);
    expect(readings.inputs[0].role).toEqual({
      value: "reference",
      source: { from: "stated", pipe: "t.m" },
    });
    expect(readings.inputs[1].role.source).toEqual({
      from: "derived",
      rule: "role.first-file-input",
    });
    expect(readings.diagnostics).toEqual([]);
  });

  it("reads a dependency's concept as opaque", () => {
    expect(readings.values["t.m:review"].concept).toBe("lib->legal.Review");
    expect(readings.values["t.m:review"].standing.source).toEqual({
      from: "derived",
      rule: "standing.main-output",
    });
    // Brief refines a concept the method cannot see: it reaches nothing it knows.
    expect(readings.inputs[2].role.source).toEqual({
      from: "derived",
      rule: "role.non-file-input",
    });
  });
});

describe("a bare main pipe", () => {
  const first = `domain = "first"\n${llm("helper", "{}", "Text")}${llm("both", "{}", "Text")}`;
  const second = `domain = "second"\n${llm("entry", '{ d = "Document" }', "Text")}${llm("both", "{}", "Text")}`;

  it("is found in the one domain holding a pipe of that code", () => {
    const readings = read([first, second], "entry");
    expect(readings.mainPipe).toBe("second.entry");
    expect(readings.diagnostics).toEqual([]);
  });

  it("is read in the domain whose bundle declares it as its main_pipe", () => {
    const readings = read([first, `main_pipe = "both"\n${second}`]);
    expect(readings.mainPipe).toBe("second.both");
  });

  it("is ambiguous when several domains hold it and no bundle declares it", () => {
    const readings = read([first, second], "both");
    expect(readings.mainPipe).toBeNull();
    expect(codes(readings)).toContain("ambiguous-main-pipe");
  });
});

describe("numeric outcome keys", () => {
  const pipes = `${llm("p", "{}", "Text")}${llm("q", "{}", "Text")}`;
  const condition = (outcomes: string) => `domain = "t"
main_pipe = "c"
[pipe.c]
type = "PipeCondition"
description = "x"
inputs = { n = "Text" }
output = "Text"
expression = "n"
${outcomes}
${pipes}`;

  it("names a group by its first key as written, in an inline table", () => {
    const readings = read([condition('outcomes = { "10" = "p", "2" = "p", "z" = "q" }')]);
    expect(Object.keys(readings.sites)).toEqual(["t.c", "t.c/outcome_10", "t.c/outcome_z"]);
  });

  it("names a group by its first key as written, in an outcomes section", () => {
    const readings = read([
      condition('default_outcome = "q"\n[pipe.c.outcomes]\nz = "q"\n"10" = "p" # ten\n2 = "p"'),
    ]);
    expect(Object.keys(readings.sites)).toEqual(["t.c", "t.c/outcome_z", "t.c/outcome_10"]);
  });
});

describe("names that are also Object properties", () => {
  it("reads an intent word such as constructor or toString as no word", () => {
    for (const word of ["constructor", "toString"]) {
      const readings = read([
        `domain = "t"
main_pipe = "m"
[concept.Rep]
description = "x"
[concept.Rep.structure]
body = { type = "text", description = "x", hints = { intent = "${word}" } }
[concept.Essay]
description = "x"
refines = "Text"
hints = { intent = "${word}" }
${llm("m", "{}", "Rep")}${llm("m2", "{}", "Essay")}`,
      ]);
      expect(readings.sites["t.m"].task.source).toEqual({ from: "derived", rule: "task.none" });
      expect(readings.pipes["t.m2"].task?.source).toEqual({
        from: "derived",
        rule: "task.text-output",
      });
    }
  });

  it("walks no field of a native named constructor, nor of a field typed constructor", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[concept.R]
description = "x"
[concept.R.structure]
a = { type = "constructor", description = "x" }
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { r = "R", n = "native.constructor" }
output = "Text"
steps = [ { from = "r.a", result = "v" }, { from = "n.a", result = "w" } ]
`,
    ]);
    expect(readings.values["t.s/step_1:v"].concept).toBeNull();
    expect(readings.values["t.s/step_2:w"].concept).toBeNull();
    expect(codes(readings).filter((code) => code === "binding-path-unresolved")).toHaveLength(2);
  });
});

describe("the values a controller site makes beside its output", () => {
  it("addresses a PipeBatch's item apart from the list it gathers under the same name", () => {
    const readings = read([
      `domain = "t"
main_pipe = "b"
[concept.Paragraph]
description = "x"
[pipe.b]
type = "PipeBatch"
description = "x"
inputs = { paragraphs = "Text[]" }
output = "Paragraph[]"
branch_pipe_code = "w"
input_list_name = "paragraphs"
input_item_name = "paragraph"
${llm("w", '{ paragraph = "Text" }', "Paragraph")}`,
    ]);
    expect(readings.values["t.b:item:paragraph"]).toMatchObject({
      kind: "batch-item",
      concept: "native.Text",
    });
    expect(readings.values["t.b:paragraph"]).toMatchObject({
      kind: "gathered-list",
      concept: "t.Paragraph",
    });
    expect(readings.sites["t.b"].writes).toEqual(["t.b:paragraph"]);
  });

  it("addresses a step's batch item apart from its result of the same name", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { item = "Image[]" }
output = "Text[]"
steps = [ { pipe = "cap", batch_over = "item", batch_as = "item", result = "item" } ]
${llm("cap", '{ item = "Image" }', "Text")}`,
    ]);
    expect(readings.values["t.s/step_1:item:item"].kind).toBe("batch-item");
    expect(readings.values["t.s/step_1:item"].kind).toBe("gathered-list");
    expect(readings.sites["t.s/step_1/item"].reads).toEqual(["t.s/step_1:item:item"]);
  });

  it("addresses a condition's alias apart from its result of the same name", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { r = "Text" }
output = "Text"
steps = [ { pipe = "c", result = "route" } ]
[pipe.c]
type = "PipeCondition"
description = "x"
inputs = { r = "Text" }
output = "Text"
expression = "r"
add_alias_from_expression_to = "route"
outcomes = { a = "p", b = "q" }
${llm("p", "{}", "Text")}${llm("q", "{}", "Text")}`,
    ]);
    expect(readings.values["t.s/step_1:alias:route"].kind).toBe("alias");
    expect(readings.values["t.s/step_1:route"].standing.source).toEqual({
      from: "derived",
      rule: "standing.main-output",
    });
  });
});

describe("the native fields the standard pins", () => {
  it("walks a Rating's label and an Html's stored fields", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { r = "Rating", h = "Html" }
output = "Text"
steps = [ { from = "r.label", result = "v" }, { from = "h.size", result = "u" }, { from = "h.preview", result = "w" } ]
`,
    ]);
    expect(readings.diagnostics).toEqual([]);
    expect(readings.values["t.s/step_1:v"].concept).toBe("native.Text");
    expect(readings.values["t.s/step_2:u"].concept).toBe("native.Number");
    expect(readings.values["t.s/step_3:w"].concept).toBe("native.Text");
  });
});

describe("what a bundle reader drops", () => {
  it("skips a bundle that names no domain, its main_pipe included", () => {
    const readings = read([
      `main_pipe = "stray"\n${llm("stray", "{}", "Text")}`,
      `domain = "t"\nmain_pipe = "real"\n${llm("real", '{ d = "Document" }', "Text")}`,
    ]);
    expect(readings.mainPipe).toBe("t.real");
    expect(Object.keys(readings.pipes)).toEqual(["t.real"]);
    expect(codes(readings)).toEqual(["missing-domain"]);
  });

  it("skips a bundle whose pipe section is not a table before reading its concepts or main_pipe", () => {
    const readings = read([
      `domain = "bad"\nmain_pipe = "x"\npipe = "nope"\n[concept.Kept]\ndescription = "x"\n`,
      `domain = "t"\nmain_pipe = "real"\n${llm("real", '{ k = "bad.Kept" }', "Text")}`,
    ]);
    expect(readings.mainPipe).toBe("t.real");
    expect(codes(readings)).toEqual(["invalid-bundle-shape"]);
  });

  it("numbers steps and branches by their written position when one is dropped", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { a = "Text" }
output = "Text"
steps = [ { from = "a", result = "Bad-Name" }, { pipe = "par", result = "out" } ]
[pipe.par]
type = "PipeParallel"
description = "x"
inputs = { a = "Text" }
output = "Text"
branches = [ { result = "nothing" }, { pipe = "p", result = "one" } ]
${llm("p", '{ a = "Text" }', "Text")}`,
    ]);
    expect(Object.keys(readings.sites)).toEqual(["t.s", "t.s/step_2", "t.s/step_2/branch_2"]);
    expect(
      readings.diagnostics
        .filter((diagnostic) => diagnostic.code === "invalid-step")
        .map((d) => d.path),
    ).toEqual(["pipe.s.steps[0]", "pipe.par.branches[0]"]);
  });

  it("reads a step with batch_over but no batch_as as a step that does not batch", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { items = "Text[]" }
output = "Text"
steps = [ { pipe = "p", batch_over = "items" } ]
${llm("p", '{ item = "Text" }', "Text")}`,
    ]);
    expect(Object.keys(readings.sites)).toEqual(["t.s", "t.s/step_1"]);
    expect(codes(readings)).toEqual(["invalid-batch-step"]);
  });

  it("refuses a binding path ending on a list that states no item_type", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[concept.R]
description = "x"
[concept.R.structure]
tags = { type = "list", description = "x" }
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { r = "R" }
output = "Text"
steps = [ { from = "r.tags", result = "v" } ]
`,
    ]);
    expect(readings.values["t.s/step_1:v"].concept).toBeNull();
    expect(codes(readings)).toEqual(["binding-path-unresolved"]);
  });

  it("reports a dependency's pipe, which it does not read", () => {
    const readings = read([
      `domain = "t"
main_pipe = "s"
[pipe.s]
type = "PipeSequence"
description = "x"
inputs = { d = "Document" }
output = "Text"
steps = [ { pipe = "lib->other.summarize", result = "sum" }, { pipe = "p" } ]
${llm("p", '{ sum = "Text" }', "Text")}`,
    ]);
    expect(readings.diagnostics).toContainEqual(
      expect.objectContaining({ code: "unresolved-dependency", path: "t.s/step_1" }),
    );
  });
});

describe("a template's blocks", () => {
  it("does not end a block at a closing mark inside a quoted string", () => {
    const readings = read([
      `domain = "t"
main_pipe = "c"
[pipe.c]
type = "PipeCondition"
description = "x"
inputs = { x = "Document" }
output = "Text"
expression_template = '{{ "}}" if x.text else "go" }}'
add_alias_from_expression_to = "al"
outcomes = { go = "p" }
${llm("p", '{ al = "Text" }', "Text")}`,
    ]);
    // The alias derives from x, the expression's only variable root, so the thread runs through it.
    expect(readings.values["t.c:alias:al"].onThread).toBe(true);
    expect(routedPath('{{ "}}" }}', "expression_template")).toBeNull();
  });
});
