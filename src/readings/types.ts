/**
 * The shape of a method's default readings, as MTHDS standard 13.0.0 defines them: what each
 * step, input and value of a method reads as, each reading with its source.
 *
 * Readings are addressed two ways. A **site** is one place in the tree of pipes the main pipe
 * runs, named by its site path: the root is the main pipe's `domain.code`, then `step_<n>` for a
 * sequence's step n (binding steps counted, a step carrying a dotted `batch_over` taking one
 * number), `branch_<n>` for a parallel's branch n, `outcome_<key>` for a condition's outcome
 * group named by its first key (percent-encoded), `default` for the group only the default
 * outcome runs, and `item` for the site at which a batch runs the pipe it batches, which stands
 * for every `item_<n>` a run names. A **pipe** is addressed by its `domain.code`. A **value** is
 * addressed as `input:<name>` for a method input and `<site path>:<name>` for any other.
 */

import type {
  FocusWord,
  RoleWord,
  StageWord,
  StakesWord,
  TaskWord,
} from "../protocol/intent_hints.js";
import type { ReadingRule, ValueStanding } from "./rules.js";
import type { ValueKind } from "./walk.js";

/**
 * Where a reading comes from. `stated`: a hint the method writes states it, a pipe's own `hints`
 * for a step's readings (`pipe`), or an input's effective `role` hint, its slot's (`pipe`, the
 * main pipe) or its concept's (`concept`, the concept along the refinement chain that states it).
 * `derived`: no hint states it, and the rule named derives it; `role.read-alike` also names the
 * input whose role it takes.
 */
export type ReadingSource =
  | { from: "stated"; pipe?: string; concept?: string }
  | { from: "derived"; rule: ReadingRule; input?: string };

/** One reading: its word, `null` where it gives none, and its source. */
export interface Reading<T> {
  value: T;
  source: ReadingSource;
}

/** The four readings of a step, one per pipe hint key. */
export interface StepReadings {
  stage: Reading<StageWord | null>;
  task: Reading<TaskWord | null>;
  focus: Reading<FocusWord>;
  stakes: Reading<StakesWord | null>;
}

/** What a step reads as at one site of the method. */
export interface SiteReadings extends StepReadings {
  /** The site's path from the main pipe. */
  path: string;
  /** The path of the controller holding the site, `null` for the main pipe's site. */
  parent: string | null;
  /**
   * The pipe run at the site, as `domain.code`; `null` for a binding step, a batch written
   * inline on a step (`batch_over`), and a pipe of a dependency (`alias->pipe`).
   */
  pipe: string | null;
  /** The pipe's type, `BindingStep` for a binding step, `PipeSignature` for a pipe declared without an implementation or a dependency's pipe. */
  pipeType: string;
  /** The values the site reads, by address: those its pipe's declared inputs hold there, in order; for a binding step or a batch carrying a dotted `batch_over`, the value at the root of its path. */
  reads: string[];
  /** The value the site makes, or for a sequence or a condition the value it returns. */
  writes: string[];
  /** Whether the site reads a value on the subject's thread, or runs a controller with a site below it on the thread. */
  onThread: boolean;
  /**
   * For a batch site: the batch read as one step (MTHDS, "A Batch Read as One Step"), its own
   * stated keys laid over the readings of its `item` site, inside out for a batch over a batch.
   */
  asOneStep?: StepReadings;
}

/**
 * What a pipe reads as: for each key, the reading every one of its sites shares, value and
 * source alike, or `null` where its sites read that key differently. A pipe the main pipe never
 * runs reads as it would at the root site of a method whose main pipe it is, and has no site.
 */
export interface PipeReadings {
  /** The pipe, as `domain.code`. */
  pipe: string;
  /** Its sites, in the order the walk meets them; empty for a pipe the main pipe never runs. */
  sites: string[];
  stage: Reading<StageWord | null> | null;
  task: Reading<TaskWord | null> | null;
  focus: Reading<FocusWord> | null;
  stakes: Reading<StakesWord | null> | null;
}

/** What one input of the method reads as. */
export interface InputReadings {
  name: string;
  /** The value's address, `input:<name>`. */
  value: string;
  /** The concept its slot declares, as `domain.Code`. */
  concept: string | null;
  role: Reading<RoleWord>;
}

/** What one value of the method reads as. */
export interface ValueReadings {
  address: string;
  name: string;
  /** The concept of the value, as `domain.Code`, by the standard's rules; `null` where the method does not say. */
  concept: string | null;
  /** The sites that make it; none for a method input or a batch item. */
  makers: string[];
  /**
   * What made it: a method input, an operator's `output`, a binding step's result, the list a
   * dotted `batch_over` binds, a batch item (which stands for every item of its list), the list a
   * batch gathers, the value a parallel combines, or a condition's alias.
   */
  kind: ValueKind;
  standing: Reading<ValueStanding>;
  onThread: boolean;
}

/** A problem met while reading the bundles; the readings are given for whatever could be read. */
export interface ReadingsDiagnostic {
  severity: "warning" | "error";
  code: string;
  message: string;
  /** The site or the bundle entry it concerns, when there is one. */
  path?: string;
}

/** A method's default readings. */
export interface MethodReadings {
  /** The main pipe the readings start from, as `domain.code`; `null` when none could be found. */
  mainPipe: string | null;
  /** Each site's readings, by path, in the order the walk meets them. */
  sites: Record<string, SiteReadings>;
  /** Each pipe's readings, by `domain.code`, in the order the walk first meets them. */
  pipes: Record<string, PipeReadings>;
  /** The method's inputs, in the order the main pipe declares them. */
  inputs: InputReadings[];
  /** Each value's readings, by address. */
  values: Record<string, ValueReadings>;
  /** The subject's thread: each value on it, by address, with the rule that puts it there. */
  thread: Reading<string>[];
  /** The standard version whose rules gave these readings. */
  standardVersion: string;
  diagnostics: ReadingsDiagnostic[];
}

/** One `.mthds` text, bare or with the file name it goes by. */
export type MthdsBundleText = string | { name: string; content: string };

/** The method to read, as the standard writes it. */
export interface MethodSource {
  /**
   * The `.mthds` texts of the method's bundles. Order matters: on a duplicate concept or pipe
   * the first bundle wins, except that a pipe's definition wins over its signature. With no
   * manifest, the main pipe is the `main_pipe` of the one bundle declaring one, a pipe of that
   * bundle's domain; several bundles declaring one give no main pipe and an error.
   */
  bundles: readonly MthdsBundleText[];
  /**
   * The pipe to read from, `code` or `domain.code`, in place of the bundles' `main_pipe`.
   * `null` names no main pipe, so there are no sites and every pipe reads as the main pipe of a
   * method of its own. `undefined` reads from the one `manifest` names, or, with no `manifest`,
   * from the one `main_pipe` the bundles declare.
   */
  mainPipe?: string | null;
  /**
   * The text of the method's `METHODS.toml`, when it has one. Unless `mainPipe` is given, the
   * main pipe is the one it names, resolved as a runner resolves it, with no main pipe and a
   * diagnostic where a run would be refused (`resolveManifestMainPipe`).
   */
  manifest?: string;
}

/** How a reading is bounded. */
export interface ReadingsOptions {
  /**
   * The most sites the walks may add, a positive integer, `READINGS_MAX_SITES` by default; past
   * it they stop and a `readings-truncated` diagnostic says so.
   */
  maxSites?: number;
}
