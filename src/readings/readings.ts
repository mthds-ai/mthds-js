/**
 * A method's default readings (MTHDS standard 13.0.0, "Default Readings"): what each site,
 * pipe, method input and value reads as where the method's hints are silent, each reading with
 * its source, by the rules in `rules.ts`.
 */

import {
  FOCUS_WORDS,
  PIPE_HINT_KEYS,
  ROLE_WORDS,
  STAGE_WORDS,
  STAKES_WORDS,
  TASK_WORDS,
  type FocusWord,
  type RoleWord,
  type StageWord,
  type StakesWord,
  type TaskWord,
} from "../protocol/intent_hints.js";
import { readMethodDecls, type PipeDecl } from "./bundles.js";
import { manifestMainPipe } from "./manifest.js";
import { ConceptKnowledge } from "./concepts.js";
import {
  DEFAULT_READINGS_STANDARD_VERSION,
  type ReadingRule,
  type ValueStanding,
} from "./rules.js";
import type {
  InputReadings,
  MethodReadings,
  MethodSource,
  PipeReadings,
  Reading,
  ReadingsDiagnostic,
  ReadingsOptions,
  SiteReadings,
  StepReadings,
  ValueReadings,
} from "./types.js";
import {
  BINDING_STEP_TYPE,
  CONTROLLER_TYPES,
  emptyWalk,
  namesRoutedOn,
  READINGS_MAX_SITES,
  SiteBudget,
  pipesRunFrom,
  walkFrom,
  walkMethod,
  type MethodWalk,
  type ValueKind,
  type WalkSite,
} from "./walk.js";

const statedBy = <T>(value: T, pipe: string): Reading<T> => ({
  value,
  source: { from: "stated", pipe },
});
const derived = <T>(value: T, rule: ReadingRule): Reading<T> => ({
  value,
  source: { from: "derived", rule },
});

function inVocabulary<T extends string>(words: readonly T[], word: unknown): word is T {
  return typeof word === "string" && (words as readonly string[]).includes(word);
}

/** The natives that hold a document, or the pages read off one. */
const DOCUMENT_NATIVES = ["Document", "Page", "TextAndImages"];
/** The natives a step reads off a file on the way to the content. */
const WORKING_NATIVES = ["Page", "TextAndImages", "SearchResult", "Html", "JSON"];
/** The values taken from a value the method already holds. */
const TAKEN_KINDS: ReadonlySet<ValueKind> = new Set(["batch-item", "binding-result", "bound-list"]);
/** An AI step runs one of these. */
const AI_TYPES: ReadonlySet<string> = new Set(["PipeLLM", "PipeImgGen", "PipeStructure"]);

// ─── Conditions ──────────────────────────────────────────────────────────────

const IDENTIFIER = "[A-Za-z_][A-Za-z0-9_]*";
const BARE_PATH = new RegExp(`^\\s*(${IDENTIFIER})\\.(${IDENTIFIER})\\s*$`);
const TEMPLATED_PATH = new RegExp(
  `^(\\s*)\\{\\{(-?)\\s*(${IDENTIFIER})\\.(${IDENTIFIER})\\s*(-?)\\}\\}(\\s*)$`,
);

/**
 * The input and the field a condition's routing reads, when it reads exactly one field of one
 * input, or `null`. An `expression` reads the field when it is the path `x.f`, whitespace around
 * it ignored. An `expression_template` reads it when it is `{{ x.f }}`, whitespace inside the
 * braces ignored, with no text around it the template would render: whitespace before it only
 * when it opens with `{{-`, and after it nothing but a single line break, or any whitespace when
 * it closes with `-}}`.
 */
export function routedPath(
  text: string,
  field: "expression" | "expression_template",
): { inputName: string; field: string } | null {
  if (field === "expression") {
    const bare = BARE_PATH.exec(text);
    return bare ? { inputName: bare[1], field: bare[2] } : null;
  }
  const templated = TEMPLATED_PATH.exec(text);
  if (!templated) return null;
  const [, before, stripBefore, inputName, name, stripAfter, after] = templated;
  if (before !== "" && stripBefore !== "-") return null;
  if (stripAfter !== "-" && !/^(?:\r?\n|\r)?$/.test(after)) return null;
  return { inputName, field: name };
}

