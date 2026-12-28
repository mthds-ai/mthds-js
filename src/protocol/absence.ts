/**
 * The absence document: what stands wherever the content of an absent value would, saying that the
 * value is missing and why.
 *
 * Normative page: "CLI I/O Contract", "The Absence Document" (`mthds/docs/spec/cli-io-contract.md`).
 * A method's output is one when the declared output resolved as absent, but nothing here is specific
 * to a method's main output: any absent value is written this way, a **gap** included, the missing
 * item of a list declared `X?[]`, whose document stands in the item's slot (`ListWithGaps`).
 *
 * A reader calls `isAbsenceDocument` on a decoded JSON value, then `isKnownAbsence` before reading
 * the members one kind alone carries, since a later version of the standard may add a kind. Whatever
 * the kind, `variable_name` and `reason` are there to show. A writer builds a
 * `KnownAbsence & { _absent: true }`, since it never writes a kind the page does not define.
 *
 * A member with no value is left out, never written as `null`.
 */

import { isObject, isProblem } from "../problems/read.js";
import type { Problem } from "../problems/types.js";

/**
 * How a value came to be absent: `declared_absent`, a pipe whose output may be absent gave nothing,
 * or a binding step's path reached nothing; `skipped`, the pipe or the binding step that gives the
 * value was skipped, since a value it needs was absent; `not_provided`, the caller left out an
 * optional input, or an item of a list it sent for an input declared `X?[]`; `failed`, the pipe
 * failed, and an output declared `??` tolerated the failure; `not_attempted`, a batch never started
 * the item, since another one failed with a code that stops the batch (`isBatchStoppingCode`). The
 * list can grow, so a reader types a kind as a string and narrows it with `isKnownAbsence`.
 */
export const ABSENCE_KINDS = [
  "declared_absent",
  "skipped",
  "not_provided",
  "failed",
  "not_attempted",
] as const;
export type AbsenceKind = (typeof ABSENCE_KINDS)[number];

/**
 * The tolerated failure an absence of the kind `failed` carries: the problem the run would have
 * failed with, in the caller's view, without its `status`, which only the response a problem is the
 * body of has.
 */
export type AbsenceProblem = Problem & { status?: never };

/** The members every absence carries whatever its kind. */
interface AbsenceCommon {
  /** The name of the value that is absent. */
  variable_name: string;
  /** Why, in one or two sentences a person can read; for the kind `failed`, the `detail` of `problem`. */
  reason: string;
  /** The code of the pipe whose output is absent, when a pipe left the value absent. */
  producing_pipe?: string;
}

/** The absence of a value that a pipe whose output may be absent, or a binding step, did not give. */
export interface DeclaredAbsence extends AbsenceCommon {
  kind: "declared_absent";
  upstream?: never;
  problem?: never;
}

/** The absence of an optional input the caller left out, or of an item of a list it sent. */
export interface NotProvidedAbsence extends AbsenceCommon {
  kind: "not_provided";
  upstream?: never;
  problem?: never;
}

/** An absence another one caused. */
export interface SkippedAbsence extends AbsenceCommon {
  kind: "skipped";
  /**
   * The absence that caused this one, without `_absent`. Following it from absence to absence ends
   * at one of another kind, whose `reason` is the one to show a person.
   */
  upstream: Absence & { _absent?: never };
  problem?: never;
}

/** An absence that stands for a failure an output declared `??` tolerated. */
export interface FailedAbsence extends AbsenceCommon {
  kind: "failed";
  /**
   * The failure that was tolerated. Its `location.pipe` names the pipe that failed, which may be
   * further down than `producing_pipe`, the pipe whose output tolerated the failure.
   */
  problem: AbsenceProblem;
  upstream?: never;
}

/**
 * The absence of an item a batch never started, which only a gap in a list is. Its `reason` says what
 * ran out, and the problem is that of the item that failed with it, in the same list.
 */
export interface NotAttemptedAbsence extends AbsenceCommon {
  kind: "not_attempted";
  upstream?: never;
  problem?: never;
}

/** An absence of a kind this version of the standard defines, discriminated on `kind`. */
export type KnownAbsence =
  | DeclaredAbsence
  | SkippedAbsence
  | NotProvidedAbsence
  | FailedAbsence
  | NotAttemptedAbsence;

/** The reader's catch-all: an absence of a kind a later version of the standard adds. */
export interface UnknownAbsence extends AbsenceCommon {
  kind: string;
  [member: string]: unknown;
}

/** One absence, as `upstream` holds it. Narrow it with `isKnownAbsence` before reading `problem` or `upstream`. */
export type Absence = KnownAbsence | UnknownAbsence;

/** An absence written where the content of the absent value would stand. */
export type AbsenceDocument = Absence & { _absent: true };

/**
 * The content of a list declared `X?[]`, `Item` being the content of an `X`: one entry per slot, a
 * value or the gap that says why it is missing, so an entry's index is the item's position. Test
 * every entry with `isAbsenceDocument` before reading it as a value.
 */
export type ListWithGaps<Item> = (Item | AbsenceDocument)[];

/**
 * Whether a decoded JSON value is an absence document rather than a value: an object holding
 * `_absent` with the value `true`, and nothing else decides it. No concept can declare a field of
 * that name, so the object alone answers, whatever its kind and whatever its other fields.
 */
export function isAbsenceDocument(value: unknown): value is AbsenceDocument {
  return isObject(value) && value._absent === true;
}

function hasCommonMembers(value: unknown): value is AbsenceCommon {
  return (
    isObject(value) &&
    typeof value.variable_name === "string" &&
    typeof value.kind === "string" &&
    typeof value.reason === "string"
  );
}

/**
 * Whether an absence is of a kind this version of the standard defines and carries the members that
 * kind requires, so its members can be read by kind. An absence that is not is still an absence,
 * whose `reason` is the one thing to show.
 */
export function isKnownAbsence(absence: Absence): absence is KnownAbsence {
  if (!hasCommonMembers(absence)) return false;
  switch (absence.kind) {
    case "declared_absent":
    case "not_provided":
    case "not_attempted":
      return true;
    case "skipped":
      return hasCommonMembers(absence.upstream);
    case "failed":
      return isProblem(absence.problem);
    default:
      return false;
  }
}

/**
 * The first absence of a chain: `absence` itself, or the one that following `upstream` from a
 * `skipped` absence ends at. Its `reason` is the one to show a person, since it says why the value is
 * really missing, and a gap is due to a failure exactly when its `kind` is `failed`. `mthds-python`
 * gives it as the `origin` of its absence model.
 */
export function firstAbsence(absence: Absence): Absence {
  let first = absence;
  while (isKnownAbsence(first) && first.kind === "skipped") first = first.upstream;
  return first;
}
