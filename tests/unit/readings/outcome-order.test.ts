/**
 * The declared order of a condition's outcomes, read from every TOML spelling of its keys. Where
 * several keys run one pipe, the first declared names the group's site, whatever it looks like.
 */

import { parse as parseToml } from "smol-toml";
import { describe, expect, it } from "vitest";
import { defaultReadings, outcomeOrderReader } from "../../../src/readings/index.js";

const HEAD = `domain = "t"\nmain_pipe = "c"\n`;
const FIELDS = `type = "PipeCondition"
description = "x"
inputs = { n = "Text" }
output = "Text"
expression = "n"
`;
const OPERATORS = ["p", "q"]
  .map(
    (code) =>
      `[pipe.${code}]\ntype = "PipeLLM"\ndescription = "x"\ninputs = {}\noutput = "Text"\nprompt = "x"\n`,
  )
  .join("");

/** A bundle whose condition `c` is written by `condition`, its own header included. */
const bundle = (condition: string) => `${HEAD}${condition}\n${OPERATORS}`;

/** The keys of the outcomes table of pipe `c`, as JavaScript lists them. */
const listedKeys = (content: string): string[] => {
  const { pipe } = parseToml(content) as unknown as { pipe: Record<string, { outcomes: object }> };
  return Object.keys(pipe.c.outcomes);
};

/** Each declares the outcomes `9`, `x` then `1`, with `9` and `1` running one pipe. */
const SPELLINGS: [string, string][] = [
  ["an inline table", `[pipe.c]\n${FIELDS}outcomes = { "9" = "p", x = "q", "1" = "p" }`],
  [
    "an inline table over several lines, with comments",
    `[pipe.c]\n${FIELDS}outcomes = { # "1" = "p", first\n  9 = "p", # }\n  x = "q",\n  1 = "p",\n}`,
  ],
  ["an outcomes section", `[pipe.c]\n${FIELDS}[pipe.c.outcomes]\n9 = "p"\nx = "q"\n1 = "p"`],
  [
    "an indented outcomes section, its header spaced",
    `[pipe.c]\n${FIELDS}  [ pipe . c . outcomes ] # 1\n  9 = "p"\n  x = "q"\n  1 = "p"`,
  ],
  [
    "a section per outcome",
    `[pipe.c]\n${FIELDS}[pipe.c.outcomes.9]\npipe = "p"\nlabel = "Nine"\n[pipe.c.outcomes.x]\npipe = "q"\n[pipe.c.outcomes."1"]\npipe = "p"`,
  ],
  [
    "sections of its outcomes around the pipe's own and another's",
    `[pipe.c.outcomes.9]\npipe = "p"\n[pipe.p.hints]\n[pipe.c.outcomes.x]\npipe = "q"\n[pipe.c]\n${FIELDS}[pipe.c.outcomes.1]\npipe = "p"`,
  ],
  [
    "dotted keys on the pipe",
    `[pipe.c]\n${FIELDS}outcomes.9 = "p"\noutcomes . x = "q"\noutcomes."1" = "p"`,
  ],
  [
    "dotted keys below each outcome",
    `[pipe.c]\n${FIELDS}outcomes.9.pipe = "p"\noutcomes.x.pipe = "q"\noutcomes.1.pipe = "p"`,
  ],
  [
    "dotted keys in an outcomes section",
    `[pipe.c]\n${FIELDS}[pipe.c.outcomes]\n9.pipe = "p"\nx.pipe = "q"\n1.pipe = "p"`,
  ],
  [
    "a quoted table name on the pipe",
    `[pipe.c]\n${FIELDS}"outcomes" = { "9" = "p", "x" = "q", "1" = "p" }`,
  ],
  [
    "quoted names in a header",
    `['pipe'."c"]\n${FIELDS}["pipe".'c'."outcomes"]\n'9' = "p"\nx = "q"\n'1' = "p"`,
  ],
  [
    "names spelled with escapes",
    `[pipe.c]\n${FIELDS}["pip\\u0065".c."out\\u0063omes"]\n"\\u0039" = "p"\nx = "q"\n"\\u0031" = "p"`,
  ],
  [
    "dotted keys in the pipe table",
    `[pipe]\n${FIELDS.replace(/^(?=.)/gm, "c.")}c.outcomes.9 = "p"\nc.outcomes.x = "q"\nc.outcomes.1 = "p"`,
  ],
  [
    "a pipe written as an inline table",
    `[pipe]\nc = { type = "PipeCondition", description = "x", inputs = { n = "Text" }, output = "Text", expression = "n", outcomes = { 9 = "p", x = "q", 1 = "p" } }`,
  ],
];