/** A slot's multiplicity as the read-alike rule compares it: single, open list, or a list of a fixed count. */
function multiplicityKey(multiplicity: number | true | null): string {
  if (multiplicity === null || multiplicity === 1) return "single";
  return multiplicity === true ? "list" : `list:${multiplicity}`;
}

// ─── The readings over one walk ──────────────────────────────────────────────

class Reader {
  private readonly sites: WalkSite[];
  private readonly mainRef: string | null;
  private readonly declaredInputs: Map<string, PipeDecl["inputs"][number][1]>;
  /** Each batch item's list, by the item's address. */
  private readonly listOf: Map<string, string>;

  constructor(
    private readonly walk: MethodWalk,
    private readonly concepts: ConceptKnowledge,
  ) {
    this.sites = [...walk.sites.values()];
    const rootPipe = walk.root?.pipe ?? null;
    this.mainRef = rootPipe ? `${rootPipe.domain}.${rootPipe.code}` : null;
    this.declaredInputs = new Map(rootPipe?.inputs ?? []);
    this.listOf = new Map(
      walk.links.filter((link) => link.kind === "batch_item").map((link) => [link.to, link.from]),
    );
  }

  /**
   * Every value reached from the seeds by following the edges, each edge taken once: a worklist,
   * so the cost grows with the edges rather than with the edges times the length of a chain.
   */
  private static closure(seeds: Iterable<string>, edges: Map<string, string[]>): Set<string> {
    const reached = new Set(seeds);
    const pending = [...reached];
    for (let address = pending.pop(); address !== undefined; address = pending.pop()) {
      for (const next of edges.get(address) ?? []) {
        if (reached.has(next)) continue;
        reached.add(next);
        pending.push(next);
      }
    }
    return reached;
  }

  private static addEdge(edges: Map<string, string[]>, from: string, to: string): void {
    const list = edges.get(from);
    if (list === undefined) edges.set(from, [to]);
    else list.push(to);
  }

  private static isOperator(site: WalkSite): boolean {
    return !CONTROLLER_TYPES.has(site.pipeType);
  }

  /** The value a batch item stands for, through any depth of batches: the list, or a dotted path's root. */
  private readAs(address: string): string {
    const listOf = this.listOf;
    const seen = new Set([address]);
    let current = address;
    for (
      let list = listOf.get(current);
      list !== undefined && !seen.has(list);
      list = listOf.get(current)
    ) {
      seen.add(list);
      current = list;
    }
    return current;
  }

  // ── Inputs and their roles ──

  inputs(): InputReadings[] {
    const root = this.walk.root;
    if (root === null || this.mainRef === null) return [];
    const declared = [...this.declaredInputs];
    const fileInputs = declared
      .filter(([, slot]) => this.concepts.isFileValued(slot.concept))
      .map(([name]) => name);
    const inputs = declared.map(([name, slot], index): InputReadings => {
      const address = root.reads.find((read) => read.name === name)?.address ?? `input:${name}`;
      // The effective role: the slot's own hint over its concept's, key by key.
      const slotStates = Object.hasOwn(slot.hints, "role");
      const word = slotStates ? slot.hints.role : this.concepts.hints(slot.concept).role;
      let role: Reading<RoleWord>;
      if (inVocabulary(ROLE_WORDS, word)) {
        role = slotStates
          ? statedBy(word, this.mainRef as string)
          : {
              value: word,
              source: {
                from: "stated",
                concept: this.concepts.hintSource(slot.concept, "role") ?? undefined,
              },
            };
      } else if (fileInputs.length > 0) {
        role =
          name === fileInputs[0]
            ? derived("subject", "role.first-file-input")
            : fileInputs.includes(name)
              ? derived("reference", "role.other-file-input")
              : derived("context", "role.non-file-input");
      } else {
        role =
          index === 0
            ? derived("subject", "role.first-input")
            : derived("context", "role.other-input");
      }
      return { name, value: address, concept: slot.concept, role };
    });
    this.readAlike(inputs);
    return inputs;
  }

