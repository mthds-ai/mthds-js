/**
 * The walk of a method from its main pipe (MTHDS, "Default Readings", "The Method as Read"):
 * each site, the values each site reads and makes, each value's concept, and the links between
 * values that no step makes (a batch's list and its item, a branch's result and the value its
 * batch gathers or its parallel combines).
 *
 * Working memory is one flat namespace of named values: a sequence's steps read and add to
 * their controller's names, a parallel's branches and a condition's outcome groups each get a
 * copy, and a batch's `item` site reads the batch item under its item name. A method input is
 * addressed `input:<name>`, any other value `<site path>:<name>`. A pipe that already runs at a
 * site above ends the tree there.
 */

import type { MethodDecls, PipeDecl, SubPipeDecl } from "./bundles.js";
import type { ConceptKnowledge } from "./concepts.js";
import type { ReadingsDiagnostic } from "./types.js";

export const BINDING_STEP_TYPE = "BindingStep";
export const SIGNATURE_TYPE = "PipeSignature";

export const CONTROLLER_TYPES: ReadonlySet<string> = new Set([
  "PipeSequence",
  "PipeParallel",
  "PipeCondition",
  "PipeBatch",
]);

export interface WalkSite {
  path: string;
  parent: string | null;
  children: string[];
  /** The pipe run at the site; `null` for a binding step, a batch written on a step or a branch, and a dependency's pipe. */
  pipe: PipeDecl | null;
  pipeType: string;
  /** Whether it is a batch site: a PipeBatch's, or a step or branch carrying `batch_over`. */
  isBatch: boolean;
  /** For a batch written with a dotted `batch_over`: the value at the root of its path, which the site reads. */
  dottedRoot: string | null;
  /** The values its pipe's declared inputs hold there, by input name, in declared order. */
  reads: { name: string; address: string }[];
  /** The value it makes, or for a sequence or a condition the value it returns. */
  writes: string[];
}

/** What made a value, which some rules read. */
export const VALUE_KINDS = [
  "method-input",
  "output",
  "binding-result",
  "bound-list",
  "batch-item",
  "gathered-list",
  "combined-value",
  "alias",
] as const;

export type ValueKind = (typeof VALUE_KINDS)[number];

export interface WalkValue {
  name: string;
  concept: string | null;
  kind: ValueKind;
  /** The sites that make it: an operator's, a binding step's, a batch's or a parallel's, or the condition's for its alias. */
  makers: string[];
}

/** A link along which one value is derived from another that no operator step's reads and writes show. */
export interface WalkLink {
  kind: "dotted_bind" | "batch_item" | "batch_gather" | "parallel_combine" | "condition_alias";
  from: string;
  to: string;
}

/**
 * The cap on the sites one reading of a method walks, across the walk from its main pipe and the
 * walks from each pipe it never runs. A method that reuses a pipe expands it once per place it
 * is used, so a few lines can name an exponential tree; past the cap the walk stops, and the
 * readings say so in a `readings-truncated` diagnostic.
 */
export const READINGS_MAX_SITES = 2000;

/**
 * The deepest a site may sit below the root of its walk, the root being at depth 0. A runner
 * nests pipes a few dozen deep at most; past this depth the walk stops, as at the cap on sites,
 * before a chain of nested pipes can exhaust the call stack.
 */
export const READINGS_MAX_DEPTH = 200;

/**
 * The sites the walks of one reading may still add, shared by all of them, and the depth each
 * walk may reach. The cap on sites, once reached, stops every later walk; the cap on depth stops
 * only the walk that reaches it.
 */
export class SiteBudget {
  used = 0;
  /** The first site refused for the cap on sites. */
  sitesRefusedAt: string | null = null;
  /** The first site refused for the cap on depth. */
  depthRefusedAt: string | null = null;

  constructor(
    readonly limit: number,
    readonly maxDepth: number = READINGS_MAX_DEPTH,
  ) {}

