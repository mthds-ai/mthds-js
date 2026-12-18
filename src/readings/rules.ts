/**
 * The rules that derive a method's default readings where its hints are silent, as MTHDS
 * standard 13.0.0 pins them (`docs/spec/default-readings.md` in the standard).
 *
 * Each rule is named by the standard's id, and each reading a rule derives carries that id as
 * its source (`{ from: "derived", rule }`). The rules of one reading are tried in the order this
 * table lists them, and the first that applies decides. `value` is the word the rule gives,
 * `null` where it gives none or a word that depends on the method (`role.read-alike`).
 */

import type { FocusWord, RoleWord, StageWord, TaskWord } from "../protocol/intent_hints.js";

/** The standard version whose rules this package implements. */
export const DEFAULT_READINGS_STANDARD_VERSION = "13.0.0";

/** What a value is to the reader of a method. */
export const VALUE_STANDINGS = ["deliverable", "finding", "working"] as const;

export type ValueStanding = (typeof VALUE_STANDINGS)[number];

interface RuleEntry<T> {
  /** The word the rule gives, or `null` when it gives none or a word that depends on the method. */
  readonly value: T | null;
  /** When the rule applies, in a sentence. */
  readonly when: string;
}

export const STAGE_RULES = {
  "stage.binding-step": { value: "support", when: "The site is a binding step" },
  "stage.compose": { value: "support", when: "It runs a PipeCompose" },
  "stage.condition-on-verdict": {
    value: "judgment",
    when: "It runs a PipeCondition that routes on a verdict",
  },
  "stage.condition": { value: null, when: "It runs any other PipeCondition" },
  "stage.group": {
    value: null,
    when: "It runs a PipeSequence, a PipeParallel or a PipeBatch, or is a batch site written as a step or a branch",
  },
  "stage.verdict-output": {
    value: "judgment",
    when: "It runs any other pipe whose output concept has a verdict field",
  },
  "stage.doc-gen": { value: "delivery", when: "It runs a PipeDocGen" },
  "stage.speech-gen": { value: "delivery", when: "It runs a PipeSpeechGen" },
  "stage.search": { value: "research", when: "It runs a PipeSearch" },
  "stage.judge": { value: "judgment", when: "It runs a PipeJudge" },
  "stage.reads-reference": {
    value: "support",
    when: "It runs a PipeExtract or a PipeTranscribe that reads a method input whose role is reference or setting",
  },
  "stage.intake": { value: "intake", when: "It runs any other PipeExtract or PipeTranscribe" },
  "stage.writes-main-output": {
    value: "drafting",
    when: "It is an AI step that makes the main output, directly or through batches and parallels alone that gather or combine the value it makes into the main output, at any depth",
  },
  "stage.writes-toward-deliverable": {
    value: "drafting",
    when: "It is an AI step whose output concept holds the part body or the intent prose, and whose output reaches a deliverable",
  },
  "stage.ai-analysis": { value: "analysis", when: "It is any other AI step" },
  "stage.other": {
    value: "analysis",
    when: "It runs any other pipe: a PipeFunc, or a contract-only signature",
  },
} as const satisfies Record<string, RuleEntry<StageWord>>;

export const TASK_RULES = {
  "task.pipe-type": { value: null, when: "It runs anything but a PipeLLM or a PipeStructure" },
  "task.verdict-output": { value: "decision", when: "Its output concept has a verdict field" },
  "task.choice-output": {
    value: "classification",
    when: "Its output concept reaches native.Choice or native.YesNo",
  },
  "task.reads-image": {
    value: "inspection",
    when: "An input its pipe declares has a concept that reaches native.Image",
  },
  "task.prose-output": {
    value: "writing",
    when: "Its output concept holds the part body or the intent prose",
  },
  "task.rating-output": {
    value: "scoring",
    when: "Its output concept reaches native.Rating, or holds the intent rating",
  },
  "task.summary-output": {
    value: "summarization",
    when: "Its output concept holds the part summary",
  },
  "task.text-output": { value: "writing", when: "Its output concept reaches native.Text" },
  "task.document-to-structure": {
    value: "extraction",
    when: "An input its pipe declares has a concept that reaches native.Document, native.Page or native.TextAndImages, and its output concept is a structure of the method's own",
  },
  "task.none": { value: null, when: "Any other PipeLLM or PipeStructure" },
} as const satisfies Record<string, RuleEntry<TaskWord>>;

