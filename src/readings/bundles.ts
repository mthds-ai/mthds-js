/**
 * Reading a method's `.mthds` texts into the declarations the readings need: each domain's
 * concepts and pipes, as the standard writes them.
 *
 * Lenient, like a drawing of a method: a part that cannot be read is passed over with a
 * diagnostic and the rest is still read, and nothing here throws on content. Judging whether a
 * method is valid is the validator's work; the readings are given for whatever could be read.
 */

import { parse as parseToml } from "smol-toml";

import type { MthdsBundleText, ReadingsDiagnostic } from "./types.js";

export const NATIVE_DOMAIN = "native";

/** The native concepts of the standard's pinned set (`docs/spec/native-concepts.md`). */
const NATIVE_CODES: ReadonlySet<string> = new Set([
  "Dynamic",
  "Text",
  "Image",
  "Document",
  "Audio",
  "Transcript",
  "TranscriptSegment",
  "Html",
  "TextAndImages",
  "Number",
  "YesNo",
  "Choice",
  "Rating",
  "Date",
  "Time",
  "Page",
  "JSON",
  "SearchResult",
  "Anything",
  "Composite",
]);

export function isNativeCode(code: string): boolean {
  return NATIVE_CODES.has(code);
}

/** A structure field as a concept declares it. */
export interface FieldDecl {
  name: string;
  /** Its `type` as written; `text` for the bare-string shorthand; `null` when it states none (a field of `choices` alone). */
  type: string | null;
  /** For a `concept` field, the concept it holds; for a list of concepts, the concept of its items; as `domain.Code`. */
  conceptRef: string | null;
  /** For a `list` field, its `item_type`. */
  itemType: string | null;
  hasChoices: boolean;
  /** Its own hints, as written. */
  hints: Readonly<Record<string, string>>;
}

export interface ConceptDecl {
  domain: string;
  code: string;
  /** The concept it refines, as `domain.Code`; `null` when it refines none. */
  refines: string | null;
  /** The fields of the structure table it declares; `null` when it declares none (or names a class). */
  structure: FieldDecl[] | null;
  /** Whether it declares a `structure` at all, a table or a class name. */
  declaresStructure: boolean;
  /** Its own hints, as written. */
  hints: Readonly<Record<string, string>>;
}

/** An input slot or an output, with its concept resolved to `domain.Code`. */
export interface SlotDecl {
  concept: string;
  multiplicity: number | true | null;
  hints: Readonly<Record<string, string>>;
}

/** A pipe step or a parallel branch. */
export interface SubPipeDecl {
  pipe: string;
  result: string | null;
  /** The list a step written with `batch_over` runs over, and the name each item takes. */
  batch: { over: string; as: string } | null;
}

export type SequenceStepDecl =
  | ({ kind: "pipe" } & SubPipeDecl)
  | { kind: "binding"; from: string; result: string };

export interface PipeDecl {
  domain: string;
  code: string;
  /** The pipe type as written, or `PipeSignature` for a pipe declared without an implementation. */
  type: string;
  inputs: [string, SlotDecl][];
  output: SlotDecl | null;
  /** The pipe's own hints, as written. */
  hints: Readonly<Record<string, string>>;
  steps: SequenceStepDecl[];
  branches: SubPipeDecl[];
  combinedOutput: string | null;
  addEachOutput: boolean;
  /** A condition's outcomes in the order written, each with the pipe it runs. */
  outcomes: [string, string][];
  defaultOutcome: string | null;
  expression: string;
  expressionField: "expression" | "expression_template";
  aliasFromExpression: string | null;
  /** A PipeBatch's branch and the names of its list and of each item. */
  branchPipe: string | null;
  listName: string | null;
  itemName: string | null;
}

export interface DomainDecls {
  domain: string;
  concepts: Map<string, ConceptDecl>;
  pipes: Map<string, PipeDecl>;
}

export interface MethodDecls {
  domains: Map<string, DomainDecls>;
  /** The first bundle's domain, the domain a bare entry ref is read in when no bundle declares `main_pipe`. */
  firstDomain: string | null;
  /** The first `main_pipe` a bundle declares, with that bundle's domain. */
  mainPipe: { ref: string; domain: string } | null;
}

