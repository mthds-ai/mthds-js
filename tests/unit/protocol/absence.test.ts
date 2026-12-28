import { describe, expect, it } from "vitest";
import {
  ABSENCE_KINDS,
  firstAbsence,
  isAbsenceDocument,
  isKnownAbsence,
} from "../../../src/protocol/absence.js";
import type {
  Absence,
  AbsenceDocument,
  AbsenceKind,
  AbsenceProblem,
  KnownAbsence,
  ListWithGaps,
} from "../../../src/protocol/absence.js";

/**
 * The absence document of the standard's CLI I/O contract: how a reader tells it from a value, and
 * the members each kind carries. The `@ts-expect-error` literals are checked by
 * `npm run typecheck:test`.
 */

const problem: AbsenceProblem = {
  type: "https://mthds.ai/errors/model.content_refused",
  title: "The provider refused the content",
  detail: "The model 'some-model' or its provider refused the request's content on policy grounds.",
  code: "model.content_refused",
  domain: "input",
  retry: "no",
  next_step: { kind: "change_input", detail: "Change the inputs, then send the request again." },
  params: { model: "some-model" },
  location: { pipe: "read_group", path: ["read_group"] },
};

const failed: KnownAbsence = {
  variable_name: "reading",
  kind: "failed",
  reason: problem.detail,
  producing_pipe: "read_group",
  problem,
};

const documents: Record<AbsenceKind, KnownAbsence & { _absent: true }> = {
  declared_absent: {
    _absent: true,
    variable_name: "note",
    kind: "declared_absent",
    reason: "The condition continued.",
    producing_pipe: "route",
  },
  skipped: {
    _absent: true,
    variable_name: "summary",
    kind: "skipped",
    reason: "The input 'reading' is absent.",
    producing_pipe: "summarize",
    upstream: failed,
  },
  not_provided: {
    _absent: true,
    variable_name: "guidance",
    kind: "not_provided",
    reason: "The caller left out the optional input 'guidance'.",
  },
  failed: { _absent: true, ...failed },
  not_attempted: {
    _absent: true,
    variable_name: "readings",
    kind: "not_attempted",
    reason: "This item was not started, because the provider's quota ran out on an earlier item.",
    producing_pipe: "read_group",
  },
};

// @ts-expect-error a failed absence carries its problem
const failedWithoutProblem: KnownAbsence = { variable_name: "a", kind: "failed", reason: "b" };
// @ts-expect-error a skipped absence carries the one that caused it
const skippedWithoutUpstream: KnownAbsence = { variable_name: "a", kind: "skipped", reason: "b" };
// @ts-expect-error only a failed absence carries a problem
const notProvidedWithProblem: KnownAbsence = {
  variable_name: "a",
  kind: "not_provided",
  reason: "b",
  problem,
};
// @ts-expect-error an item never started carries no problem: the item that failed does
const notAttemptedWithProblem: KnownAbsence = {
  variable_name: "a",
  kind: "not_attempted",
  reason: "b",
  problem,
};
// @ts-expect-error an item never started has no absence that caused it
const notAttemptedWithUpstream: KnownAbsence = {
  variable_name: "a",
  kind: "not_attempted",
  reason: "b",
  upstream: failed,
};
const producedByNull: KnownAbsence = {
  variable_name: "a",
  kind: "declared_absent",
  reason: "b",
  // @ts-expect-error a member with no value is left out, never null
  producing_pipe: null,
};
const failedWithStatus: KnownAbsence = {
  variable_name: "a",
  kind: "failed",
  reason: "b",
  // @ts-expect-error a tolerated problem carries no `status`
  problem: { ...problem, status: 502 },
};
const skippedByADocument: KnownAbsence = {
  variable_name: "a",
  kind: "skipped",
  reason: "b",
  // @ts-expect-error an upstream absence carries no `_absent`
  upstream: documents.failed,
};

describe("isAbsenceDocument", () => {
  it.each(ABSENCE_KINDS)("recognizes an absence of the kind %s", (kind) => {
    const decoded: unknown = JSON.parse(JSON.stringify(documents[kind]));
    expect(isAbsenceDocument(decoded)).toBe(true);
  });

  it("recognizes an absence of a kind it does not know", () => {
    expect(
      isAbsenceDocument({ _absent: true, variable_name: "a", kind: "kind_of_later", reason: "b" }),
    ).toBe(true);
  });

  it.each([
    ["a value whose concept declares the document's other names", { absent: true, kind: "failed" }],
    ["the key with another value", { _absent: "true" }],
    ["the key set to false", { _absent: false }],
    ["a list holding a document", [documents.failed]],
    ["a value holding a document", { reading: documents.failed }],
    ["null", null],
    ["a string", "_absent"],
  ])("does not take %s for one", (_topic, value) => {
    expect(isAbsenceDocument(value)).toBe(false);
  });
});

