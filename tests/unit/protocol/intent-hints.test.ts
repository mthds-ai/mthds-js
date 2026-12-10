import { describe, expect, it } from "vitest";
import type { IntentHints } from "../../../src/protocol/input_form.js";
import {
  FOCUS_WORDS,
  HINT_KEYS,
  INTENT_SITE_CLASSES,
  INTENT_WORDS,
  INTENT_WORD_SITES,
  PART_WORDS,
  PIPE_HINT_KEYS,
  ROLE_WORDS,
  STAGE_WORDS,
  STAKES_WORDS,
  TASK_WORDS,
  VALUE_HINT_KEYS,
  intentWordAppliesTo,
  isFocusWord,
  isHintKey,
  isIntentWord,
  isPartWord,
  isPipeHintKey,
  isRoleWord,
  isStageWord,
  isStakesWord,
  isTaskWord,
  isValueHintKey,
} from "../../../src/protocol/intent_hints.js";
import { CORE_REGISTRY } from "../../../src/problems/registry.generated.js";

/** The vocabularies `mthds/docs/spec/intent-hints.md` pins at MTHDS `11.2.0`, in the page's order. */
describe("intent-hint vocabularies", () => {
  it("names the seven keys, the value keys and then the pipe keys of 11.2.0", () => {
    expect(HINT_KEYS).toEqual(["intent", "role", "part", "stage", "task", "focus", "stakes"]);
    expect(VALUE_HINT_KEYS).toEqual(["intent", "role", "part"]);
    expect(PIPE_HINT_KEYS).toEqual(["stage", "task", "focus", "stakes"]);
    expect([...VALUE_HINT_KEYS, ...PIPE_HINT_KEYS]).toEqual([...HINT_KEYS]);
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

/** The pipe vocabularies, "The Pipe Vocabularies" in `mthds/docs/spec/intent-hints.md`, pinned at `11.2.0`. */
describe("pipe-hint vocabularies", () => {
  it("names the stage words in the page's order", () => {
    expect(STAGE_WORDS).toEqual([
      "intake",
      "research",
      "analysis",
      "judgment",
      "drafting",
      "delivery",
      "review",
      "support",
    ]);
  });

  it("names the task words in the page's order", () => {
    expect(TASK_WORDS).toEqual([
      "extraction",
      "classification",
      "scoring",
      "comparison",
      "decision",
      "summarization",
      "writing",
      "translation",
      "transformation",
      "consolidation",
      "planning",
      "verification",
      "ranking",
      "calculation",
      "inspection",
    ]);
  });

  it("names the focus words and the one stakes word", () => {
    expect(FOCUS_WORDS).toEqual(["key", "standard", "minor"]);
    expect(STAKES_WORDS).toEqual(["high"]);
  });

  it("reads the page's decision pipe by name", () => {
    // `[pipe.decide_on_nda]`: hints = { task = "decision", focus = "key", stakes = "high" }
    const hints: IntentHints = { task: "decision", focus: "key", stakes: "high" };
    for (const key of Object.keys(hints)) {
      expect(isPipeHintKey(key)).toBe(true);
      expect(isValueHintKey(key)).toBe(false);
      expect(isHintKey(key)).toBe(true);
    }
    expect(isTaskWord(hints["task"]!)).toBe(true);
    expect(isFocusWord(hints["focus"]!)).toBe(true);
    expect(isStakesWord(hints["stakes"]!)).toBe(true);
    expect(isStageWord("intake")).toBe(true);
  });

  it("accepts consolidation as a task word, and as nothing else", () => {
    expect(isTaskWord("consolidation")).toBe(true);
    expect(isStageWord("consolidation")).toBe(false);
    expect(isFocusWord("consolidation")).toBe(false);
    expect(isStakesWord("consolidation")).toBe(false);
  });

  it("keeps each key's words to its own key, and leaves an unknown word to the consumer", () => {
    expect(isStageWord("decision")).toBe(false);
    expect(isTaskWord("intake")).toBe(false);
    expect(isFocusWord("high")).toBe(false);
    expect(isStakesWord("low")).toBe(false);
    expect(isStakesWord("key")).toBe(false);
    for (const key of VALUE_HINT_KEYS) expect(isPipeHintKey(key)).toBe(false);
    expect(isPipeHintKey("future_key")).toBe(false);
    expect(isValueHintKey("future_key")).toBe(false);
  });

  it("is warned about with the registry's reasons, one unknown and one inapplicable per pipe key", () => {
    // The advisory finding a validating implementation reports for a pipe key or word: the
    // vendored 11.2.0 registry carries both reasons of every pipe key.
    const reasons = CORE_REGISTRY["method.hint_invalid"].params["reason"]?.values;
    for (const key of PIPE_HINT_KEYS) {
      expect(reasons).toContain(`unknown_${key}`);
      expect(reasons).toContain(`inapplicable_${key}`);
    }
  });
});
