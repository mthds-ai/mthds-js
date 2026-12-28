/**
 * A method's default readings, as MTHDS standard 14.0.0 pins them (docs/readings.md). The cases
 * on small methods follow the standard's rule tables one by one, including where it departs from
 * the readings the graph library derived before the standard pinned them.
 */

import { describe, expect, it } from "vitest";
import {
  defaultReadings,
  encodeOutcomeKey,
  routedPath,
  siteOfInvocation,
} from "../../../src/readings/index.js";
import { parseConceptRef } from "../../../src/readings/bundles.js";
import type { MethodReadings, SiteReadings } from "../../../src/readings/index.js";

const read = (toml: string, mainPipe?: string) => defaultReadings({ bundles: [toml], mainPipe });

/** The one site a pipe runs at. */
function site(readings: MethodReadings, pipe: string): SiteReadings {
  const found = Object.values(readings.sites).filter((candidate) =>
    candidate.pipe?.endsWith(`.${pipe}`),
  );
  if (found.length !== 1) throw new Error(`pipe ${pipe} runs at ${found.length} sites`);
  return found[0];
}

const valueNamed = (readings: MethodReadings, name: string) => {
  const found = Object.values(readings.values).find((value) => value.name === name);
  if (!found) throw new Error(`no value ${name}`);
  return found;
};

const input = (readings: MethodReadings, name: string) => {
  const found = readings.inputs.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no input ${name}`);
  return found;
};

describe("the rules on a small method", () => {
  const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Doc]
description = "A doc"
refines = "Document"
[concept.Shot]
description = "A screenshot"
refines = "Image"
[concept.Verdict]
description = "A verdict"
[concept.Verdict.structure]
call = { description = "The call", hints = { part = "verdict" }, choices = ["go", "stop"] }
[concept.Letter]
description = "A letter"
[concept.Letter.structure]
body = { type = "text", description = "Body", hints = { part = "body" } }

[pipe.main]
type = "PipeSequence"
description = "Main"
output = "Doc"
steps = [
  { pipe = "read", result = "pages" },
  { pipe = "look", result = "seen" },
  { pipe = "judge", result = "verdict" },
  { pipe = "write", result = "letter" },
  { pipe = "print", result = "file" },
]
[pipe.main.inputs]
doc = { concept = "Doc", hints = { role = "subject" } }
shot = "Shot"
manual = { concept = "Doc", hints = { role = "reference" } }
[pipe.read]
type = "PipeExtract"
description = "Reads"
inputs = { doc = "Doc" }
output = "Page[]"
[pipe.look]
type = "PipeLLM"
description = "Looks"
inputs = { shot = "Shot", manual = "Doc" }
output = "Text"
prompt = "$shot @manual"
[pipe.judge]
type = "PipeLLM"
description = "Judges"
hints = { stakes = "high" }
inputs = { pages = "Page[]", seen = "Text" }
output = "Verdict"
prompt = "@pages @seen"
[pipe.write]
type = "PipeLLM"
description = "Writes"
inputs = { verdict = "Verdict" }
output = "Letter"
prompt = "@verdict"
[pipe.print]
type = "PipeDocGen"
description = "Prints"
inputs = { letter = "Letter" }
output = "Doc"
`);

  it("addresses the sites by their path from the main pipe", () => {
    expect(readings.mainPipe).toBe("t.main");
    expect(Object.keys(readings.sites)).toEqual([
      "t.main",
      "t.main/step_1",
      "t.main/step_2",
      "t.main/step_3",
      "t.main/step_4",
      "t.main/step_5",
    ]);
    expect(readings.standardVersion).toBe("14.0.0");
  });

  it("reads a stated role and derives the rest by position", () => {
    expect(input(readings, "doc").role).toEqual({
      value: "subject",
      source: { from: "stated", pipe: "t.main" },
    });
    expect(input(readings, "manual").role).toEqual({
      value: "reference",
      source: { from: "stated", pipe: "t.main" },
    });
    // The first file-valued input states its role, so the shot is not the first: another file input.
    expect(input(readings, "shot").role).toEqual({
      value: "reference",
      source: { from: "derived", rule: "role.other-file-input" },
    });
  });

  it("derives each stage", () => {
    expect(site(readings, "read").stage).toEqual({
      value: "intake",
      source: { from: "derived", rule: "stage.intake" },
    });
    expect(site(readings, "judge").stage.source).toEqual({
      from: "derived",
      rule: "stage.verdict-output",
    });
    expect(site(readings, "write").stage).toEqual({
      value: "drafting",
      source: { from: "derived", rule: "stage.writes-toward-deliverable" },
    });
    expect(site(readings, "print").stage.source).toEqual({
      from: "derived",
      rule: "stage.doc-gen",
    });
    expect(readings.sites["t.main"].stage).toEqual({
      value: null,
      source: { from: "derived", rule: "stage.group" },
    });
  });

  it("derives the task of a PipeLLM, and none for another pipe type", () => {
    expect(site(readings, "look").task).toEqual({
      value: "inspection",
      source: { from: "derived", rule: "task.reads-image" },
    });
    expect(site(readings, "judge").task.source).toEqual({
      from: "derived",
      rule: "task.verdict-output",
    });
    expect(site(readings, "write").task.source).toEqual({
      from: "derived",
      rule: "task.prose-output",
    });
    expect(site(readings, "read").task).toEqual({
      value: null,
      source: { from: "derived", rule: "task.pipe-type" },
    });
  });

  it("reads stated stakes and never derives them", () => {
    expect(site(readings, "judge").stakes).toEqual({
      value: "high",
      source: { from: "stated", pipe: "t.judge" },
    });
    expect(site(readings, "write").stakes).toEqual({
      value: null,
      source: { from: "derived", rule: "stakes.unstated" },
    });
  });

  it("follows the subject's thread, and not the reference", () => {
    expect(readings.thread[0]).toEqual({
      value: "input:doc",
      source: { from: "derived", rule: "thread.subject-input" },
    });
    expect(site(readings, "read").onThread).toBe(true);
    expect(site(readings, "judge").onThread).toBe(true);
    expect(site(readings, "look").onThread).toBe(false);
    expect(readings.sites["t.main"].onThread).toBe(true);
    expect(valueNamed(readings, "pages").onThread).toBe(true);
    expect(
      readings.thread.find((entry) => entry.value === valueNamed(readings, "pages").address)
        ?.source,
    ).toEqual({
      from: "derived",
      rule: "thread.derived",
    });
  });

  it("tells the deliverable from findings and working material", () => {
    expect(valueNamed(readings, "file").standing).toEqual({
      value: "deliverable",
      source: { from: "derived", rule: "standing.main-output" },
    });
    expect(valueNamed(readings, "verdict").standing.source).toEqual({
      from: "derived",
      rule: "standing.finding-field",
    });
    expect(valueNamed(readings, "pages").standing.source).toEqual({
      from: "derived",
      rule: "standing.working-native",
    });
    expect(valueNamed(readings, "letter").standing.source).toEqual({
      from: "derived",
      rule: "standing.other",
    });
    expect(readings.values["input:doc"].standing.source).toEqual({
      from: "derived",
      rule: "standing.method-input",
    });
  });
});