  /** Whether the cap on sites is reached, so that no walk adds a site. */
  get exhausted(): boolean {
    return this.used >= this.limit;
  }
}

/** Thrown where a site would pass a limit, ending the walk; never leaves this module. */
class WalkLimitReached extends Error {}

export interface MethodWalk {
  mainPipe: string | null;
  root: WalkSite | null;
  sites: Map<string, WalkSite>;
  values: Map<string, WalkValue>;
  links: WalkLink[];
}

interface ScopeEntry {
  address: string;
}
type Scope = Map<string, ScopeEntry>;

/** `CamelCase` → `snake_case`, the name a run gives an output no step names. */
function snakeCase(code: string): string {
  return code
    .replace(/([A-Z]+)([A-Z][a-z0-9])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
}

function defaultName(concept: string | null): string {
  return concept === null ? "output" : snakeCase(concept.slice(concept.lastIndexOf(".") + 1));
}

/** The site a run's invocation path names: each `item_<n>` segment read as `item`. */
export function siteOfInvocation(invocationPath: string): string {
  return invocationPath
    .split("/")
    .map((segment) => (/^item_[1-9][0-9]*$/.test(segment) ? "item" : segment))
    .join("/");
}

/**
 * The private name a dotted `batch_over` binds its list under: `_bound_` and the path with each
 * `.` written `_`, followed by `_2`, `_3`, … when an earlier step of the same sequence took it.
 */
export function privateBindingName(path: string, taken: Set<string>): string {
  const base = `_bound_${path.replaceAll(".", "_")}`;
  let name = base;
  for (let suffix = 2; taken.has(name); suffix += 1) name = `${base}_${suffix}`;
  taken.add(name);
  return name;
}

/** An outcome key percent-encoded: every UTF-8 byte outside `A-Z a-z 0-9 - . _ ~` as `%XX`, upper-case. */
export function encodeOutcomeKey(key: string): string {
  let encoded = "";
  for (const byte of new TextEncoder().encode(key)) {
    const char = String.fromCharCode(byte);
    encoded += /[A-Za-z0-9\-._~]/.test(char)
      ? char
      : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return encoded;
}

type Walked = { output: string | null; eachOutputs: [string, string][] } | null;

const STRING_LITERAL = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g;
/** A template's `{{ … }}` and `{% … %}` blocks, a closing mark inside a quoted string not ending one. */
const TEMPLATE_BLOCK = new RegExp(
  String.raw`\{\{((?:${STRING_LITERAL.source}|[^"'}]|\}(?!\}))*)\}\}|\{%((?:${STRING_LITERAL.source}|[^"'%]|%(?!\}))*)%\}`,
  "g",
);
const ROOT_NAME = /(?<![.\w])[A-Za-z_][A-Za-z0-9_]*/g;

/** The names a condition's routing uses as the root of a variable, a name inside a quoted string not counting. */
export function namesRoutedOn(pipe: PipeDecl): Set<string> {
  const read =
    pipe.expressionField === "expression_template"
      ? [...pipe.expression.matchAll(TEMPLATE_BLOCK)]
          .map((block) => block[1] ?? block[2] ?? "")
          .join(" ")
      : pipe.expression;
  return new Set(read.replace(STRING_LITERAL, " ").match(ROOT_NAME) ?? []);
}

/**
 * The pipe a reference names, read in `domain` when it is a bare code: `"dependency"` for a
 * dependency's pipe (`alias->domain.code`), which is not read, and `null` when it names no pipe.
 */
function resolvePipeRef(
  decls: MethodDecls,
  ref: string,
  domain: string,
): PipeDecl | "dependency" | null {
  if (ref.includes("->")) return "dependency";
  const dot = ref.lastIndexOf(".");
  const pipeDomain = dot === -1 ? domain : ref.slice(0, dot);
  return decls.domains.get(pipeDomain)?.pipes.get(dot === -1 ? ref : ref.slice(dot + 1)) ?? null;
}

/**
 * The pipes a pipe references, which it runs at sites below its own: a sequence step's or a
 * parallel branch's `pipe`, a condition outcome's pipe, `default_outcome` included, and the pipe a
 * batch batches, a PipeBatch's `branch_pipe_code` or the `pipe` of a step or a branch carrying
 * `batch_over`. An outcome mapped to `fail` or `continue` references none, and an operator runs
 * no pipe. These are exactly the references the walk follows from a site of the pipe.
 */
function pipeReferences(pipe: PipeDecl): string[] {
  switch (pipe.type) {
    case "PipeSequence":
      return pipe.steps.flatMap((step) => (step.kind === "pipe" ? [step.pipe] : []));
    case "PipeParallel":
      return pipe.branches.map((branch) => branch.pipe);
    case "PipeCondition":
      return [...pipe.outcomes.map(([, ref]) => ref), pipe.defaultOutcome].filter(
        (ref): ref is string => ref !== null && ref !== "fail" && ref !== "continue",
      );
    case "PipeBatch":
      return pipe.branchPipe === null ? [] : [pipe.branchPipe];
    default:
      return [];
  }
}

/**
 * The pipes the main pipe runs, itself included: every pipe a chain of pipe references leads to
 * from it, a reference that resolves to no pipe, or to a dependency's, leading nowhere. A pipe the
 * main pipe never runs is one outside this set, decided on the pipes of the method and never on
 * the sites a bounded walk reached. Each pipe is visited once and each reference resolved once,
 * so the cost is linear in the pipes and their references.
 *
 * Since a site ends the tree only where its pipe already runs at a site above it, whose children
 * all have sites, a walk that no cap stops gives a site to exactly these pipes.
 */
export function pipesRunFrom(decls: MethodDecls, mainPipe: PipeDecl): Set<PipeDecl> {
  const reached = new Set<PipeDecl>([mainPipe]);
  const pending = [mainPipe];
  for (let pipe = pending.pop(); pipe !== undefined; pipe = pending.pop()) {
    for (const ref of pipeReferences(pipe)) {
      const target = resolvePipeRef(decls, ref, pipe.domain);
      if (target === null || target === "dependency" || reached.has(target)) continue;
      reached.add(target);
      pending.push(target);
    }
  }
  return reached;
}

class Walker {
  readonly sites = new Map<string, WalkSite>();
  readonly values = new Map<string, WalkValue>();
  readonly links: WalkLink[] = [];
  private readonly stack: string[] = [];
  /** Each site's depth below the root of the walk. */
  private readonly depths = new Map<string, number>();

  constructor(
    private readonly decls: MethodDecls,
    private readonly concepts: ConceptKnowledge,
    private readonly diagnostics: ReadingsDiagnostic[],
    private readonly budget: SiteBudget,
    /** Whether a controller at the root is read alone, its tree not walked. */
    private readonly rootOnly = false,
  ) {}

  resolve(ref: string, domain: string): PipeDecl | "dependency" | null {
    return resolvePipeRef(this.decls, ref, domain);
  }

  private mint(
    address: string,
    name: string,
    concept: string | null,
    maker: string | null,
    kind: ValueKind,
  ): string {
    const known = this.values.get(address);
    if (known === undefined) {
      this.values.set(address, { name, concept, kind, makers: maker === null ? [] : [maker] });
    } else if (maker !== null && !known.makers.includes(maker)) {
      known.makers.push(maker);
    }
    return address;
  }

  private addSite(
    site: Omit<WalkSite, "children" | "writes" | "isBatch" | "dottedRoot"> & Partial<WalkSite>,
  ): WalkSite {
    const depth = site.parent === null ? 0 : (this.depths.get(site.parent) ?? 0) + 1;
    if (this.budget.exhausted) {
      this.budget.sitesRefusedAt ??= site.path;
      throw new WalkLimitReached();
    }
    if (depth > this.budget.maxDepth) {
      this.budget.depthRefusedAt ??= site.path;
      throw new WalkLimitReached();
    }
    this.budget.used += 1;
    this.depths.set(site.path, depth);
    const full: WalkSite = { isBatch: false, dottedRoot: null, children: [], writes: [], ...site };
    this.sites.set(full.path, full);
    if (full.parent !== null) this.sites.get(full.parent)?.children.push(full.path);
    return full;
  }

  /** The value a name holds where a site runs; a name nothing holds is a method input. */
  private lookup(scope: Scope, name: string, concept: string | null): string {
    const entry = scope.get(name);
    if (entry !== undefined) return entry.address;
    const address = this.mint(`input:${name}`, name, concept, null, "method-input");
    scope.set(name, { address });
    return address;
  }

  private bindInputs(pipe: PipeDecl, scope: Scope): WalkSite["reads"] {
    return pipe.inputs.map(([name, slot]) => ({
      name,
      address: this.lookup(scope, name, slot.concept),
    }));
  }

  walkPipe(
    ref: string,
    domain: string,
    path: string,
    parent: string | null,
    scope: Scope,
    resultName: string | null,
  ): Walked {
    const pipe = this.resolve(ref, domain);
    if (pipe === null) {
      this.diagnostics.push({
        severity: "warning",
        code: "unresolved-pipe-ref",
        message: `pipe "${ref}" cannot be found; it has no site`,
        path,
      });
      return null;
    }
    if (pipe === "dependency") {
      this.diagnostics.push({
        severity: "warning",
        code: "unresolved-dependency",
        message: `pipe "${ref}" belongs to a dependency, which is not read: its site reads and makes values of no known concept`,
        path,
      });
      const site = this.addSite({ path, parent, pipe: null, pipeType: SIGNATURE_TYPE, reads: [] });
      const name = resultName ?? "output";
      site.writes = [this.mint(`${path}:${name}`, name, null, path, "output")];
      return { output: site.writes[0], eachOutputs: [] };
    }
    const qualified = `${pipe.domain}.${pipe.code}`;
    const site = this.addSite({
      path,
      parent,
      pipe,
      pipeType: pipe.type,
      reads: this.bindInputs(pipe, scope),
    });
    const isController = CONTROLLER_TYPES.has(pipe.type);
    if (isController && this.stack.includes(qualified)) {
      this.diagnostics.push({
        severity: "warning",
        code: "cyclic-pipe-ref",
        message: `pipe "${qualified}" already runs at a site above; its tree ends here`,
        path,
      });
      return { output: null, eachOutputs: [] };
    }
    // A controller's own readings never depend on the sites below it.
    if (isController && this.rootOnly && parent === null) return { output: null, eachOutputs: [] };
    if (!isController) {
      const name = resultName ?? defaultName(pipe.output?.concept ?? null);
      site.writes = [
        this.mint(`${path}:${name}`, name, pipe.output?.concept ?? null, path, "output"),
      ];
      return { output: site.writes[0], eachOutputs: [] };
    }
    this.stack.push(qualified);
    try {
      switch (pipe.type) {
        case "PipeSequence":
          return this.sequence(site, pipe, scope);
        case "PipeParallel":
          return this.parallel(site, pipe, scope, resultName);
        case "PipeCondition":
          return this.condition(site, pipe, scope, resultName);
        default:
          site.isBatch = true;
          return this.batch(
            site,
            pipe.domain,
            pipe.branchPipe,
            pipe.listName,
            pipe.itemName,
            pipe.output?.concept ?? null,
            scope,
            resultName,
            new Set(),
          );
      }
    } finally {
      this.stack.pop();
    }
  }

  private subPipe(
    sub: SubPipeDecl,
    domain: string,
    path: string,
    parent: string,
    scope: Scope,
    privateNames: Set<string>,
  ): Walked {
    if (sub.batch === null) return this.walkPipe(sub.pipe, domain, path, parent, scope, sub.result);
    // A step or a branch carrying `batch_over` is a batch site of its own, with no pipe; the pipe it batches runs below it.
    const resolved = this.resolve(sub.pipe, domain);
    const batched = resolved !== null && resolved !== "dependency" ? resolved : null;
    const site = this.addSite({
      path,
      parent,
      pipe: null,
      pipeType: "PipeBatch",
      reads: [],
      isBatch: true,
    });
    return this.batch(
      site,
      domain,
      sub.pipe,
      sub.batch.over,
      sub.batch.as,
      batched?.output?.concept ?? null,
      scope,
      sub.result,
      privateNames,
    );
  }

  private sequence(site: WalkSite, pipe: PipeDecl, scope: Scope): Walked {
    let last: string | null = null;
    // The private names its steps carrying a dotted `batch_over` have taken.
    const privateNames = new Set<string>();
    pipe.steps.forEach((step) => {
      const path = `${site.path}/step_${step.index + 1}`;
      if (step.kind === "binding") {
        const rootName = step.from.split(".")[0];
        const root = this.lookup(scope, rootName, null);
        const binding = this.addSite({
          path,
          parent: site.path,
          pipe: null,
          pipeType: BINDING_STEP_TYPE,
          reads: [{ name: rootName, address: root }],
        });
        const concept = this.concepts.walkPath(this.values.get(root)?.concept ?? null, step.from);
        if (concept === null && step.from.includes(".")) {
          this.diagnostics.push({
            severity: "warning",
            code: "binding-path-unresolved",
            message: `the path "${step.from}" cannot be walked through the declared structures`,
            path,
          });
        }
        const bound = this.mint(
          `${path}:${step.result}`,
          step.result,
          concept,
          path,
          "binding-result",
        );
        binding.writes = [bound];
        scope.set(step.result, { address: bound });
        last = bound;
        return;
      }
      const result = this.subPipe(step, pipe.domain, path, site.path, scope, privateNames);
      if (result === null) return;
      if (result.output !== null) {
        if (step.result !== null) scope.set(step.result, { address: result.output });
        last = result.output;
      }
      for (const [name, address] of result.eachOutputs) scope.set(name, { address });
    });
    site.writes = last === null ? [] : [last];
    return { output: last, eachOutputs: [] };
  }

  private parallel(
    site: WalkSite,
    pipe: PipeDecl,
    scope: Scope,
    resultName: string | null,
  ): Walked {
    const results: { sub: SubPipeDecl; output: string | null }[] = [];
    const privateNames = new Set<string>();
    pipe.branches.forEach((sub) => {
      const result = this.subPipe(
        sub,
        pipe.domain,
        `${site.path}/branch_${sub.index + 1}`,
        site.path,
        new Map(scope),
        privateNames,
      );
      if (result !== null) results.push({ sub, output: result.output });
    });
    const eachOutputs: [string, string][] = [];
    if (pipe.addEachOutput) {
      for (const { sub, output } of results)
        if (sub.result !== null && output !== null) eachOutputs.push([sub.result, output]);
    }
    const concept = pipe.output?.concept ?? null;
    const name = resultName ?? defaultName(concept);
    const combined = this.mint(`${site.path}:${name}`, name, concept, site.path, "combined-value");
    for (const { output } of results)
      if (output !== null)
        this.links.push({ kind: "parallel_combine", from: output, to: combined });
    site.writes = [combined];
    return { output: combined, eachOutputs };
  }

  private condition(
    site: WalkSite,
    pipe: PipeDecl,
    scope: Scope,
    resultName: string | null,
  ): Walked {
    const linksBefore = this.links.length;
    const conditionScope: Scope = new Map(scope);
    // The alias: a text the condition makes from the values its expression reads, readable at
    // its outcomes and by the steps after it.
    const eachOutputs: [string, string][] = [];
    if (pipe.aliasFromExpression !== null) {
      const alias = pipe.aliasFromExpression;
      const address = this.mint(
        `${site.path}:alias:${alias}`,
        alias,
        "native.Text",
        site.path,
        "alias",
      );
      const routed = namesRoutedOn(pipe);
      for (const read of site.reads) {
        if (routed.has(read.name))
          this.links.push({ kind: "condition_alias", from: read.address, to: address });
      }
      conditionScope.set(alias, { address });
      eachOutputs.push([alias, address]);
    }
    // Outcome groups: every outcome running one pipe, grouped by the pipe its reference resolves to.
    const groups: { keys: string[]; ref: string; resolved: string; viaDefault: boolean }[] = [];
    const add = (key: string | null, ref: string | null) => {
      if (ref === null || ref === "fail" || ref === "continue") return;
      const target = this.resolve(ref, pipe.domain);
      const resolved =
        target !== null && target !== "dependency" ? `${target.domain}.${target.code}` : ref;
      const group = groups.find((candidate) => candidate.resolved === resolved);
      if (group === undefined)
        groups.push({ keys: key === null ? [] : [key], ref, resolved, viaDefault: key === null });
      else if (key === null) group.viaDefault = true;
      else group.keys.push(key);
    };
    for (const [key, ref] of pipe.outcomes) add(key, ref);
    add(null, pipe.defaultOutcome);
    const outputs: string[] = [];
    for (const group of groups) {
      const segment =
        group.keys.length === 0 ? "default" : `outcome_${encodeOutcomeKey(group.keys[0])}`;
      const result = this.walkPipe(
        group.ref,
        pipe.domain,
        `${site.path}/${segment}`,
        site.path,
        new Map(conditionScope),
        resultName,
      );
      if (result?.output) outputs.push(result.output);
    }
    if (outputs.length === 0) {
      site.writes = [];
      return { output: null, eachOutputs };
    }
    if (outputs.length === 1) {
      site.writes = [outputs[0]];
      return { output: outputs[0], eachOutputs };
    }
    // One value whichever group runs: each group's output is renamed onto the condition's, which
    // takes the output the condition declares, since more than one pipe may make it.
    const name = this.values.get(outputs[0])?.name ?? resultName ?? "output";
    const kind = this.values.get(outputs[0])?.kind ?? "output";
    const shared = this.mint(
      `${site.path}:${name}`,
      name,
      pipe.output?.concept ?? null,
      null,
      kind,
    );
    for (const output of outputs)
      if (output.startsWith(`${site.path}/`)) this.rename(output, shared, site, linksBefore);
    site.writes = [shared];
    return { output: shared, eachOutputs };
  }

  /**
   * Put the value `to` in place of `from`, an output made below the condition `site`. Only the
   * sites from the condition down, and the links added since its walk began at `linksBefore`, can
   * hold that output, so no others are read: a method of many conditions costs one pass.
   */
  private rename(from: string, to: string, site: WalkSite, linksBefore: number): void {
    const makers = this.values.get(from)?.makers ?? [];
    const target = this.values.get(to);
    if (target)
      for (const maker of makers) if (!target.makers.includes(maker)) target.makers.push(maker);
    const pending = [site];
    for (let holder = pending.pop(); holder !== undefined; holder = pending.pop()) {
      for (const read of holder.reads) if (read.address === from) read.address = to;
      holder.writes = holder.writes.map((address) => (address === from ? to : address));
      if (holder.dottedRoot === from) holder.dottedRoot = to;
      for (const path of holder.children) {
        const child = this.sites.get(path);
        if (child !== undefined) pending.push(child);
      }
    }
    for (let index = linksBefore; index < this.links.length; index += 1) {
      const link = this.links[index];
      if (link.from === from) link.from = to;
      if (link.to === from) link.to = to;
    }
    this.values.delete(from);
  }

  private batch(
    site: WalkSite,
    domain: string,
    branchRef: string | null,
    listName: string | null,
    itemName: string | null,
    gatheredConcept: string | null,
    scope: Scope,
    resultName: string | null,
    privateNames: Set<string>,
  ): Walked {
    // The list it runs over. A batch written on a step or a branch reads it: under a plain
    // `batch_over`, the value held under that name; under a dotted one, the value at the root of
    // its path, binding the list the path reaches under a private name, as a value of its own.
    let list: string | null = null;
    let itemConcept: string | null = null;
    if (listName !== null) {
      const rootName = listName.split(".")[0];
      const root = this.lookup(scope, rootName, null);
      if (listName.includes(".")) {
        site.dottedRoot = root;
        site.reads.push({ name: rootName, address: root });
        itemConcept = this.concepts.walkPath(this.values.get(root)?.concept ?? null, listName);
        const privateName = privateBindingName(listName, privateNames);
        list = this.mint(
          `${site.path}:${privateName}`,
          privateName,
          itemConcept,
          site.path,
          "bound-list",
        );
        this.links.push({ kind: "dotted_bind", from: root, to: list });
      } else {
        if (site.pipe === null) site.reads.push({ name: rootName, address: root });
        itemConcept = this.values.get(root)?.concept ?? null;
        list = root;
      }
    }
    const branchScope: Scope = new Map(scope);
    let item: string | null = null;
    if (itemName !== null && list !== null) {
      item = this.mint(`${site.path}:item:${itemName}`, itemName, itemConcept, null, "batch-item");
      branchScope.set(itemName, { address: item });
      this.links.push({ kind: "batch_item", from: list, to: item });
    }
    let branchOutput: string | null = null;
    if (branchRef !== null) {
      const branch = this.walkPipe(
        branchRef,
        domain,
        `${site.path}/item`,
        site.path,
        branchScope,
        null,
      );
      branchOutput = branch?.output ?? null;
    }
    const name = resultName ?? defaultName(gatheredConcept);
    const gathered = this.mint(
      `${site.path}:${name}`,
      name,
      gatheredConcept,
      site.path,
      "gathered-list",
    );
    if (branchOutput !== null)
      this.links.push({ kind: "batch_gather", from: branchOutput, to: gathered });
    site.writes = [gathered];
    return { output: gathered, eachOutputs: [] };
  }
}

/**
 * The pipe a main pipe's name names. A domain-qualified name is read as written. A bare code is
 * the pipe of that code in the domain whose bundle declares it as its `main_pipe`, else in the
 * one domain holding a pipe of that code; with several such domains it is ambiguous.
 */
function resolveMainPipe(
  decls: MethodDecls,
  name: string,
  diagnostics: ReadingsDiagnostic[],
  severity: ReadingsDiagnostic["severity"],
): PipeDecl | null {
  const notFound = (): null => {
    diagnostics.push({
      severity,
      code: "unresolved-pipe-ref",
      message: `the main pipe "${name}" cannot be found`,
    });
    return null;
  };
  if (name.includes("->")) return notFound();
  const dot = name.lastIndexOf(".");
  if (dot !== -1)
    return decls.domains.get(name.slice(0, dot))?.pipes.get(name.slice(dot + 1)) ?? notFound();
  for (const declaration of decls.mainPipeDeclarations) {
    if (declaration.ref !== name) continue;
    const pipe = decls.domains.get(declaration.domain)?.pipes.get(name);
    if (pipe !== undefined) return pipe;
  }
  const holders = [...decls.domains.values()].flatMap((domain) => {
    const pipe = domain.pipes.get(name);
    return pipe === undefined ? [] : [pipe];
  });
  if (holders.length === 1) return holders[0];
  if (holders.length === 0) return notFound();
  diagnostics.push({
    severity: "error",
    code: "ambiguous-main-pipe",
    message: `the main pipe "${name}" names a pipe in several domains (${holders.map((pipe) => pipe.domain).join(", ")}); name it with its domain`,
  });
  return null;
}

/**
 * The pipe the walk starts from: the one named, else the pipe of its own domain that the one
 * bundle declaring a `main_pipe` names, else none, with an error when several bundles declare
 * one or the one declared is not a pipe of its domain. A `null` name, such as a manifest naming
 * no main pipe gives, names none: the bundles' own `main_pipe` is not read.
 */
function entryPipe(
  decls: MethodDecls,
  named: string | null | undefined,
  diagnostics: ReadingsDiagnostic[],
): PipeDecl | null {
  if (decls.firstDomain === null) {
    diagnostics.push({
      severity: "error",
      code: "no-entry-pipe",
      message: "no bundle could be read",
    });
    return null;
  }
  if (named === null) {
    diagnostics.push({
      severity: "warning",
      code: "missing-main-pipe",
      message: "no main pipe is named; every pipe reads as the main pipe of a method of its own",
    });
    return null;
  }
  if (named !== undefined) return resolveMainPipe(decls, named, diagnostics, "error");
  // A run that names no pipe starts at the one `main_pipe` the bundles declare: several declaring
  // one give no entry, whatever pipes they name, as the run is refused.
  const declarations = decls.mainPipeDeclarations;
  if (declarations.length > 1) {
    diagnostics.push({
      severity: "error",
      code: "ambiguous-main-pipe",
      message: `several bundles declare a main_pipe (${declarations.map(({ ref, domain }) => `${domain}.${ref}`).join(", ")}); the method has no main pipe, and every pipe reads as the main pipe of a method of its own`,
    });
    return null;
  }
  const declared = declarations[0];
  if (declared !== undefined) {
    // A bundle's `main_pipe` is a bare pipe code, naming a pipe of the bundle's own domain.
    if (declared.ref.includes(".") || declared.ref.includes("->")) {
      diagnostics.push({
        severity: "error",
        code: "unresolved-pipe-ref",
        message: `the bundle of domain "${declared.domain}" declares the main_pipe "${declared.ref}", which is not a pipe code; the method has no main pipe`,
      });
      return null;
    }
    return resolveMainPipe(decls, `${declared.domain}.${declared.ref}`, diagnostics, "error");
  }
  diagnostics.push({
    severity: "warning",
    code: "missing-main-pipe",
    message:
      "no bundle declares main_pipe; every pipe reads as the main pipe of a method of its own",
  });
  return null;
}

/**
 * Walk a method from one pipe, as its main pipe, spending the budget's sites. Where a site would
 * pass the cap on sites or on depth the walk stops, keeping the sites it added. With `rootOnly`,
 * a controller is read alone, as the root of a method whose readings are wanted for it only.
 */
export function walkFrom(
  decls: MethodDecls,
  concepts: ConceptKnowledge,
  pipe: PipeDecl,
  diagnostics: ReadingsDiagnostic[],
  budget: SiteBudget,
  rootOnly = false,
): MethodWalk {
  const walker = new Walker(decls, concepts, diagnostics, budget, rootOnly);
  const ref = `${pipe.domain}.${pipe.code}`;
  try {
    walker.walkPipe(ref, pipe.domain, ref, null, new Map(), null);
  } catch (error) {
    if (!(error instanceof WalkLimitReached)) throw error;
  }
  return {
    mainPipe: ref,
    root: walker.sites.get(ref) ?? null,
    sites: walker.sites,
    values: walker.values,
    links: walker.links,
  };
}

/**
 * Walk a method from its main pipe: the one named, else, when `mainPipe` is `undefined`, the
 * bundles' `main_pipe`. `null` names no main pipe.
 */
export function walkMethod(
  decls: MethodDecls,
  concepts: ConceptKnowledge,
  mainPipe: string | null | undefined,
  diagnostics: ReadingsDiagnostic[],
  budget: SiteBudget,
): MethodWalk {
  const entry = entryPipe(decls, mainPipe, diagnostics);
  if (entry === null) return emptyWalk();
  return walkFrom(decls, concepts, entry, diagnostics, budget);
}

/** The walk of a method with no main pipe: no site, no value. */
export function emptyWalk(): MethodWalk {
  return { mainPipe: null, root: null, sites: new Map(), values: new Map(), links: [] };
}