/** Parts of a bundle whose text could be taken for a key, a header or the end of a string. */
const NEIGHBOURS: [string, string][] = [
  [
    "a multi-line string holding an outcomes section",
    `[concept.A]\na = """\n[pipe.c.outcomes]\n1 = "p"\n\\"""\n9 = "p" """`,
  ],
  ["a multi-line literal string holding other quotes", `[concept.A]\na = '''\n"""\n1 = 'p' "\\'''`],
  // One row per kind of quote: in one row, the quotes left unread paired up and hid the fault.
  [
    "double-quoted multi-line strings ending with quotes of their own",
    `[concept.A]\na = """x""""\nb = """y"""""`,
  ],
  [
    "single-quoted multi-line strings ending with quotes of their own",
    `[concept.A]\na = '''x''''\nb = '''y'''''`,
  ],
  [
    "array lines that look like headers",
    `[concept.A]\na = [\n  ["9"],\n  [1], # ]\n  [\n    1,\n    { 4 = [[2]], 3 = "]" },\n  ]\n]`,
  ],
  [
    "values that look like keys",
    `[concept.A]\na = 9\nb = 1.5\nc = 07:32:00\nd = "1 = 2"\ne = [9, 1]`,
  ],
  ["empty strings and keys", `[concept.A]\n"" = ""\na = ''\nb = """"""\nc = ''''''`],
  ["keys that look renamed", `[concept.A]\nindex0_9 = "a"\n"ind\\u0065x1_1" = "b"\n9 = "c"`],
  ["quotes in comments and strings", `[concept.A]\n# it's 9 = "\na = "it's" # don't\n# """`],
];

describe("a condition's outcomes in declared order", () => {
  it.each(SPELLINGS)("names the group by its first declared key: %s", (_, condition) => {
    const content = bundle(condition);
    // What makes the case one: a parsed table lists the two integers first, the smaller leading.
    expect(listedKeys(content)).toEqual(["1", "9", "x"]);
    const readings = defaultReadings({ bundles: [content] });
    expect(readings.diagnostics).toEqual([]);
    expect(Object.keys(readings.sites)).toEqual(["t.c", "t.c/outcome_9", "t.c/outcome_x"]);
  });

  it.each(SPELLINGS)("reads the same with CRLF line ends: %s", (_, condition) => {
    const content = bundle(condition).replaceAll("\n", "\r\n");
    expect(outcomeOrderReader(content)("c", listedKeys(content))).toEqual(["9", "x", "1"]);
  });

  it.each(SPELLINGS)("reads the same behind a byte order mark: %s", (_, condition) => {
    // The first key could be taken for a renamed one, if the mark were read as part of it.
    const content = `\uFEFFindex0_9 = "a"\n9 = "b"\n${bundle(condition)}`;
    expect(outcomeOrderReader(content)("c", listedKeys(content))).toEqual(["9", "x", "1"]);
  });

  it.each(NEIGHBOURS)("is not misled by %s", (_, neighbour) => {
    for (const [, condition] of SPELLINGS) {
      for (const content of [
        bundle(`${neighbour}\n${condition}`),
        bundle(`${condition}\n${neighbour}`),
      ]) {
        expect(outcomeOrderReader(content)("c", listedKeys(content))).toEqual(["9", "x", "1"]);
      }
    }
  });
});

describe("outcomeOrderReader", () => {
  const content = bundle(`[pipe.c]\n${FIELDS}outcomes = { 10 = "p", b = "q", 2 = "p", a = "q" }`);

  it("keeps keys none of which JavaScript moves, in a list of its own", () => {
    const keys = ["b", "a", "01", "-1", "1.5"];
    const order = outcomeOrderReader(content)("c", keys);
    expect(order).toEqual(keys);
    expect(order).not.toBe(keys);
  });

  it("orders some of a table's keys, a key it does not hold coming last", () => {
    const read = outcomeOrderReader(content);
    expect(read("c", ["2", "10"])).toEqual(["10", "2"]);
    expect(read("c", ["2", "7", "10", "z"])).toEqual(["10", "2", "7", "z"]);
  });

  it("reads each pipe's own table, a pipe code that reads as a number included", () => {
    const read = outcomeOrderReader(
      `[pipe.1.outcomes]\n9 = "p"\n1 = "p"\n[pipe.d.outcomes]\n1 = "p"\n9 = "p"`,
    );
    expect(read("1", ["1", "9"])).toEqual(["9", "1"]);
    expect(read("d", ["1", "9"])).toEqual(["1", "9"]);
  });

  it("gives the keys back for a pipe with no outcomes table", () => {
    expect(outcomeOrderReader(content)("p", ["1", "9"])).toEqual(["1", "9"]);
    expect(outcomeOrderReader(content)("constructor", ["1", "9"])).toEqual(["1", "9"]);
  });

  it.each([`[pipe.c.outcomes]\n9 = "p`, `"\\q" = 1`, "}]{[,=", '"""', "a = '''", '"a\\'])(
    "gives the keys back for a text that is not TOML: %j",
    (broken) => {
      expect(outcomeOrderReader(broken)("c", ["1", "9"])).toEqual(["1", "9"]);
    },
  );

  it("costs one pass over a large bundle, whatever its strings and keys hold", () => {
    const large = bundle(
      [
        `[concept.A]\na = """${'9 = \\" ""'.repeat(100_000)}x"""`,
        `[concept.B]\na = [${'"1", '.repeat(50_000)}]`,
        `[concept.C]\n${Array.from({ length: 20_000 }, (_, n) => `index${n}_1 = 1\n"\\u0061${n}" = 1\n${n} = 1\n`).join("")}`,
        `[pipe.c]\n${FIELDS}outcomes.9 = "p"\noutcomes.1 = "p"`,
      ].join("\n"),
    );
    const read = outcomeOrderReader(large);
    const orders = new Set<string>();
    const started = performance.now();
    for (let asked = 0; asked < 2000; asked += 1) orders.add(read("c", ["1", "9"]).join());
    expect(performance.now() - started).toBeLessThan(2000);
    expect([...orders]).toEqual(["9,1"]);
  });
});