  /** The sites that read each value for the read-alike rule, a batch item counted as what it stands for. */
  private readersOf(): Map<string, Set<string>> {
    const readers = new Map<string, Set<string>>();
    const add = (address: string, path: string) => {
      const value = this.readAs(address);
      readers.set(value, (readers.get(value) ?? new Set()).add(path));
    };
    for (const site of this.sites) {
      if (site.pipeType === "PipeCondition" && site.pipe) {
        const routed = namesRoutedOn(site.pipe);
        for (const read of site.reads) if (routed.has(read.name)) add(read.address, site.path);
      } else if (site.dottedRoot !== null) {
        add(site.dottedRoot, site.path);
      } else if (Reader.isOperator(site)) {
        for (const read of site.reads) add(read.address, site.path);
      }
    }
    return readers;
  }

  private readAlike(inputs: InputReadings[]): void {
    const readers = this.readersOf();
    const groups = new Map<string, InputReadings[]>();
    for (const input of inputs) {
      const slot = this.declaredInputs.get(input.name);
      const signature = [...(readers.get(input.value) ?? [])].sort().join("\u0000");
      // Only file-valued inputs that state no effective role, read by at least one site, are read alike.
      if (!slot || signature === "" || input.role.source.from === "stated") continue;
      if (!this.concepts.isFileValued(slot.concept)) continue;
      const key = [slot.concept, multiplicityKey(slot.multiplicity), signature].join("\u0001");
      groups.set(key, [...(groups.get(key) ?? []), input]);
    }
    for (const [leader, ...others] of groups.values()) {
      for (const input of others) {
        input.role = {
          value: leader.role.value,
          source: { from: "derived", rule: "role.read-alike", input: leader.name },
        };
      }
    }
  }

  // ── The subject's thread ──