const UNKNOWN_DOMAIN = "_unknown";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** A hints table's string words, as written. */
export function readHints(raw: unknown): Record<string, string> {
  const hints: Record<string, string> = {};
  if (!isPlainObject(raw)) return hints;
  for (const [key, word] of Object.entries(raw)) {
    if (typeof word === "string") hints[key] = word;
  }
  return hints;
}

const CONCEPT_REF = /^(?:([A-Za-z0-9_][A-Za-z0-9_.]*)\.)?([A-Za-z0-9_]+)(?:\[(\d*)\])?([?!])?$/;

interface ConceptRefParts {
  domain: string | null;
  code: string;
  multiplicity: number | true | null;
}

/** A concept ref, `Code` or `domain.Code`, with an optional `[]`/`[N]` and an optional `?`/`!`. */
export function parseConceptRef(raw: unknown): ConceptRefParts | null {
  if (typeof raw !== "string") return null;
  const match = CONCEPT_REF.exec(raw.trim());
  if (!match) return null;
  const [, domain, code, multiplicity] = match;
  return {
    domain: domain ?? null,
    code,
    multiplicity:
      multiplicity === undefined
        ? null
        : multiplicity === ""
          ? true
          : Number.parseInt(multiplicity, 10),
  };
}

/** A concept ref resolved in a bundle: a bare code names a concept it declares, else a native, else one of its domain. */
function resolveConcept(
  parts: ConceptRefParts,
  domain: string,
  declared: ReadonlySet<string>,
): string {
  if (parts.domain !== null) return `${parts.domain}.${parts.code}`;
  if (!declared.has(parts.code) && isNativeCode(parts.code))
    return `${NATIVE_DOMAIN}.${parts.code}`;
  return `${domain}.${parts.code}`;
}

function readSlot(raw: unknown, domain: string, declared: ReadonlySet<string>): SlotDecl | null {
  const table = isPlainObject(raw) ? raw : null;
  const parts = parseConceptRef(table ? table.concept : raw);
  if (parts === null) return null;
  return {
    concept: resolveConcept(parts, domain, declared),
    multiplicity: parts.multiplicity,
    hints: table ? readHints(table.hints) : {},
  };
}

function readConcepts(
  raw: unknown,
  domain: string,
  diagnostics: ReadingsDiagnostic[],
): Map<string, ConceptDecl> {
  const concepts = new Map<string, ConceptDecl>();
  if (raw === undefined) return concepts;
  if (!isPlainObject(raw)) {
    diagnostics.push({
      severity: "warning",
      code: "invalid-bundle-shape",
      message: "the concept section is not a table",
      path: "concept",
    });
    return concepts;
  }
  const declared = new Set(Object.keys(raw));
  for (const [code, entry] of Object.entries(raw)) {
    if (typeof entry === "string") {
      concepts.set(code, {
        domain,
        code,
        refines: null,
        structure: null,
        declaresStructure: false,
        hints: {},
      });
      continue;
    }
    if (!isPlainObject(entry)) {
      diagnostics.push({
        severity: "warning",
        code: "invalid-concept-entry",
        message: `concept "${code}" is neither a table nor a description`,
        path: `concept.${code}`,
      });
      continue;
    }
    const refinesParts = parseConceptRef(entry.refines);
    const structure = isPlainObject(entry.structure)
      ? Object.entries(entry.structure).flatMap(([name, spec]): FieldDecl[] => {
          // A field written as a bare description is a text field.
          if (typeof spec === "string") {
            return [
              {
                name,
                type: "text",
                conceptRef: null,
                itemType: null,
                hasChoices: false,
                hints: {},
              },
            ];
          }
          if (!isPlainObject(spec)) return [];
          const type = str(spec.type);
          const refParts = parseConceptRef(
            type === "list" ? spec.item_concept_ref : spec.concept_ref,
          );
          return [
            {
              name,
              type,
              conceptRef: refParts ? resolveConcept(refParts, domain, declared) : null,
              itemType: str(spec.item_type),
              hasChoices: Array.isArray(spec.choices),
              hints: readHints(spec.hints),
            },
          ];
        })
      : null;
    concepts.set(code, {
      domain,
      code,
      refines: refinesParts ? resolveConcept(refinesParts, domain, declared) : null,
      structure,
      declaresStructure: entry.structure !== undefined,
      hints: readHints(entry.hints),
    });
  }
  return concepts;
}