describe("a pipe's own hints", () => {
  const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { doc = "Document" }
output = "Text"
steps = [
  { pipe = "read", result = "pages" },
  { pipe = "sort", result = "kind" },
  { pipe = "odd", result = "note" },
]
[pipe.read]
type = "PipeExtract"
description = "Reads"
hints = { stage = "research", focus = "key" }
inputs = { doc = "Document" }
output = "Page[]"
[pipe.sort]
type = "PipeLLM"
description = "Sorts"
hints = { task = "ranking", stakes = "high", stage = "judgment" }
inputs = { pages = "Page[]" }
output = "Text"
prompt = "@pages"
[pipe.odd]
type = "PipeLLM"
description = "Notes"
hints = { stage = "understand", task = "musing", focus = "central", stakes = "low", tone = "warm" }
inputs = { kind = "Text" }
output = "Text"
prompt = "@kind"
`);

  it("states a reading over whatever the rules derive", () => {
    expect(site(readings, "read").stage).toEqual({
      value: "research",
      source: { from: "stated", pipe: "t.read" },
    });
    expect(site(readings, "read").focus).toEqual({
      value: "key",
      source: { from: "stated", pipe: "t.read" },
    });
    expect(site(readings, "sort").task).toEqual({
      value: "ranking",
      source: { from: "stated", pipe: "t.sort" },
    });
  });

  it("derives the focus from a stated stage", () => {
    expect(site(readings, "sort").focus).toEqual({
      value: "key",
      source: { from: "derived", rule: "focus.judgment" },
    });
  });

  it("reads a word outside its key's vocabulary, or an unknown key, as no hint", () => {
    const odd = site(readings, "odd");
    expect(odd.stage.source.from).toBe("derived");
    expect(odd.task.source).toEqual({ from: "derived", rule: "task.text-output" });
    expect(odd.focus.source.from).toBe("derived");
    expect(odd.stakes.source).toEqual({ from: "derived", rule: "stakes.unstated" });
  });
});

describe("the subject's thread", () => {
  it("keeps off the thread a result a sub-method makes from context alone", () => {
    const readings = read(`
domain = "lin"
main_pipe = "run"
[pipe.run]
type = "PipeSequence"
description = "Run"
inputs = { cv = "Document", offer = "Text" }
output = "Text"
steps = [{ pipe = "inner", result = "criteria" }, { pipe = "use", result = "out" }]
[pipe.inner]
type = "PipeSequence"
description = "Inner"
inputs = { cv = "Document", offer = "Text" }
output = "Text"
steps = [{ pipe = "peek", result = "glance" }, { pipe = "list", result = "criteria" }]
[pipe.peek]
type = "PipeLLM"
description = "Peek at the CV"
inputs = { cv = "Document" }
output = "Text"
prompt = "Peek at @cv"
[pipe.list]
type = "PipeLLM"
description = "List the criteria"
inputs = { offer = "Text" }
output = "Text"
prompt = "List from @offer"
[pipe.use]
type = "PipeLLM"
description = "Use the criteria"
inputs = { criteria = "Text" }
output = "Text"
prompt = "Use @criteria"
`);
    expect(input(readings, "offer").role.source).toEqual({
      from: "derived",
      rule: "role.non-file-input",
    });
    expect(site(readings, "peek").onThread).toBe(true);
    expect(site(readings, "list").onThread).toBe(false);
    expect(site(readings, "use").onThread).toBe(false);
    // A controller is on the thread when a site below it is.
    expect(site(readings, "inner").onThread).toBe(true);
  });

  it("is empty for a method with no subject input", () => {
    const readings = read(`
domain = "t"
main_pipe = "make"
[pipe.make]
type = "PipeLLM"
description = "Make"
output = "Text"
prompt = "Write"
`);
    expect(readings.inputs).toEqual([]);
    expect(readings.thread).toEqual([]);
  });

  // Two text inputs are never read as alike, whatever sites read them.
  it.each([
    ["length", "Number"],
    ["tone", "Text"],
  ])(
    "derives the first input as the subject when no input is file-valued, beside %s of %s",
    (name, concept) => {
      const readings = read(`
domain = "t"
main_pipe = "make"
[pipe.make]
type = "PipeLLM"
description = "Make"
inputs = { topic = "Text", ${name} = "${concept}" }
output = "Text"
prompt = "@topic $${name}"
`);
      expect(input(readings, "topic").role.source).toEqual({
        from: "derived",
        rule: "role.first-input",
      });
      expect(input(readings, name).role).toEqual({
        value: "context",
        source: { from: "derived", rule: "role.other-input" },
      });
    },
  );
});

describe("inputs read alike", () => {
  const method = (pagesSlot: string, judgeInputs: string) =>
    read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { reader = "Text", pictures = "Image[]", pages = ${pagesSlot} }
output = "Text"
steps = [{ pipe = "look", result = "seen" }, { pipe = "judge", result = "verdict" }]
[pipe.look]
type = "PipeLLM"
description = "Looks"
inputs = { reader = "Text", pictures = "Image[]", pages = "Image[]" }
output = "Text"
prompt = "@reader @pictures @pages"
[pipe.judge]
type = "PipeLLM"
description = "Judges"
inputs = ${judgeInputs}
output = "Text"
prompt = "@seen"
`);

  it("take the role of the first of them", () => {
    const readings = method(
      '"Image[]"',
      '{ seen = "Text", pictures = "Image[]", pages = "Image[]" }',
    );
    expect(input(readings, "pictures").role.source).toEqual({
      from: "derived",
      rule: "role.first-file-input",
    });
    expect(input(readings, "pages").role).toEqual({
      value: "subject",
      source: { from: "derived", rule: "role.read-alike", input: "pictures" },
    });
    expect(readings.thread.some((entry) => entry.value === "input:pages")).toBe(true);
  });

  it("are not read alike when another site reads only one of them", () => {
    const readings = method('"Image[]"', '{ seen = "Text", pictures = "Image[]" }');
    expect(input(readings, "pages").role.source).toEqual({
      from: "derived",
      rule: "role.other-file-input",
    });
  });

  it("keep a role the method states", () => {
    const readings = method(
      '{ concept = "Image[]", hints = { role = "reference" } }',
      '{ seen = "Text", pictures = "Image[]", pages = "Image[]" }',
    );
    expect(input(readings, "pages").role).toEqual({
      value: "reference",
      source: { from: "stated", pipe: "t.main" },
    });
  });

  it("are not read alike when their multiplicities differ", () => {
    const readings = method(
      '"Image[2]"',
      '{ seen = "Text", pictures = "Image[]", pages = "Image[]" }',
    );
    expect(input(readings, "pages").role.source).toEqual({
      from: "derived",
      rule: "role.other-file-input",
    });
  });

  it("count a site that reads one of them item by item", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { pictures = "Image[]", pages = "Image[]" }
output = "Text[]"
steps = [{ pipe = "look", batch_over = "pictures", batch_as = "picture", result = "notes" }, { pipe = "both", result = "out" }]
[pipe.look]
type = "PipeLLM"
description = "Looks"
inputs = { picture = "Image" }
output = "Text"
prompt = "$picture"
[pipe.both]
type = "PipeLLM"
description = "Both"
inputs = { pages = "Image[]", pictures = "Image[]" }
output = "Text[]"
prompt = "@pages @pictures"
`);
    // pictures is read by look (item by item) and both; pages by both alone.
    expect(input(readings, "pages").role.source).toEqual({
      from: "derived",
      rule: "role.other-file-input",
    });
  });
});

describe("site paths", () => {
  const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Report]
description = "A report"
[concept.Report.structure]
items = { type = "list", item_type = "concept", item_concept_ref = "t.Item", description = "Items" }
[concept.Item]
description = "An item"
[concept.Item.structure]
name = { type = "text", description = "Name" }

[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { report = "Report", flag = "Text" }
output = "Text"
steps = [
  { from = "report", result = "same" },
  { pipe = "note", batch_over = "report.items", batch_as = "item", result = "notes" },
  { pipe = "route", result = "out" },
]
[pipe.note]
type = "PipeLLM"
description = "Notes"
inputs = { item = "Item" }
output = "Text"
prompt = "@item"
[pipe.route]
type = "PipeCondition"
description = "Routes"
inputs = { flag = "Text" }
output = "Text"
expression = "flag"
default_outcome = "fallback"
[pipe.route.outcomes]
"high risk" = "escalate"
"t.escalate" = "escalate"
"low" = "fallback"
"skip" = "continue"
[pipe.escalate]
type = "PipeLLM"
description = "Escalate"
inputs = { flag = "Text" }
output = "Text"
prompt = "@flag"
[pipe.fallback]
type = "PipeLLM"
description = "Fallback"
inputs = { flag = "Text" }
output = "Text"
prompt = "@flag"
`);

  it("counts a binding step, and gives a dotted batch_over one number", () => {
    expect(readings.sites["t.main/step_1"].pipeType).toBe("BindingStep");
    expect(readings.sites["t.main/step_2"]).toMatchObject({
      pipe: null,
      pipeType: "PipeBatch",
      reads: ["input:report"],
    });
    expect(readings.sites["t.main/step_2/item"].pipe).toBe("t.note");
    expect(readings.sites["t.main/step_3"].pipe).toBe("t.route");
  });

  it("groups outcomes by the pipe they resolve to, names each group by its first key, percent-encoded", () => {
    const outcomes = Object.keys(readings.sites).filter((path) =>
      path.startsWith("t.main/step_3/"),
    );
    // "low" and the default outcome run one pipe: one group, named by its key.
    expect(outcomes).toEqual(["t.main/step_3/outcome_high%20risk", "t.main/step_3/outcome_low"]);
  });

  it("derives the batch item's concept from the dotted path", () => {
    expect(readings.values["t.main/step_2:item:item"]).toMatchObject({
      concept: "t.Item",
      kind: "batch-item",
      makers: [],
    });
    // The list the dotted path binds is a value of its own, made by the batch site from the root.
    expect(readings.values["t.main/step_2:_bound_report_items"]).toMatchObject({
      concept: "t.Item",
      kind: "bound-list",
      makers: ["t.main/step_2"],
      standing: { value: "working", source: { from: "derived", rule: "standing.taken" } },
    });
    expect(readings.values["t.main/step_2:item:item"].standing.source).toEqual({
      from: "derived",
      rule: "standing.taken",
    });
    expect(readings.values["t.main/step_1:same"].concept).toBe("t.Report");
  });

  it("maps a run's invocation path onto its site", () => {
    expect(siteOfInvocation("t.main/step_2/item_12")).toBe("t.main/step_2/item");
    expect(siteOfInvocation("t.main/step_2/item_1/step_1")).toBe("t.main/step_2/item/step_1");
  });

  it("names the group only the default outcome runs default", () => {
    const withDefault = read(`
domain = "t"
main_pipe = "route"
[pipe.route]
type = "PipeCondition"
description = "Routes"
inputs = { flag = "Text" }
output = "Text"
expression = "flag"
default_outcome = "b"
outcomes = { yes = "a" }
[pipe.a]
type = "PipeLLM"
description = "A"
output = "Text"
prompt = "A"
[pipe.b]
type = "PipeLLM"
description = "B"
output = "Text"
prompt = "B"
`);
    expect(Object.keys(withDefault.sites)).toEqual([
      "t.route",
      "t.route/outcome_yes",
      "t.route/default",
    ]);
    // One value whichever group runs, of the concept the condition declares.
    expect(Object.keys(withDefault.values)).toEqual(["input:flag", "t.route:text"]);
    expect(withDefault.values["t.route:text"]).toMatchObject({
      makers: ["t.route/outcome_yes", "t.route/default"],
    });
  });
});