describe("isKnownAbsence", () => {
  it.each(ABSENCE_KINDS)("knows the kind %s", (kind) => {
    expect(isKnownAbsence(documents[kind])).toBe(true);
  });

  it("narrows a document so that each kind's own member can be read", () => {
    const document = documents.skipped as AbsenceDocument;
    let code: string | undefined;
    if (isKnownAbsence(document) && document.kind === "skipped") {
      const upstream: Absence = document.upstream;
      if (isKnownAbsence(upstream) && upstream.kind === "failed") code = upstream.problem.code;
    }
    expect(code).toBe("model.content_refused");
  });

  it.each([
    ["a kind a later standard adds", { kind: "kind_of_later" }],
    ["a failed absence with no problem", { kind: "failed" }],
    ["a skipped absence with no upstream", { kind: "skipped" }],
    ["a skipped absence whose upstream says nothing", { kind: "skipped", upstream: {} }],
  ])("does not vouch for %s, whose reason stays readable", (_topic, members) => {
    const absence: Absence = { variable_name: "a", reason: "Why it is missing.", ...members };
    expect(isKnownAbsence(absence)).toBe(false);
    expect(absence.reason).toBe("Why it is missing.");
  });

  it("the compile-time cases above are real values", () => {
    const cases = [
      failedWithoutProblem,
      skippedWithoutUpstream,
      notProvidedWithProblem,
      notAttemptedWithProblem,
      notAttemptedWithUpstream,
      producedByNull,
      failedWithStatus,
      skippedByADocument,
    ];
    expect(cases.map((absence) => absence.reason)).toEqual(cases.map(() => "b"));
  });
});

describe("a list with gaps", () => {
  interface Reading {
    readings: string[];
  }

  const list: ListWithGaps<Reading> = [
    { readings: ["The meter reads 1204."] },
    documents.failed,
    { readings: [] },
    documents.not_attempted,
  ];

  it("is walked by position, each entry narrowed to a value or a gap", () => {
    const decoded = JSON.parse(JSON.stringify(list)) as ListWithGaps<Reading>;
    const lines = decoded.map((entry, index) => {
      if (isAbsenceDocument(entry)) return `${index}: missing, ${entry.reason}`;
      const reading: Reading = entry;
      return `${index}: ${reading.readings.length}`;
    });
    expect(lines).toEqual([
      "0: 1",
      `1: missing, ${problem.detail}`,
      "2: 0",
      "3: missing, This item was not started, because the provider's quota ran out on an earlier item.",
    ]);
  });

  it("keeps a value whose concept declares the document's other names", () => {
    const loose: ListWithGaps<Record<string, unknown>> = [{ kind: "failed" }, documents.failed];
    expect(loose.filter((entry) => !isAbsenceDocument(entry))).toEqual([{ kind: "failed" }]);
  });
});

describe("firstAbsence", () => {
  it.each(ABSENCE_KINDS.filter((kind) => kind !== "skipped"))(
    "is the absence itself for the kind %s",
    (kind) => {
      expect(firstAbsence(documents[kind])).toBe(documents[kind]);
    },
  );

  it("follows a chain of skipped absences to the one that says why", () => {
    const twice: Absence = {
      variable_name: "letter",
      kind: "skipped",
      reason: "The input 'summary' is absent.",
      upstream: {
        variable_name: "summary",
        kind: "skipped",
        reason: "The input 'reading' is absent.",
        upstream: failed,
      },
    };
    expect(firstAbsence(twice)).toBe(failed);
  });

  it("follows `upstream` from a skipped absence only", () => {
    const later: Absence = {
      variable_name: "a",
      kind: "kind_of_later",
      reason: "b",
      upstream: failed,
    };
    expect(firstAbsence(later)).toBe(later);
  });

  it("stops at a skipped absence whose upstream says nothing, whose reason is all there is", () => {
    const broken: Absence = { variable_name: "a", kind: "skipped", reason: "b", upstream: {} };
    expect(firstAbsence(broken)).toBe(broken);
  });
});
