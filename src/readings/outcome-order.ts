/**
 * The order a method declares a condition's outcomes in.
 *
 * The standard names an outcome group's site by the first of its keys in declared order. A parsed
 * TOML table keeps that order, except for a key that reads as an array index, such as `9` or
 * `"10"`: a JavaScript object lists those first, in numeric order, wherever they were written.
 *
 * The declared order is read back through the TOML parser itself, so that no spelling of a table
 * can be missed: an inline table, a section, a section per outcome, dotted keys, quoted names.
 * The text is parsed a second time with every index-like key renamed so that it no longer reads as
 * one, and the renamed table lists its keys as written. Only where a key stands has to be known
 * for that, never which table it belongs to, and TOML's punctuation alone settles it.
 */

import { parse as parseToml } from "smol-toml";

/** A key a JavaScript object may list before every other, whatever order the TOML wrote it in. */
const INDEX_LIKE = /^(?:0|[1-9][0-9]{0,9})$/;

/** A key that could be taken for a renamed one, with the number its prefix carries. */
const RENAMED_LIKE = /^index([0-9]+)_/;

/** What ends a bare key part, or a run of a value's characters, and a byte order mark opening the text. */
const DELIMITERS: ReadonlySet<string> = new Set("\uFEFF \t\r\n.=,#\"'[]{}");

/** One part of a key, `9` in `outcomes.9`, where it stands in the text and the name it spells. */
interface KeyPart {
  start: number;
  end: number;
  name: string;
}

/** Where the string opening at `start` ends, past its closing quotes; the text's end when it never closes. */
function stringEnd(content: string, start: number): number {
  const quote = content[start];
  const multiline = content.startsWith(quote.repeat(3), start);
  const closing = multiline ? quote.repeat(3) : quote;
  let at = start + closing.length;
  while (at < content.length && !content.startsWith(closing, at)) {
    at += quote === '"' && content[at] === "\\" ? 2 : 1;
  }
  at += closing.length;
  // A multi-line string may end with one or two quotes of its own, right before the closing ones.
  for (let own = 0; multiline && own < 2 && content[at] === quote; own += 1) at += 1;
  return Math.min(at, content.length);
}

/** The name a key part spells, its quotes and escapes resolved as TOML resolves them. */
function spelledName(part: string): string {
  if (part[0] !== '"' && part[0] !== "'") return part;
  if (part[0] === "'" || !part.includes("\\")) return part.slice(1, -1);
  return String(parseToml(`name = ${part}`).name);
}

/**
 * Every key part of a TOML text, in one pass over it. A key stands at the start of a top-level
 * line, between a header's brackets, or after the `{` or a `,` of an inline table, up to its `=`;
 * strings and comments are stepped over whole.
 */
function keyParts(content: string): KeyPart[] {
  const parts: KeyPart[] = [];
  /** The arrays and inline tables open here, each by its opening bracket. */
  const open: string[] = [];
  let inKey = true;
  let at = 0;
  while (at < content.length) {
    const char = content[at];
    if (char === "#") {
      const newline = content.indexOf("\n", at);
      at = newline === -1 ? content.length : newline;
      continue;
    }
    if (char === '"' || char === "'" || !DELIMITERS.has(char)) {
      const start = at;
      if (char === '"' || char === "'") at = stringEnd(content, at);
      else while (at < content.length && !DELIMITERS.has(content[at])) at += 1;
      if (inKey) parts.push({ start, end: at, name: spelledName(content.slice(start, at)) });
      continue;
    }
    if (char === "=") inKey = false;
    else if (char === "\n" && open.length === 0) inKey = true;
    else if (char === "{") {
      open.push(char);
      inKey = true;
    } else if (char === "[") {
      // Where a key is expected, the bracket is a header's, which holds a key.
      if (!inKey) open.push(char);
    } else if (char === "}" || char === "]") {
      if (open.length > 0) {
        open.pop();
        inKey = false;
      }
    } else if (char === ",") inKey = open.at(-1) === "{";
    at += 1;
  }
  return parts;
}

/** The text with every index-like key part renamed, and the prefix that renamed them. */
function withIndexKeysRenamed(content: string): { text: string; prefix: string } {
  const parts = keyParts(content);
  // The prefix is one no key of the text starts with, so a key that carries it was renamed here.
  const taken = new Set(parts.map(({ name }) => RENAMED_LIKE.exec(name)?.[1]));
  let free = 0;
  while (taken.has(String(free))) free += 1;
  const prefix = `index${free}_`;
  const pieces: string[] = [];
  let copied = 0;
  for (const { start, end, name } of parts) {
    if (!INDEX_LIKE.test(name)) continue;
    pieces.push(content.slice(copied, start), prefix, name);
    copied = end;
  }
  pieces.push(content.slice(copied));
  return { text: pieces.join(""), prefix };
}

function tableIn(parent: unknown, key: string): Record<string, unknown> | undefined {
  if (typeof parent !== "object" || parent === null || !Object.hasOwn(parent, key)) {
    return undefined;
  }
  const value = (parent as Record<string, unknown>)[key];
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Puts the outcome keys of one pipe, given as JavaScript lists them, in the order its bundle
 * declares them. Keys none of which reads as an index come back as given, JavaScript having moved
 * none of them; otherwise a key the pipe's `outcomes` table does not hold comes after the others.
 */
export type OutcomeOrderReader = (pipeCode: string, keys: readonly string[]) => string[];

/**
 * The reader of the declared outcome orders of one bundle, given the bundle's `.mthds` text. It
 * reads every TOML spelling of an `outcomes` table. The text is parsed again at most once, the
 * first time a pipe's keys hold one JavaScript may have moved, so the orders of all its conditions
 * cost one pass over it. It never throws: the keys of a text that is not TOML come back as given.
 */
export function outcomeOrderReader(content: string): OutcomeOrderReader {
  let renamed: { pipes: Record<string, unknown> | undefined; prefix: string } | undefined;
  const read = () => {
    try {
      const { text, prefix } = withIndexKeysRenamed(content);
      return { pipes: tableIn(parseToml(text), "pipe"), prefix };
    } catch {
      // Not TOML, which is for whoever parses the bundle to report.
      return { pipes: undefined, prefix: "" };
    }
  };
  return (pipeCode, keys) => {
    if (keys.length < 2 || !keys.some((key) => INDEX_LIKE.test(key))) return [...keys];
    renamed ??= read();
    const { pipes, prefix } = renamed;
    const code = INDEX_LIKE.test(pipeCode) ? `${prefix}${pipeCode}` : pipeCode;
    const outcomes = tableIn(tableIn(pipes, code), "outcomes");
    if (outcomes === undefined) return [...keys];
    const given = new Set(keys);
    const declared = Object.keys(outcomes)
      .map((key) => (key.startsWith(prefix) ? key.slice(prefix.length) : key))
      .filter((key) => given.has(key));
    return [...new Set([...declared, ...keys])];
  };
}