describe("the outcome key's encoding", () => {
  it("writes every byte outside the unreserved set as upper-case hex", () => {
    expect(encodeOutcomeKey("high risk")).toBe("high%20risk");
    expect(encodeOutcomeKey("a-b.c_d~e")).toBe("a-b.c_d~e");
    expect(encodeOutcomeKey("it's (ok)!*")).toBe("it%27s%20%28ok%29%21%2A");
    expect(encodeOutcomeKey("é")).toBe("%C3%A9");
  });
});

describe("where the standard departs from the earlier readings", () => {
  it("reads a verdict output before the reference rule of a PipeExtract", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Check]
description = "A check"
[concept.Check.structure]
ok = { description = "Ok", hints = { part = "verdict" }, choices = ["yes", "no"] }
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { doc = "Document", rules = { concept = "Document", hints = { role = "reference" } } }
output = "Text"
steps = [{ pipe = "check", result = "check" }, { pipe = "say", result = "out" }]
[pipe.check]
type = "PipeExtract"
description = "Check"
inputs = { rules = "Document" }
output = "Check"
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { doc = "Document", check = "Check" }
output = "Text"
prompt = "@check"
`);
    expect(site(readings, "check").stage.source).toEqual({
      from: "derived",
      rule: "stage.verdict-output",
    });
  });

  it("reads a field's hints merged with those of the concept its concept_ref names", () => {
    const readings = read(`
domain = "t"
main_pipe = "judge"
[concept.Call]
description = "A call"
refines = "Choice"
hints = { part = "verdict" }
[concept.Review]
description = "A review"
[concept.Review.structure]
call = { type = "concept", concept_ref = "t.Call", description = "The call" }
[pipe.judge]
type = "PipeLLM"
description = "Judges"
inputs = { doc = "Text" }
output = "Review"
prompt = "@doc"
`);
    expect(readings.sites["t.judge"].stage.source).toEqual({
      from: "derived",
      rule: "stage.verdict-output",
    });
  });

  it("gives a binding step's result the concept its walk derives", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Invoice]
description = "An invoice"
[concept.Invoice.structure]
total = { type = "number", description = "Total" }
page = { type = "concept", concept_ref = "native.Page", description = "Page" }
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { invoice = "Invoice" }
output = "Text"
steps = [
  { from = "invoice.total", result = "total" },
  { from = "invoice.page.page_view", result = "view" },
  { from = "invoice.page", result = "page" },
  { pipe = "say", result = "out" },
]
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { total = "Number" }
output = "Text"
prompt = "@total"
`);
    expect(valueNamed(readings, "total").concept).toBe("native.Number");
    expect(valueNamed(readings, "view").concept).toBe("native.Image");
    expect(valueNamed(readings, "page").concept).toBe("native.Page");
    // A binding step's result is taken from a value the method holds: working, before any other standing rule.
    expect(valueNamed(readings, "view").standing.source).toEqual({
      from: "derived",
      rule: "standing.taken",
    });
  });

  it("routes on a verdict only through a bare path in expression, a templated one in expression_template", () => {
    expect(routedPath(" x.f ", "expression")).toEqual({ inputName: "x", field: "f" });
    expect(routedPath("{{ x.f }}", "expression")).toBeNull();
    expect(routedPath("{{ x.f }}", "expression_template")).toEqual({ inputName: "x", field: "f" });
    expect(routedPath("x.f", "expression_template")).toBeNull();
    expect(routedPath("{{ x.f }}\n", "expression_template")).not.toBeNull();
    expect(routedPath("{{ x.f }}\n\n", "expression_template")).toBeNull();
    expect(routedPath("  {{- x.f -}}  ", "expression_template")).not.toBeNull();
    expect(routedPath("  {{ x.f }}", "expression_template")).toBeNull();
    expect(routedPath("x.f.g", "expression")).toBeNull();
  });

  it("reads the output rules by what the concept reaches, refinements included", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Note]
