import { describe, expect, it } from "vitest";

import {
  MTHDS_STANDARD_VERSION,
  isValidSemver,
  satisfiesMthdsStandardVersion,
} from "../../../../src/package/manifest/schema.js";

/**
 * The MTHDS standard version this package claims, pinned. Twin of `mthds-python`'s
 * `tests/unit/test_versions.py`.
 *
 * The constant is a copy of a cut made by the standard
 * (`mthds/docs/spec/versioning.md`), so a value moving here without a cut moving
 * there is exactly what the pin asserts against. Each move is also a claim that this
 * implementation obeys the standard at that version, which is why the table below
 * is rewritten with every cut: it states which manifest constraints the new number
 * satisfies and which ones it stops satisfying. The `mthds_version` tests in
 * `validate.test.ts` are written relative to the constant instead, and follow it.
 */

describe("MTHDS_STANDARD_VERSION", () => {
  it("is the standard's cut this package implements", () => {
    expect(MTHDS_STANDARD_VERSION).toBe("14.0.0");
    expect(isValidSemver(MTHDS_STANDARD_VERSION)).toBe(true);
  });

  const CONSTRAINTS: [topic: string, constraint: string, satisfied: boolean][] = [
    ["the constraint every manifest written before the 2.0.0 cut carries", ">=1.0.0", true],
    ["an exact pin on the current standard", "14.0.0", true],
    ["the same exact pin with its operator", "==14.0.0", true],
    ["the constraint the standard's own manifest example carries", ">=14.0.0", true],
    ["a package needing the crate-key wire form", ">=2.1.0", true],
    ["a package needing the verdict natives", ">=3.0.0", true],
    ["a package needing the binding step", ">=4.0.0", true],
    ["a package needing the evidence-prompt PipeJudge", ">=5.0.0", true],
    ["a package needing plain stored names", ">=6.0.0", true],
    ["a package needing method trees", ">=7.0.0", true],
    ["a package needing problem documents coded from the core error registry", ">=8.0.0", true],
    ["a package needing problem titles written for a run's reader", ">=8.0.1", true],
    ["a package needing the categories key", ">=8.1.0", true],
    ["a package needing the spreadsheet-reading PipeStructure", ">=8.2.0", true],
    ["a package needing stored Text, Html and JSON values", ">=9.0.0", true],
    ["a package needing a sheet range", ">=9.1.0", true],
    ["a package needing contract facts and choice options", ">=9.2.0", true],
    ["a package needing the audio natives", ">=10.0.0", true],
    ["a package needing bounded contract-fact patterns", ">=11.0.0", true],
    ["a package needing the webpage intent", ">=11.1.0", true],
    ["a package needing the pipe hints and file formats", ">=11.2.0", true],
    ["a package needing optional inputs in a construct", ">=12.0.0", true],
    ["a package needing the tolerant output marker", ">=13.0.0", true],
    ["a caret range over the current major", "^14.0.0", true],
    ["a tilde range over the current minor", "~14.0.0", true],
    ["a wildcard over the current minor", "14.0.*", true],
    ["a wildcard over the current major", "14.*", true],
    ["any standard version at all", "*", true],
    ["a compound range, as the manifest format documents it", ">=14.0.0, <15.0.0", true],
    ["the same compound range spelled without a space", ">=14.0.0,<15.0.0", true],
    ["a compound range spanning the superseded major and this one", ">=13.0.0, <15.0.0", true],
    ["an exact pin on the only cut of the superseded major", "13.0.0", false],
    ["the same exact pin with its operator", "==13.0.0", false],
    ["a tilde range over the superseded major's only minor", "~13.0.0", false],
    ["a wildcard over the superseded major's only minor", "13.0.*", false],
    ["a caret range over the superseded major", "^13.0.0", false],
    ["a wildcard over the superseded major", "13.*", false],
    ["a package capped at the last cut of the superseded major", "<=13.0.0", false],
    ["a compound range closing below the current major", ">=13.0.0, <14.0.0", false],
    ["an exact pin on an earlier major", "11.2.0", false],
    ["a caret range over an older major this package implemented", "^12.0.0", false],
    ["a tilde range over an older major's minor", "~7.0.0", false],
    ["a package that predates the cut and says so", "<14.0.0", false],
    ["a package needing a standard that does not exist yet", ">=14.1.0", false],
  ];

  for (const [topic, constraint, satisfied] of CONSTRAINTS) {
    it(`${satisfied ? "satisfies" : "does not satisfy"} ${topic}: ${constraint}`, () => {
      expect(satisfiesMthdsStandardVersion(constraint).kind).toBe(
        satisfied ? "satisfied" : "unsatisfied",
      );
    });
  }
});
