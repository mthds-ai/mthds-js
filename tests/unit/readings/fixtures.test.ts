/**
 * The default readings of the example methods in tests/fixtures/readings/, each a whole method
 * with stated hints and derived readings side by side.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultReadings } from "../../../src/readings/index.js";
import type { MethodReadings, SiteReadings } from "../../../src/readings/index.js";

const FIXTURES = join(import.meta.dirname, "..", "..", "fixtures", "readings");

const readingsOf = (name: string): MethodReadings =>
  defaultReadings({ bundles: [readFileSync(join(FIXTURES, `${name}.mthds`), "utf-8")] });

function site(readings: MethodReadings, code: string): SiteReadings {
  const found = Object.values(readings.sites).find((candidate) =>
    candidate.pipe?.endsWith(`.${code}`),
  );
  if (!found) throw new Error(`no site runs ${code}`);
  return found;
}

describe("the example methods", () => {
  it("read without a diagnostic", () => {
    for (const name of [
      "claim_triage",
      "nda_redline",
      "bug_report_triage",
      "quarterly_review_deck",
      "candidate_shortlist",
    ]) {
      const readings = readingsOf(name);
      expect(readings.diagnostics, name).toEqual([]);
      expect(readings.mainPipe, name).not.toBeNull();
    }
  });

  it("claim_triage: one verdict, a condition routing on it, the policy read as support", () => {
    const readings = readingsOf("claim_triage");
    const verdicts = Object.values(readings.sites).filter(
      (candidate) =>
        candidate.stage.source.from === "derived" &&
        candidate.stage.source.rule === "stage.verdict-output",
    );
    expect(verdicts.map((candidate) => candidate.pipe)).toEqual(["claim_triage.assess_coverage"]);
    expect(site(readings, "answer_claim").stage.source).toEqual({
      from: "derived",
      rule: "stage.condition-on-verdict",
    });
    expect(site(readings, "read_policy").stage.source).toEqual({
      from: "derived",
      rule: "stage.reads-reference",
    });
    // Two subjects, both on the thread.
    const subjects = readings.inputs.filter((input) => input.role.value === "subject");
    expect(subjects.map((input) => input.name)).toEqual(["claim_form", "photos"]);
    for (const subject of subjects) expect(readings.values[subject.value].onThread).toBe(true);
  });

  it("nda_redline: the composes, the binding steps and the playbook's extract are support", () => {
    const readings = readingsOf("nda_redline");
    const support = Object.values(readings.sites).filter(
      (candidate) => candidate.stage.value === "support",
    );
    expect(support.map((candidate) => candidate.pipeType).sort()).toEqual([
      "BindingStep",
      "BindingStep",
      "PipeCompose",
      "PipeCompose",
      "PipeExtract",
    ]);
    expect(site(readings, "decide_on_nda").focus.value).toBe("key");
  });

  it("bug_report_triage: the screenshot is inspected, the crash's outcome group named by its key", () => {
    const readings = readingsOf("bug_report_triage");
    expect(site(readings, "read_screenshot").task).toEqual({
      value: "inspection",
      source: { from: "derived", rule: "task.reads-image" },
    });
    expect(site(readings, "investigate_crash").path).toMatch(/\/outcome_crash$/);
  });

  it("candidate_shortlist: with no pipe hint, every step reading is derived, and the batch reads as its sequence", () => {
    const readings = readingsOf("candidate_shortlist");
    expect(
      Object.values(readings.sites).every((candidate) => candidate.stage.source.from === "derived"),
    ).toBe(true);
    const batch = Object.values(readings.sites).find(
      (candidate) => candidate.pipeType === "PipeBatch",
    );
    expect(batch?.asOneStep?.stage.source).toEqual({ from: "derived", rule: "stage.group" });
  });

  it("quarterly_review_deck: two files out, and the analyses key because the method says so", () => {
    const readings = readingsOf("quarterly_review_deck");
    const deliverables = Object.values(readings.values).filter(
      (value) => value.standing.value === "deliverable",
    );
    expect(deliverables.map((value) => [value.name, value.standing.source])).toEqual([
      ["appendix", { from: "derived", rule: "standing.file" }],
      ["deck", { from: "derived", rule: "standing.main-output" }],
    ]);
    expect(site(readings, "analyse_quarter").focus).toEqual({
      value: "key",
      source: { from: "stated", pipe: "quarterly_review_deck.analyse_quarter" },
    });
  });
});