description = "A note"
refines = "Text"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { topic = "Text" }
output = "Text"
steps = [{ pipe = "note", result = "note" }, { pipe = "md", result = "md" }, { pipe = "say", result = "out" }]
[pipe.note]
type = "PipeLLM"
description = "Note"
inputs = { topic = "Text" }
output = "Note"
prompt = "@topic"
[pipe.md]
type = "PipeLLM"
description = "Markdown"
inputs = { topic = "Text" }
output = "Markdown"
prompt = "@topic"
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { note = "Note" }
output = "Text"
prompt = "@note"
`);
    expect(site(readings, "note").task.source).toEqual({
      from: "derived",
      rule: "task.text-output",
    });
    // Markdown is no native concept of the standard: an undeclared concept reaches nothing.
    expect(site(readings, "md").task.source).toEqual({ from: "derived", rule: "task.none" });
    expect(site(readings, "say").task.source).toEqual({
      from: "derived",
      rule: "task.text-output",
    });
  });

  it("counts for the reference rule only the method input itself, never an item of it", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { doc = "Document", manuals = { concept = "Document[]", hints = { role = "reference" } } }
output = "Text"
steps = [
  { pipe = "read", batch_over = "manuals", batch_as = "manual", result = "pages" },
  { pipe = "read_all", result = "all_pages" },
  { pipe = "say", result = "out" },
]
[pipe.read]
type = "PipeExtract"
description = "Read one"
inputs = { manual = "Document" }
output = "Page[]"
[pipe.read_all]
type = "PipeExtract"
description = "Read all"
inputs = { manuals = "Document[]" }
output = "Page[]"
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { doc = "Document" }
output = "Text"
prompt = "@doc"
`);
    expect(site(readings, "read").stage.source).toEqual({ from: "derived", rule: "stage.intake" });
    expect(site(readings, "read_all").stage.source).toEqual({
      from: "derived",
      rule: "stage.reads-reference",
    });
  });

  it("reads a contract-only signature as analysis", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { doc = "Text" }
output = "Text"
steps = [{ pipe = "later", result = "out" }]
[pipe.later]
description = "Not written yet"
inputs = { doc = "Text" }
output = "Text"
`);
    expect(site(readings, "later")).toMatchObject({
      pipeType: "PipeSignature",
      stage: { value: "analysis", source: { from: "derived", rule: "stage.other" } },
      task: { value: null, source: { from: "derived", rule: "task.pipe-type" } },
    });
  });
});

describe("the review round's refinements", () => {
  it("reads an AI step whose output batches and parallels gather into the main output as writing it", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeBatch"
description = "Main"
inputs = { topics = "Text[]" }
output = "Text[]"
branch_pipe_code = "both"
input_list_name = "topics"
input_item_name = "topic"
[pipe.both]
type = "PipeParallel"
description = "Both"
inputs = { topic = "Text" }
output = "Text"
branches = [{ pipe = "write", result = "draft" }]
[pipe.write]
type = "PipeLLM"
description = "Write"
inputs = { topic = "Text" }
output = "Text"
prompt = "@topic"
`);
    expect(readings.sites["t.main/item/branch_1"].stage.source).toEqual({
      from: "derived",
      rule: "stage.writes-main-output",
    });
  });

  it("reads an intent a concept declares along its refinement chain, when the word applies to it", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Essay]
