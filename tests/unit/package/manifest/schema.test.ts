import { describe, expect, it } from "vitest";

import {
  isValidAddress,
  isValidVersionConstraint,
} from "../../../../src/package/manifest/schema.js";

describe("isValidVersionConstraint", () => {
  it.each([
    ["1", true],
    ["1.0", true],
    ["1.0.0", true],
    ["1.*", true],
    ["1.0.*", true],
    ["1.*.3", true],
    ["*", true],
    [">=1.0-beta", true],
    [">=1.0, <2", true],
    ["1.", false],
    ["1..0", false],
    ["1.0.0.0", false],
    ["01.0", false],
    ["*.1", false],
    [">=1.0,", false],
  ])("reads %s as a major, an optional minor, an optional patch: %s", (constraint, isValid) => {
    expect(isValidVersionConstraint(constraint)).toBe(isValid);
  });
});

describe("isValidAddress", () => {
  it.each([
    ["github.com/org/repo", true],
    ["a.b/c", true],
    ["a.b.c/d", true],
    ["..a/b", true],
    ["nodot/repo", false],
    [".com/a", false],
    ["a./b", false],
    ["github.com", false],
    ["github.com/", false],
  ])("reads %s as a dotted host then a path: %s", (address, isValid) => {
    expect(isValidAddress(address)).toBe(isValid);
  });
});