  thread(inputs: InputReadings[]): Reading<string>[] {
    const thread = new Map<string, Reading<string>>();
    for (const input of inputs) {
      if (input.role.value === "subject")
        thread.set(input.value, derived(input.value, "thread.subject-input"));
    }
    // The thread is listed in the order of a pass-by-pass reading: each pass takes the operator
    // sites in walk order, then the links, a site reaching its writes once it reads a value on
    // the thread, a link its value once its source is on it, until a pass reaches nothing new.
    // Rather than repeat whole passes, each site or link is scheduled once, at the first
    // position after the moment it can first fire: later in the same pass, else in the next.
    // Position `i` is the i-th site, and `sites.length + j` the j-th link.
    const width = this.sites.length + this.walk.links.length;
    const triggers = new Map<string, number[]>();
    this.sites.forEach((site, index) => {
      if (!Reader.isOperator(site) || site.writes.length === 0) return;
      for (const read of site.reads) Reader.addTrigger(triggers, read.address, index);
    });
    this.walk.links.forEach((link, index) =>
      Reader.addTrigger(triggers, link.from, this.sites.length + index),
    );
    const scheduled = new Set<number>();
    const queue = new MinHeap();
    const reachedAt = (address: string, pass: number, position: number) => {
      for (const item of triggers.get(address) ?? []) {
        if (scheduled.has(item)) continue;
        scheduled.add(item);
        queue.push((item > position ? pass : pass + 1) * width + item);
      }
    };
    for (const address of thread.keys()) reachedAt(address, 0, -1);
    for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
      const pass = Math.floor(key / width);
      const item = key - pass * width;
      const reached =
        item < this.sites.length
          ? this.sites[item].writes
          : [this.walk.links[item - this.sites.length].to];
      for (const address of reached) {
        if (thread.has(address)) continue;
        thread.set(address, derived(address, "thread.derived"));
        reachedAt(address, pass, item);
      }
    }
    return [...thread.values()];
  }

  private static addTrigger(triggers: Map<string, number[]>, address: string, item: number) {
    const list = triggers.get(address);
    if (list === undefined) triggers.set(address, [item]);
    else if (list[list.length - 1] !== item) list.push(item);
  }

  // ── The values ──

  values(inputs: InputReadings[], thread: ReadonlySet<string>): Record<string, ValueReadings> {
    const mainOutputs = new Set(this.walk.root?.writes ?? []);
    const values: Record<string, ValueReadings> = {};
    for (const input of inputs) {
      values[input.value] = {
        address: input.value,
        name: input.name,
        concept: input.concept,
        kind: "method-input",
        makers: [],
        standing: derived("working", "standing.method-input"),
        onThread: thread.has(input.value),
      };
    }
    for (const [address, value] of this.walk.values) {
      // A name an inner step reads that the main pipe does not declare holds no value.
      if (values[address] || value.kind === "method-input") continue;
      const concept = value.concept;
      const standing: Reading<ValueStanding> = mainOutputs.has(address)
        ? derived("deliverable", "standing.main-output")
        : TAKEN_KINDS.has(value.kind)
          ? derived("working", "standing.taken")
          : ConceptKnowledge.is(concept, ...WORKING_NATIVES)
            ? derived("working", "standing.working-native")
            : this.concepts.holdsPart(concept, "verdict", "metric", "evidence", "summary")
              ? derived("finding", "standing.finding-field")
              : this.concepts.isFileValued(concept)
                ? derived("deliverable", "standing.file")
                : derived("working", "standing.other");
      values[address] = {
        address,
        name: value.name,
        concept,
        kind: value.kind,
        makers: [...value.makers],
        standing,
        onThread: thread.has(address),
      };
    }
    return values;
  }

  /** The values that reach a deliverable: the main output and every value a PipeDocGen site reads, and what each is derived from. */
  private towardDelivery(): Set<string> {
    const seeds = [...(this.walk.root?.writes ?? [])];
    for (const site of this.sites) {
      if (site.pipeType === "PipeDocGen") for (const read of site.reads) seeds.push(read.address);
    }
    // Backwards: from a link's value to the value it is derived from, from an operator's output to what it reads.
    const derivedFrom = new Map<string, string[]>();
    for (const link of this.walk.links) Reader.addEdge(derivedFrom, link.to, link.from);
    for (const site of this.sites) {
      if (!Reader.isOperator(site)) continue;
      for (const address of site.writes)
        for (const read of site.reads) Reader.addEdge(derivedFrom, address, read.address);
    }
    return Reader.closure(seeds, derivedFrom);
  }

  // ── The steps ──

  steps(inputs: InputReadings[], thread: ReadonlySet<string>): Record<string, SiteReadings> {
    const roleOf = new Map(inputs.map((input) => [input.value, input.role.value]));
    // The main output, and every value batches and parallels alone gather or combine into it, at any depth.
    const gatheredFrom = new Map<string, string[]>();
    for (const link of this.walk.links) {
      if (link.kind === "batch_gather" || link.kind === "parallel_combine")
        Reader.addEdge(gatheredFrom, link.to, link.from);
    }
    const mainOutputs = Reader.closure(this.walk.root?.writes ?? [], gatheredFrom);
    const toDelivery = this.towardDelivery();
    const readings: Record<string, SiteReadings> = {};
    for (const site of this.sites) {
      const pipe = site.pipe;
      const pipeRef = pipe ? `${pipe.domain}.${pipe.code}` : null;
      const own = this.derive(site, {
        readsReference: site.reads.some((read) => {
          const role = roleOf.get(read.address);
          return role === "reference" || role === "setting";
        }),
        makesMainOutput: site.writes.some((address) => mainOutputs.has(address)),
        reachesDeliverable: site.writes.some((address) => toDelivery.has(address)),
      });
      const hints = pipe?.hints ?? {};
      const stage =
        pipeRef && inVocabulary(STAGE_WORDS, hints.stage)
          ? statedBy<StageWord | null>(hints.stage, pipeRef)
          : own.stage;
      readings[site.path] = {
        path: site.path,
        parent: site.parent,
        pipe: pipeRef,
        pipeType: site.pipeType,
        stage,
        task:
          pipeRef && inVocabulary(TASK_WORDS, hints.task)
            ? statedBy<TaskWord | null>(hints.task, pipeRef)
            : own.task,
        focus:
          pipeRef && inVocabulary(FOCUS_WORDS, hints.focus)
            ? statedBy<FocusWord>(hints.focus, pipeRef)
            : focusOf(stage.value),
        stakes:
          pipeRef && inVocabulary(STAKES_WORDS, hints.stakes)
            ? statedBy<StakesWord | null>(hints.stakes, pipeRef)
            : derived<StakesWord | null>(null, "stakes.unstated"),
        reads: site.reads.map((read) => read.address),
        writes: [...site.writes],
        onThread: site.reads.some((read) => thread.has(read.address)),
      };
    }
    // A controller is on the thread when a site below it is; children come after their parent, so walk backwards.
    for (const site of [...this.sites].reverse()) {
      if (site.parent !== null && readings[site.path].onThread)
        readings[site.parent].onThread = true;
    }
    // A batch read as one step, inside out, each batch read once.
    const oneStep = new Map<string, StepReadings | undefined>();
    const asOneStep = (path: string): StepReadings | undefined => {
      if (oneStep.has(path)) return oneStep.get(path);
      const site = this.walk.sites.get(path);
      const item = this.walk.sites.get(`${path}/item`);
      let step: StepReadings | undefined;
      if (site?.isBatch && item !== undefined) {
        const batched =
          (item.isBatch ? asOneStep(item.path) : undefined) ?? stepOf(readings[item.path]);
        step = withBatchHints(batched, stepOf(readings[path]));
      }
      oneStep.set(path, step);
      return step;
    };
    for (const site of this.sites) {
      const step = asOneStep(site.path);
      if (step !== undefined) readings[site.path].asOneStep = step;
    }
    return readings;
  }

  private derive(
    site: WalkSite,
    facts: { readsReference: boolean; makesMainOutput: boolean; reachesDeliverable: boolean },
  ): { stage: Reading<StageWord | null>; task: Reading<TaskWord | null> } {
    const pipe = site.pipe;
    const output = pipe?.output?.concept ?? null;
    const hasVerdict = this.concepts.holdsPart(output, "verdict");
    const slotConcepts = (pipe?.inputs ?? []).map(([, slot]) => slot.concept);
    const holdsProse =
      this.concepts.holdsPart(output, "body") || this.concepts.holdsIntent(output, "prose");
    const type = site.pipeType;

    let stage: Reading<StageWord | null>;
    if (type === BINDING_STEP_TYPE) stage = derived("support", "stage.binding-step");
    else if (type === "PipeCompose") stage = derived("support", "stage.compose");
    else if (type === "PipeCondition") {
      stage = this.routesOnVerdict(pipe)
        ? derived("judgment", "stage.condition-on-verdict")
        : derived(null, "stage.condition");
    } else if (CONTROLLER_TYPES.has(type)) stage = derived(null, "stage.group");
    else if (hasVerdict) stage = derived("judgment", "stage.verdict-output");
    else if (type === "PipeDocGen") stage = derived("delivery", "stage.doc-gen");
    else if (type === "PipeSpeechGen") stage = derived("delivery", "stage.speech-gen");
    else if (type === "PipeSearch") stage = derived("research", "stage.search");
    else if (type === "PipeJudge") stage = derived("judgment", "stage.judge");
    else if (type === "PipeExtract" || type === "PipeTranscribe") {
      stage = facts.readsReference
        ? derived("support", "stage.reads-reference")
        : derived("intake", "stage.intake");
    } else if (AI_TYPES.has(type)) {
      stage = facts.makesMainOutput
        ? derived("drafting", "stage.writes-main-output")
        : holdsProse && facts.reachesDeliverable
          ? derived("drafting", "stage.writes-toward-deliverable")
          : derived("analysis", "stage.ai-analysis");
    } else stage = derived("analysis", "stage.other");

    let task: Reading<TaskWord | null>;
    if (type !== "PipeLLM" && type !== "PipeStructure") task = derived(null, "task.pipe-type");
    else if (hasVerdict) task = derived("decision", "task.verdict-output");
    else if (this.concepts.reaches(output, "Choice", "YesNo"))
      task = derived("classification", "task.choice-output");
    else if (slotConcepts.some((concept) => this.concepts.reaches(concept, "Image"))) {
      task = derived("inspection", "task.reads-image");
    } else if (holdsProse) task = derived("writing", "task.prose-output");
    else if (
      this.concepts.reaches(output, "Rating") ||
      this.concepts.holdsIntent(output, "rating")
    ) {
      task = derived("scoring", "task.rating-output");
    } else if (this.concepts.holdsPart(output, "summary")) {
      task = derived("summarization", "task.summary-output");
    } else if (this.concepts.reaches(output, "Text")) task = derived("writing", "task.text-output");
    else if (
      slotConcepts.some((concept) => this.concepts.reaches(concept, ...DOCUMENT_NATIVES)) &&
      this.concepts.isStructure(output)
    ) {
      task = derived("extraction", "task.document-to-structure");
    } else task = derived(null, "task.none");
    return { stage, task };
  }

  /** Whether a condition routes on a verdict: its routing reads exactly one field of an input, a verdict field. */
  private routesOnVerdict(pipe: PipeDecl | null): boolean {
    if (pipe === null) return false;
    const path = routedPath(pipe.expression, pipe.expressionField);
    if (path === null) return false;
    const concept = pipe.inputs.find(([name]) => name === path.inputName)?.[1].concept ?? null;
    return this.concepts.fieldsWithHint(concept, "part", "verdict").includes(path.field);
  }
}