description = "An essay"
refines = "Text"
hints = { intent = "prose" }
[concept.Score]
description = "A score"
refines = "Number"
hints = { intent = "rating" }
[concept.LongEssay]
description = "A long essay"
refines = "t.Essay"
[concept.Count]
description = "A count"
refines = "Number"
hints = { intent = "prose" }
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { topic = "Text" }
output = "Text"
steps = [
  { pipe = "essay", result = "essay" },
  { pipe = "score", result = "score" },
  { pipe = "count", result = "count" },
  { pipe = "say", result = "out" },
]
[pipe.essay]
type = "PipeLLM"
description = "Essay"
inputs = { topic = "Text" }
output = "LongEssay"
prompt = "@topic"
[pipe.score]
type = "PipeLLM"
description = "Score"
inputs = { essay = "LongEssay" }
output = "Score"
prompt = "@essay"
[pipe.count]
type = "PipeLLM"
description = "Count"
inputs = { essay = "LongEssay" }
output = "Count"
prompt = "@essay"
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { essay = "LongEssay" }
output = "Text"
prompt = "@essay"
`);
    expect(site(readings, "essay").task.source).toEqual({
      from: "derived",
      rule: "task.prose-output",
    });
    expect(site(readings, "score").task.source).toEqual({
      from: "derived",
      rule: "task.rating-output",
    });
    // prose does not apply to a number-valued concept, so Count holds no intent.
    expect(site(readings, "count").task.source).toEqual({ from: "derived", rule: "task.none" });
  });

  it("drops a field's word that does not apply to it under its key", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Notes]
description = "Notes"
[concept.Notes.structure]
gist = { type = "list", item_type = "text", description = "Gist", hints = { part = "summary" } }
count = { type = "integer", description = "Count", hints = { intent = "prose" } }
[concept.Check]
description = "A check"
[concept.Check.structure]
why = { type = "text", description = "Why", hints = { part = "verdict" } }
[concept.Draft]
description = "A draft"
[concept.Draft.structure]
lines = { type = "list", item_type = "text", description = "Lines", hints = { intent = "prose" } }
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { topic = "Text" }
output = "Text"
steps = [
  { pipe = "notes", result = "notes" },
  { pipe = "check", result = "check" },
  { pipe = "draft", result = "draft" },
  { pipe = "say", result = "out" },
]
[pipe.notes]
type = "PipeLLM"
description = "Notes"
inputs = { topic = "Text" }
output = "Notes"
prompt = "@topic"
[pipe.check]
type = "PipeLLM"
description = "Check"
inputs = { topic = "Text" }
output = "Check"
prompt = "@topic"
[pipe.draft]
type = "PipeLLM"
description = "Draft"
inputs = { topic = "Text" }
output = "Draft"
prompt = "@topic"
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { notes = "Notes", check = "Check", draft = "Draft" }
output = "Text"
prompt = "@notes @check @draft"
`);
    // summary does not apply to a list field, prose not to an integer one: Notes holds neither.
    expect(site(readings, "notes").task.source).toEqual({ from: "derived", rule: "task.none" });
    expect(valueNamed(readings, "notes").standing.source).toEqual({
      from: "derived",
      rule: "standing.other",
    });
    // verdict does not apply to a text field.
    expect(site(readings, "check").stage.source).toEqual({
      from: "derived",
      rule: "stage.ai-analysis",
    });
    // An intent on a list field is judged against its item, a text.
    expect(site(readings, "draft").task.source).toEqual({
      from: "derived",
      rule: "task.prose-output",
    });
  });

  it("reads a condition's alias as a value the thread runs through, readable by later steps", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { ticket = "Text", lang = "Number" }
output = "Text"
steps = [{ pipe = "route", result = "reply" }, { pipe = "log", result = "out" }]
[pipe.route]
type = "PipeCondition"
description = "Route"
inputs = { ticket = "Text" }
output = "Text"
expression = "ticket"
add_alias_from_expression_to = "kind"
outcomes = { bug = "answer" }
default_outcome = "continue"
[pipe.answer]
type = "PipeLLM"
description = "Answer"
inputs = { kind = "Text" }
output = "Text"
prompt = "@kind"
[pipe.log]
type = "PipeLLM"
description = "Log"
inputs = { kind = "Text", lang = "Number" }
output = "Text"
prompt = "@kind $lang"
`);
    expect(readings.values["t.main/step_1:alias:kind"]).toMatchObject({
      concept: "native.Text",
      kind: "alias",
      makers: ["t.main/step_1"],
      onThread: true,
      standing: { value: "working", source: { from: "derived", rule: "standing.other" } },
    });
    expect(readings.sites["t.main/step_1/outcome_bug"].reads).toEqual(["t.main/step_1:alias:kind"]);
    expect(readings.sites["t.main/step_2"].reads).toEqual([
      "t.main/step_1:alias:kind",
      "input:lang",
    ]);
    expect(readings.sites["t.main/step_2"].onThread).toBe(true);
  });
});

describe("the settled gaps", () => {
  it("numbers the private names a sequence's dotted batch_over steps take", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Catalog]
description = "A catalog"
[concept.Catalog.structure]
pages = { type = "list", item_type = "concept", item_concept_ref = "native.Page", description = "Pages" }
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { catalog = "Catalog" }
output = "Text[]"
steps = [
  { pipe = "look", batch_over = "catalog.pages", batch_as = "page", result = "first" },
  { pipe = "look", batch_over = "catalog.pages", batch_as = "page", result = "second" },
  { pipe = "inner", result = "third" },
]
[pipe.inner]
type = "PipeSequence"
description = "Inner"
inputs = { catalog = "Catalog" }
output = "Text[]"
steps = [{ pipe = "look", batch_over = "catalog.pages", batch_as = "page", result = "fourth" }]
[pipe.look]
type = "PipeLLM"
description = "Look"
inputs = { page = "Page" }
output = "Text"
prompt = "@page"
`);
    const bound = Object.values(readings.values).filter((value) => value.kind === "bound-list");
    expect(bound.map((value) => value.address)).toEqual([
      "t.main/step_1:_bound_catalog_pages",
      "t.main/step_2:_bound_catalog_pages_2",
      // Another sequence's steps take their names afresh.
      "t.main/step_3/step_1:_bound_catalog_pages",
    ]);
    expect(bound[0].concept).toBe("native.Page");
  });

  it("counts a native's pinned fields, inherited by a refinement, without making a structure of the method's own", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Scan]