function readSubPipe(raw: Record<string, unknown>): SubPipeDecl | null {
  const pipe = str(raw.pipe);
  if (pipe === null) return null;
  const over = str(raw.batch_over);
  const as = str(raw.batch_as);
  return {
    pipe,
    result: str(raw.result),
    batch: over !== null && as !== null ? { over, as } : null,
  };
}

/** A binding step's `from`, and a dotted `batch_over`: names separated by single dots. */
const BINDING_PATH = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)*$/;
/** A name a binding step stores its value under. */
const PLAIN_NAME = /^[a-z][a-z0-9_]*$/;

/**
 * A sequence's steps as written, each taking one step number: a step with `from` is a binding
 * step, and any other a pipe step, one batching over a dotted path included.
 */
function readSteps(raw: unknown): SequenceStepDecl[] {
  if (!Array.isArray(raw)) return [];
  const steps: SequenceStepDecl[] = [];
  for (const entry of raw) {
    if (!isPlainObject(entry)) continue;
    if (entry.from !== undefined) {
      // A binding step the runtime refuses binds nothing a later step could read: one carrying
      // `pipe` too, one without `result`, a `from` that is no path, a `result` that is no plain name.
      const from = str(entry.from);
      const result = str(entry.result);
      if (
        entry.pipe === undefined &&
        from !== null &&
        BINDING_PATH.test(from) &&
        result !== null &&
        PLAIN_NAME.test(result)
      ) {
        steps.push({ kind: "binding", from, result });
      }
      continue;
    }
    // A step batching over a dotted path is one step, which reads the value at the path's root.
    const step = readSubPipe(entry);
    if (step !== null) steps.push({ kind: "pipe", ...step });
  }
  return steps;
}

/** The keys a pipe declared without an implementation may carry. */
const SIGNATURE_KEYS = new Set([
  "description",
  "inputs",
  "output",
  "activity",
  "action",
  "hints",
  "signature_for",
]);

function readPipe(
  code: string,
  raw: Record<string, unknown>,
  domain: string,
  declared: ReadonlySet<string>,
  diagnostics: ReadingsDiagnostic[],
): PipeDecl | null {
  let type = str(raw.type);
  if (type === null) {
    if (raw.output === undefined || !Object.keys(raw).every((key) => SIGNATURE_KEYS.has(key))) {
      diagnostics.push({
        severity: "warning",
        code: "unknown-pipe-type",
        message: `pipe "${code}" states no type`,
        path: `pipe.${code}`,
      });
      return null;
    }
    type = "PipeSignature";
  }
  const inputs: [string, SlotDecl][] = [];
  if (isPlainObject(raw.inputs)) {
    for (const [name, slotRaw] of Object.entries(raw.inputs)) {
      const slot = readSlot(slotRaw, domain, declared);
      if (slot !== null) inputs.push([name, slot]);
      else
        diagnostics.push({
          severity: "warning",
          code: "invalid-concept-ref",
          message: `pipe "${code}": input "${name}" names no concept that can be read`,
          path: `pipe.${code}.inputs.${name}`,
        });
    }
  }
  const outcomes: [string, string][] = [];
  if (isPlainObject(raw.outcomes)) {
    for (const [key, value] of Object.entries(raw.outcomes)) {
      const target = isPlainObject(value) ? str(value.pipe) : str(value);
      if (target !== null) outcomes.push([key, target]);
    }
  }
  const defaultOutcome = isPlainObject(raw.default_outcome)
    ? str(raw.default_outcome.pipe)
    : str(raw.default_outcome);
  const expression = str(raw.expression);
  const template = str(raw.expression_template);
  return {
    domain,
    code,
    type,
    inputs,
    output: readSlot(raw.output, domain, declared),
    hints: readHints(raw.hints),
    steps: type === "PipeSequence" ? readSteps(raw.steps) : [],
    branches:
      type === "PipeParallel" && Array.isArray(raw.branches)
        ? raw.branches.flatMap((entry) => {
            // A parallel's branch is always a pipe step: a binding step, or a dotted `batch_over`, is refused there.
            if (!isPlainObject(entry) || entry.from !== undefined) return [];
            const branch = readSubPipe(entry);
            return branch === null ? [] : [branch];
          })
        : [],
    combinedOutput: str(raw.combined_output),
    addEachOutput: raw.add_each_output === true,
    outcomes,
    defaultOutcome,
    expression: expression ?? template ?? "",
    expressionField:
      expression === null && template !== null ? "expression_template" : "expression",
    aliasFromExpression: str(raw.add_alias_from_expression_to),
    branchPipe: str(raw.branch_pipe_code),
    listName: str(raw.input_list_name),
    itemName: str(raw.input_item_name),
  };
}