/** A binary min-heap of numbers. */
class MinHeap {
  private readonly items: number[] = [];

  push(value: number): void {
    const items = this.items;
    let index = items.push(value) - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (items[parent] <= value) break;
      items[index] = items[parent];
      index = parent;
    }
    items[index] = value;
  }

  pop(): number | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length === 0 || last === undefined) return top;
    let index = 0;
    for (;;) {
      const left = 2 * index + 1;
      if (left >= items.length) break;
      const child = left + 1 < items.length && items[left + 1] < items[left] ? left + 1 : left;
      if (items[child] >= last) break;
      items[index] = items[child];
      index = child;
    }
    items[index] = last;
    return top;
  }
}

function stepOf(site: SiteReadings): StepReadings {
  return { stage: site.stage, task: site.task, focus: site.focus, stakes: site.stakes };
}

/** The focus that follows a stage. */
function focusOf(stage: StageWord | null): Reading<FocusWord> {
  if (stage === "support") return derived("minor", "focus.support");
  if (stage === "judgment") return derived("key", "focus.judgment");
  return derived("standard", "focus.standard");
}

/**
 * A batch read as one step: each key the batch's hints state is the batch's, every other key
 * the batched pipe's; when the batch states its stage and neither states a focus, the focus is
 * derived again from that stage.
 */