description = "A scanned page"
refines = "Page"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { doc = "Document" }
output = "Text"
steps = [
  { pipe = "read", result = "scan" },
  { from = "scan.page_view.caption", result = "caption" },
  { pipe = "say", result = "out" },
]
[pipe.read]
type = "PipeLLM"
description = "Read"
inputs = { doc = "Document" }
output = "Scan"
prompt = "@doc"
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { caption = "Text" }
output = "Text"
prompt = "@caption"
`);
    expect(valueNamed(readings, "caption").concept).toBe("native.Text");
    expect(site(readings, "read").task.source).toEqual({ from: "derived", rule: "task.none" });
  });

  it("reads an enumeration field as of no value class: verdict applies, summary does not", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Call]
description = "A call"
[concept.Call.structure]
call = { description = "The call", choices = ["go", "stop"], hints = { part = "summary", intent = "prose" } }
[concept.Gate]
description = "A gate"
[concept.Gate.structure]
gate = { description = "The gate", choices = ["go", "stop"], hints = { part = "verdict" } }
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { topic = "Text" }
output = "Text"
steps = [{ pipe = "call", result = "call" }, { pipe = "gate", result = "gate" }, { pipe = "say", result = "out" }]
[pipe.call]
type = "PipeLLM"
description = "Call"
inputs = { topic = "Text" }
output = "Call"
prompt = "@topic"
[pipe.gate]
type = "PipeLLM"
description = "Gate"
inputs = { topic = "Text" }
output = "Gate"
prompt = "@topic"
[pipe.say]
type = "PipeLLM"
description = "Say"
inputs = { call = "Call", gate = "Gate" }
output = "Text"
prompt = "@call @gate"
`);
    expect(site(readings, "call").task.source).toEqual({ from: "derived", rule: "task.none" });
    expect(valueNamed(readings, "call").standing.source).toEqual({
      from: "derived",
      rule: "standing.other",
    });
    expect(site(readings, "gate").task.source).toEqual({
      from: "derived",
      rule: "task.verdict-output",
    });
  });

  it("reads a role a concept declares as stated, by the concept", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[concept.Playbook]
description = "A playbook"
refines = "Document"
hints = { role = "reference" }
[concept.TeamPlaybook]
description = "A team's playbook"
refines = "t.Playbook"
[pipe.main]
type = "PipeLLM"
description = "Main"
inputs = { doc = "Document", playbook = "TeamPlaybook", rules = { concept = "Playbook", hints = { role = "setting" } } }
output = "Text"
prompt = "@doc @playbook @rules"
`);
    expect(input(readings, "playbook").role).toEqual({
      value: "reference",
      source: { from: "stated", concept: "t.Playbook" },
    });
    expect(input(readings, "rules").role).toEqual({
      value: "setting",
      source: { from: "stated", pipe: "t.main" },
    });
    expect(input(readings, "doc").role.source).toEqual({
      from: "derived",
      rule: "role.first-file-input",
    });
  });

  it("reads the list a batch written on a step batches over at its site, and the items at its item site", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { photos = "Image[]" }
output = "Text[]"
steps = [{ pipe = "look", batch_over = "photos", batch_as = "photo", result = "notes" }]
[pipe.look]
type = "PipeLLM"
description = "Look"
inputs = { photo = "Image" }
output = "Text"
prompt = "@photo"
`);
    expect(readings.sites["t.main/step_1"].reads).toEqual(["input:photos"]);
    expect(readings.sites["t.main/step_1"].onThread).toBe(true);
    expect(readings.sites["t.main/step_1/item"].reads).toEqual(["t.main/step_1:item:photo"]);
  });

  it("counts a plain batch site as no reader for read-alike: its items count through the sites that read them", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { pictures = "Image[]", pages = "Image[]" }
output = "Text[]"
steps = [
  { pipe = "look", batch_over = "pictures", batch_as = "picture", result = "a" },
  { pipe = "look", batch_over = "pages", batch_as = "picture", result = "b" },
]
[pipe.look]
type = "PipeLLM"
description = "Look"
inputs = { picture = "Image" }
output = "Text"
prompt = "@picture"
`);
    // pictures is read item by item at step_1/item, pages at step_2/item: different sites.
    expect(input(readings, "pages").role.source).toEqual({
      from: "derived",
      rule: "role.other-file-input",
    });
  });
});

describe("a pipe's readings", () => {
  const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { topic = "Text" }
output = "Text"
steps = [{ pipe = "draft", result = "first" }, { pipe = "draft", result = "second" }]
[pipe.draft]
type = "PipeLLM"
description = "Draft"
inputs = { topic = "Text" }
output = "Text"
prompt = "@topic"
[pipe.spare]
type = "PipeLLM"
description = "Never run"
inputs = { topic = "Text" }
output = "Text"
prompt = "@topic"
`);

  it("is what its sites share, and none where they differ", () => {
    const draft = readings.pipes["t.draft"];
    expect(draft.sites).toEqual(["t.main/step_1", "t.main/step_2"]);
    // Only the second makes the main output.
    expect(readings.sites["t.main/step_1"].stage.source).toEqual({
      from: "derived",
      rule: "stage.ai-analysis",
    });
    expect(readings.sites["t.main/step_2"].stage.source).toEqual({
      from: "derived",
      rule: "stage.writes-main-output",
    });
    expect(draft.stage).toBeNull();
    expect(draft.task).toEqual({
      value: "writing",
      source: { from: "derived", rule: "task.text-output" },
    });
  });

  it("reads a pipe the main pipe never runs as the main pipe of a method of its own", () => {
    expect(readings.pipes["t.spare"]).toMatchObject({
      sites: [],
      stage: { value: "drafting", source: { from: "derived", rule: "stage.writes-main-output" } },
    });
  });
});

