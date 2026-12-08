import { describe, expect, it } from "vitest";
import type { IntentHints } from "../../../src/protocol/input_form.js";
import {
  HINT_KEYS,
  INTENT_SITE_CLASSES,
  INTENT_WORDS,
  INTENT_WORD_SITES,
  PART_WORDS,
  ROLE_WORDS,
  intentWordAppliesTo,
  isHintKey,
  isIntentWord,
  isPartWord,
  isRoleWord,
} from "../../../src/protocol/intent_hints.js";

/** The vocabularies `mthds/docs/spec/intent-hints.md` pins at MTHDS `11.1.0`, in the page's order. */
describe("intent-hint vocabularies", () => {
  it("names the three keys", () => {
    expect(HINT_KEYS).toEqual(["intent", "role", "part"]);
  });

  it("names every intent word, the six of 9.2.0 and the webpage of 11.1.0 included", () => {
    expect(INTENT_WORDS).toEqual([
      "prose",
      "label",
      "rating",
      "quantity",
      "code",
      "identifier",
      "question",
      "photo",
      "screenshot",
      "scan",
      "webpage",
    ]);
  });

  it("names the role and part words", () => {
    expect(ROLE_WORDS).toEqual(["subject", "context", "guidance", "reference", "setting"]);
    expect(PART_WORDS).toEqual([
      "title",
      "summary",
      "verdict",
      "metric",
      "body",
      "evidence",
      "detail",
    ]);
  });

  it("states the value classes every intent word applies to, as the page's table does", () => {
    expect(INTENT_SITE_CLASSES).toEqual(["text", "number", "image", "document"]);
    expect(Object.keys(INTENT_WORD_SITES)).toEqual([...INTENT_WORDS]);
    expect(INTENT_WORD_SITES).toEqual({
      prose: ["text"],
      label: ["text"],
      rating: ["number"],
      quantity: ["number"],
      code: ["text"],
      identifier: ["text"],
      question: ["text"],
      photo: ["image"],
      screenshot: ["image"],
      scan: ["image", "document"],
      webpage: ["document"],
    });
  });

  it("applies webpage to a document-valued site only", () => {
    const hints: IntentHints = { intent: "webpage" };
    expect(isIntentWord(hints["intent"]!)).toBe(true);
    expect(intentWordAppliesTo("webpage", "document")).toBe(true);
    // On an image-valued or text-valued site the word is inapplicable: a consumer ignores it,
    // and a validating implementation warns about it rather than refusing it.
    expect(intentWordAppliesTo("webpage", "image")).toBe(false);
    expect(intentWordAppliesTo("webpage", "text")).toBe(false);
    expect(intentWordAppliesTo("webpage", "number")).toBe(false);
  });

  it("applies scan to an image-valued and a document-valued site", () => {
    expect(intentWordAppliesTo("scan", "image")).toBe(true);
    expect(intentWordAppliesTo("scan", "document")).toBe(true);
    expect(intentWordAppliesTo("scan", "text")).toBe(false);
  });

  it("applies a word it does not define to no site", () => {
    for (const site of INTENT_SITE_CLASSES) {
      expect(intentWordAppliesTo("hologram", site)).toBe(false);
    }
  });

  it("reads a word by name and leaves a word it does not know to the consumer", () => {
    const hints: IntentHints = { role: "subject", part: "summary", future_key: "kept" };
    expect(isHintKey("role")).toBe(true);
    expect(isHintKey("future_key")).toBe(false);
    expect(isRoleWord(hints["role"]!)).toBe(true);
    expect(isPartWord(hints["part"]!)).toBe(true);
    expect(isIntentWord("scan")).toBe(true);
    expect(isIntentWord("hologram")).toBe(false);
    expect(isRoleWord("verdict")).toBe(false);
    expect(isPartWord("subject")).toBe(false);
  });
});