function withBatchHints(batched: StepReadings, batch: StepReadings): StepReadings {
  const pick = <T>(own: Reading<T>, fallback: Reading<T>): Reading<T> =>
    own.source.from === "stated" ? own : fallback;
  const stage = pick(batch.stage, batched.stage);
  const focusStated =
    batch.focus.source.from === "stated" || batched.focus.source.from === "stated";
  return {
    stage,
    task: pick(batch.task, batched.task),
    focus:
      !focusStated && batch.stage.source.from === "stated"
        ? focusOf(stage.value)
        : pick(batch.focus, batched.focus),
    stakes: pick(batch.stakes, batched.stakes),
  };
}

const sameReading = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function readOver(walk: MethodWalk, concepts: ConceptKnowledge) {
  const reader = new Reader(walk, concepts);
  const inputs = reader.inputs();
  const thread = reader.thread(inputs);
  const onThread = new Set(thread.map((entry) => entry.value));
  return { reader, inputs, thread, onThread, sites: reader.steps(inputs, onThread) };
}

/**
 * Each pipe's readings: per key, what all its sites share, or `null` where they differ. A pipe
 * the main pipe never runs, one outside `runByMain`, reads as the root site of a method whose
 * main pipe it is. A pipe the main pipe runs that has no site is one the walk did not reach
 * before a cap stopped it: it has no reading, and is returned in `leftOut`, in declaration order.
 */