export const FOCUS_RULES = {
  "focus.support": { value: "minor", when: "The site's stage is support" },
  "focus.judgment": { value: "key", when: "The site's stage is judgment" },
  "focus.standard": { value: "standard", when: "Its stage is anything else, or none" },
} as const satisfies Record<string, RuleEntry<FocusWord>>;

export const STAKES_RULES = {
  "stakes.unstated": {
    value: null,
    when: "Its pipe's hints state no stakes: stakes are never derived",
  },
} as const satisfies Record<string, RuleEntry<"high">>;

export const ROLE_RULES = {
  "role.first-file-input": {
    value: "subject",
    when: "The first file-valued input the main pipe declares",
  },
  "role.other-file-input": { value: "reference", when: "Another file-valued input" },
  "role.non-file-input": {
    value: "context",
    when: "An input that is not file-valued, when the main pipe declares a file-valued input",
  },
  "role.first-input": {
    value: "subject",
    when: "The first input the main pipe declares, when none is file-valued",
  },
  "role.other-input": { value: "context", when: "Another input, when none is file-valued" },
  "role.read-alike": {
    value: null,
    when: "Inputs stating no role, of one concept and one multiplicity, read by the same sites, take the role of the first of them",
  },
} as const satisfies Record<string, RuleEntry<RoleWord>>;

export const STANDING_RULES = {
  "standing.method-input": { value: "working", when: "A method input" },
  "standing.main-output": { value: "deliverable", when: "The main output" },
  "standing.taken": {
    value: "working",
    when: "A batch item, the result of a binding step, or the list a dotted batch_over binds: material taken from a value the method already holds",
  },
  "standing.working-native": {
    value: "working",
    when: "A value whose concept is native.Page, native.TextAndImages, native.SearchResult, native.Html or native.JSON",
  },
  "standing.finding-field": {
    value: "finding",
    when: "A value whose concept holds the part verdict, metric, evidence or summary",
  },
  "standing.file": { value: "deliverable", when: "A file-valued value" },
  "standing.other": { value: "working", when: "Any other value" },
} as const satisfies Record<string, RuleEntry<ValueStanding>>;

export const THREAD_RULES = {
  "thread.subject-input": {
    value: null,
    when: "A method input whose role is subject, stated or derived",
  },
  "thread.derived": { value: null, when: "A value derived from a value on the thread" },
} as const satisfies Record<string, RuleEntry<never>>;

export type StageRule = keyof typeof STAGE_RULES;
export type TaskRule = keyof typeof TASK_RULES;
export type FocusRule = keyof typeof FOCUS_RULES;
export type StakesRule = keyof typeof STAKES_RULES;
export type RoleRule = keyof typeof ROLE_RULES;
export type StandingRule = keyof typeof STANDING_RULES;
export type ThreadRule = keyof typeof THREAD_RULES;

/** Every rule id, whatever reading it derives. */
export type ReadingRule =
  | StageRule
  | TaskRule
  | FocusRule
  | StakesRule
  | RoleRule
  | StandingRule
  | ThreadRule;

/** Every rule, by the reading it derives. */
export const READING_RULES = {
  stage: STAGE_RULES,
  task: TASK_RULES,
  focus: FOCUS_RULES,
  stakes: STAKES_RULES,
  role: ROLE_RULES,
  standing: STANDING_RULES,
  thread: THREAD_RULES,
} as const;