function bundleName(text: MthdsBundleText, index: number): string {
  return typeof text === "string" ? `bundle ${index + 1}` : text.name;
}

/**
 * Read a method's bundles into one set of declarations per domain. On a duplicate concept or
 * pipe the first bundle wins, except that a pipe's implementation wins over its declaration
 * without one; the main pipe is the first `main_pipe` a bundle declares.
 */
export function readMethodDecls(
  bundles: readonly MthdsBundleText[],
  diagnostics: ReadingsDiagnostic[],
): MethodDecls {
  const domains = new Map<string, DomainDecls>();
  let firstDomain: string | null = null;
  let mainPipe: MethodDecls["mainPipe"] = null;
  bundles.forEach((text, index) => {
    const name = bundleName(text, index);
    let root: Record<string, unknown>;
    try {
      root = parseToml(typeof text === "string" ? text : text.content);
    } catch (error) {
      diagnostics.push({
        severity: "error",
        code: "toml-parse-error",
        message: `${name}: ${error instanceof Error ? error.message : String(error)}`,
      });
      return;
    }
    const domain = str(root.domain) ?? UNKNOWN_DOMAIN;
    if (str(root.domain) === null) {
      diagnostics.push({
        severity: "warning",
        code: "missing-domain",
        message: `${name} declares no domain`,
      });
    }
    firstDomain ??= domain;
    const declaredPipe = str(root.main_pipe);
    if (mainPipe === null && declaredPipe !== null) mainPipe = { ref: declaredPipe, domain };
    const decls = domains.get(domain) ?? { domain, concepts: new Map(), pipes: new Map() };
    domains.set(domain, decls);
    const concepts = readConcepts(root.concept, domain, diagnostics);
    const declared = new Set(concepts.keys());
    for (const [code, concept] of concepts) {
      if (decls.concepts.has(code)) {
        diagnostics.push({
          severity: "warning",
          code: "duplicate-concept",
          message: `concept "${domain}.${code}" is declared more than once; the first declaration is read`,
          path: `concept.${code}`,
        });
      } else {
        decls.concepts.set(code, concept);
      }
    }
    if (root.pipe !== undefined && !isPlainObject(root.pipe)) {
      diagnostics.push({
        severity: "warning",
        code: "invalid-bundle-shape",
        message: `${name}: the pipe section is not a table`,
        path: "pipe",
      });
      return;
    }
    for (const [code, entry] of Object.entries(root.pipe ?? {})) {
      if (!isPlainObject(entry)) continue;
      const pipe = readPipe(code, entry, domain, declared, diagnostics);
      if (pipe === null) continue;
      const existing = decls.pipes.get(code);
      if (existing === undefined) {
        decls.pipes.set(code, pipe);
      } else if (existing.type === "PipeSignature" && pipe.type !== "PipeSignature") {
        decls.pipes.set(code, pipe);
      } else if (existing.type === pipe.type || pipe.type !== "PipeSignature") {
        diagnostics.push({
          severity: "warning",
          code: "duplicate-pipe",
          message: `pipe "${domain}.${code}" is declared more than once; the first declaration is read`,
          path: `pipe.${code}`,
        });
      }
    }
  });
  return { domains, firstDomain, mainPipe };
}