describe("a batch read as one step", () => {
  const method = (batchHints: string) =>
    read(`
domain = "t"
main_pipe = "main"
[concept.Check]
description = "A check"
[concept.Check.structure]
ok = { description = "Ok", hints = { part = "verdict" }, choices = ["yes", "no"] }
[pipe.main]
type = "PipeBatch"
description = "Main"
${batchHints}
inputs = { docs = "Text[]" }
output = "Check[]"
branch_pipe_code = "outer_item"
input_list_name = "docs"
input_item_name = "doc"
[pipe.outer_item]
type = "PipeBatch"
description = "Inner batch"
inputs = { doc = "Text" }
output = "Check[]"
branch_pipe_code = "check"
input_list_name = "doc"
input_item_name = "line"
[pipe.check]
type = "PipeLLM"
description = "Check"
inputs = { line = "Text" }
output = "Check"
prompt = "@line"
`);

  it("takes the batched pipe's readings, from the inside out", () => {
    const readings = method("");
    expect(readings.sites["t.main/item/item"].pipe).toBe("t.check");
    expect(readings.sites["t.main"].asOneStep?.stage).toEqual({
      value: "judgment",
      source: { from: "derived", rule: "stage.verdict-output" },
    });
    expect(readings.sites["t.main/item"].asOneStep?.focus.source).toEqual({
      from: "derived",
      rule: "focus.judgment",
    });
    // The site's own readings are untouched.
    expect(readings.sites["t.main"].stage.source).toEqual({ from: "derived", rule: "stage.group" });
  });

  it("lays the batch's stated keys over them, and derives the focus again from a stated stage", () => {
    const readings = method('hints = { stage = "support", stakes = "high" }');
    expect(readings.sites["t.main"].asOneStep).toEqual({
      stage: { value: "support", source: { from: "stated", pipe: "t.main" } },
      task: { value: "decision", source: { from: "derived", rule: "task.verdict-output" } },
      focus: { value: "minor", source: { from: "derived", rule: "focus.support" } },
      stakes: { value: "high", source: { from: "stated", pipe: "t.main" } },
    });
  });
});