function pipeReadings(
  sites: Record<string, SiteReadings>,
  everyPipe: PipeDecl[],
  runByMain: ReadonlySet<PipeDecl>,
  readAsMain: (pipe: PipeDecl) => SiteReadings | undefined,
): { pipes: Record<string, PipeReadings>; leftOut: string[] } {
  const bySite = new Map<string, SiteReadings[]>();
  for (const site of Object.values(sites)) {
    if (site.pipe === null) continue;
    const list = bySite.get(site.pipe);
    if (list === undefined) bySite.set(site.pipe, [site]);
    else list.push(site);
  }
  const pipes: Record<string, PipeReadings> = {};
  for (const [pipe, list] of bySite) {
    const shared = <K extends (typeof PIPE_HINT_KEYS)[number]>(key: K): SiteReadings[K] | null =>
      list.every((site) => sameReading(site[key], list[0][key])) ? list[0][key] : null;
    pipes[pipe] = {
      pipe,
      sites: list.map((site) => site.path),
      stage: shared("stage"),
      task: shared("task"),
      focus: shared("focus"),
      stakes: shared("stakes"),
    };
  }
  const leftOut: string[] = [];
  for (const pipe of everyPipe) {
    const ref = `${pipe.domain}.${pipe.code}`;
    if (pipes[ref]) continue;
    if (runByMain.has(pipe)) {
      leftOut.push(ref);
      continue;
    }
    const root = readAsMain(pipe);
    if (root === undefined) continue;
    pipes[ref] = {
      pipe: ref,
      sites: [],
      stage: root.stage,
      task: root.task,
      focus: root.focus,
      stakes: root.stakes,
    };
  }
  return { pipes, leftOut };
}

/** How many of the pipes a cap left out a diagnostic names before giving the count of the rest. */
const LEFT_OUT_NAMED = 10;

/** What a truncation diagnostic adds when the walk stopped before reaching pipes the main pipe runs: their count and names. */
function leftOutClause(leftOut: readonly string[]): string {
  if (leftOut.length === 0) return "";
  const named = leftOut.slice(0, LEFT_OUT_NAMED).join(", ");
  const rest = leftOut.length - LEFT_OUT_NAMED;
  const count = leftOut.length === 1 ? "the 1 pipe" : `the ${leftOut.length} pipes`;
  return `; ${count} the main pipe runs that the walk did not reach before it stopped ${leftOut.length === 1 ? "has" : "have"} no reading: ${named}${rest > 0 ? `, and ${rest} more` : ""}`;
}

/** The cap a caller asks for: a positive integer. */
function siteCap(options: ReadingsOptions): number {
  const cap = options.maxSites ?? READINGS_MAX_SITES;
  if (!Number.isInteger(cap) || cap < 1)
    throw new RangeError(`maxSites must be a positive integer, got ${String(cap)}`);
  return cap;
}

/**
 * A method's default readings, from its bundles as the standard writes them: each site's and
 * each pipe's stage, task, focus and stakes, each method input's role, each value's standing,
 * and the subject's thread, every reading stated by a hint or derived by a named rule.
 *
 * The main pipe is `method.mainPipe` when it is given, `null` naming none; else, with
 * `method.manifest`, the one the manifest names, resolved as a runner resolves it; else the
 * `main_pipe` of the one bundle declaring one, none when several bundles declare one.
 *
 * Its walks add at most `options.maxSites` sites, `READINGS_MAX_SITES` by default, counting the
 * walk from the main pipe first, then the walk from each pipe it never runs, and none goes
 * deeper than `READINGS_MAX_DEPTH`. Past either cap a walk stops, and a `readings-truncated`
 * diagnostic says which cap and how many sites were kept, and names the pipes the main pipe runs
 * that the walk did not reach before it stopped, which have no reading. A pipe the main pipe never runs is decided on the pipe
 * references, so a cap never makes a pipe it runs read as one of its own.
 */
export function defaultReadings(
  method: MethodSource,
  options: ReadingsOptions = {},
): MethodReadings {
  const budget = new SiteBudget(siteCap(options));
  const diagnostics: ReadingsDiagnostic[] = [];
  const decls = readMethodDecls(method.bundles, diagnostics);
  const concepts = new ConceptKnowledge(decls);
  let walk: MethodWalk;
  if (method.mainPipe === undefined && method.manifest !== undefined) {
    const named = manifestMainPipe(method.manifest, decls);
    diagnostics.push(...named.diagnostics);
    walk =
      named.mainPipe === null
        ? emptyWalk()
        : walkMethod(decls, concepts, named.mainPipe, diagnostics, budget);
  } else {
    walk = walkMethod(decls, concepts, method.mainPipe, diagnostics, budget);
  }
  const cutBy = { sites: budget.sitesRefusedAt, depth: budget.depthRefusedAt };
  const { reader, inputs, thread, onThread, sites } = readOver(walk, concepts);
  const everyPipe = [...decls.domains.values()].flatMap((domain) => [...domain.pipes.values()]);
  const readAsMain = (pipe: PipeDecl) => {
    // Once the cap on sites is reached no walk adds a site, so the pipes not yet read are left out.
    if (budget.exhausted) {
      budget.sitesRefusedAt ??= `${pipe.domain}.${pipe.code}`;
      return undefined;
    }
    // Only the pipe's own site is read: a controller's readings never depend on the sites below
    // it, which are read as pipes of their own. Its walk's diagnostics are not the method's.
    const own = walkFrom(decls, concepts, pipe, [], budget, true);
    return readOver(own, concepts).sites[own.mainPipe as string];
  };
  // The pipes the main pipe runs are decided on the pipe references, never on the sites walked.
  const entry = walk.root?.pipe ?? null;
  const runByMain: ReadonlySet<PipeDecl> = entry === null ? new Set() : pipesRunFrom(decls, entry);
  const { pipes, leftOut } = pipeReadings(sites, everyPipe, runByMain, readAsMain);
  const kept = walk.sites.size;
  if (cutBy.depth !== null) {
    diagnostics.push({
      severity: "warning",
      code: "readings-truncated",
      message: `the walk from the main pipe stopped at the cap of ${budget.maxDepth} levels of nesting: the ${kept} sites met before it are kept, and the sites past it are not read${leftOutClause(leftOut)}`,
      path: cutBy.depth,
    });
  } else if (cutBy.sites !== null) {
    diagnostics.push({
      severity: "warning",
      code: "readings-truncated",
      message: `the walk stopped at the cap of ${budget.limit} sites: the ${kept} sites first met from the main pipe are kept, the sites past them and the pipes the main pipe never runs are not read${leftOutClause(leftOut)}`,
      path: cutBy.sites,
    });
  }
  if (cutBy.sites === null && budget.sitesRefusedAt !== null) {
    diagnostics.push({
      severity: "warning",
      code: "readings-truncated",
      message: `the walks stopped at the cap of ${budget.limit} sites: the main pipe's ${kept} sites are kept, and the pipes the main pipe never runs that were not read by then are left out of pipes`,
    });
  }
  return {
    standardVersion: DEFAULT_READINGS_STANDARD_VERSION,
    mainPipe: walk.mainPipe,
    sites,
    pipes,
    inputs,
    values: reader.values(inputs, onThread),
    thread,
    diagnostics,
  };
}