describe("diagnostics", () => {
  it("reports a missing main pipe, and reads every pipe as its own method", () => {
    const readings = read(`
domain = "t"
[pipe.a]
type = "PipeLLM"
description = "A"
output = "Text"
prompt = "A"
`);
    expect(readings.mainPipe).toBeNull();
    expect(readings.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "missing-main-pipe",
    );
    expect(readings.pipes["t.a"].stage?.source).toEqual({
      from: "derived",
      rule: "stage.writes-main-output",
    });
  });

  it("walks from a main pipe the caller names", () => {
    const readings = read(
      `
domain = "t"
main_pipe = "a"
[pipe.a]
type = "PipeLLM"
description = "A"
output = "Text"
prompt = "A"
[pipe.b]
type = "PipeLLM"
description = "B"
output = "Text"
prompt = "B"
`,
      "b",
    );
    expect(readings.mainPipe).toBe("t.b");
  });

  it("reports an unresolved pipe reference", () => {
    const readings = read(`
domain = "t"
main_pipe = "main"
[pipe.main]
type = "PipeSequence"
description = "Main"
output = "Text"
steps = [{ pipe = "nowhere", result = "out" }]
`);
    expect(readings.diagnostics).toContainEqual(
      expect.objectContaining({ code: "unresolved-pipe-ref", path: "t.main/step_1" }),
    );
  });
});

describe("an output's presence marker", () => {
  const method = (marker: string) => `
domain = "t"
main_pipe = "main"
[concept.Review]
description = "A review"
[concept.Review.structure]
call = { description = "The call", hints = { part = "verdict" }, choices = ["go", "stop"] }
[pipe.main]
type = "PipeSequence"
description = "Main"
output = "Text"
steps = [{ pipe = "judge", result = "review" }, { pipe = "write", result = "letter" }]
[pipe.judge]
type = "PipeLLM"
description = "Judges"
output = "Review${marker}"
prompt = "Judge"
[pipe.write]
type = "PipeLLM"
description = "Writes"
output = "Text"
prompt = "Write"
`;

  it.each(["?", "??"])("changes no reading when it is %s", (marker) => {
    const plain = read(method(""));
    expect(site(plain, "judge").stage.value).toBe("judgment");
    expect(read(method(marker))).toEqual(plain);
  });
});

describe("a list whose items may be absent", () => {
  const method = (list: string, reading: string) => `
domain = "t"
main_pipe = "main"
[concept.Review]
description = "A review"
[concept.Review.structure]
call = { description = "The call", hints = { part = "verdict" }, choices = ["go", "stop"] }
[pipe.main]
type = "PipeSequence"
description = "Main"
inputs = { pages = "Image${list}", photos = "Image${list}" }
output = "Text"
steps = [
  { pipe = "judge_all", result = "reviews" },
  { pipe = "write", result = "letter" },
]
[pipe.judge_all]
type = "PipeBatch"
description = "Judges every page"
inputs = { pages = "Image${list}" }
output = "Review${list}"
branch_pipe_code = "judge"
input_list_name = "pages"
input_item_name = "page"
[pipe.judge]
type = "PipeLLM"
description = "Judges"
inputs = { page = "Image" }
output = "Review${reading}"
prompt = "Judge $page"
[pipe.write]
type = "PipeLLM"
description = "Writes"
inputs = { reviews = "Review${list}", photos = "Image${list}" }
output = "Text"
prompt = "Write from @reviews and @photos"
`;

  it("reads as the same list without the marker", () => {
    const plain = read(method("[]", ""));
    expect(site(plain, "judge").stage.value).toBe("judgment");
    expect(read(method("?[]", "??"))).toEqual(plain);
  });

  it("is an open list of its concept", () => {
    expect(parseConceptRef("acme->legal.Clause?[]")).toEqual({
      alias: "acme",
      domain: "legal",
      code: "Clause",
      multiplicity: true,
    });
  });

  it.each([
    "Clause?[3]",
    "Clause![]",
    "Clause??[]",
    "Clause?[]!",
    "Clause?[]?",
    "Clause[]?",
    "Clause[]!",
    "Clause[3]??",
  ])("reads no concept in %s", (ref) => {
    expect(parseConceptRef(ref)).toBeNull();
  });
});
