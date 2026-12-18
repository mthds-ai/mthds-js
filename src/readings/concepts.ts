/**
 * What the readings know of a concept: its refinement chain, its effective fields and their
 * effective hints, whether its values are files, and the concept a binding step's path derives.
 */

import { intentWordAppliesTo, type IntentSiteClass } from "../protocol/intent_hints.js";
import { NATIVE_DOMAIN, type ConceptDecl, type FieldDecl, type MethodDecls } from "./bundles.js";

const native = (code: string) => `${NATIVE_DOMAIN}.${code}`;

const field = (name: string, type = "text"): FieldDecl => ({
  name,
  type,
  conceptRef: null,
  itemType: null,
  hasChoices: false,
  hints: {},
});
const conceptField = (name: string, ref: string): FieldDecl => ({
  ...field(name, "concept"),
  conceptRef: native(ref),
});
const listField = (name: string, ref: string): FieldDecl => ({
  ...field(name, "list"),
  conceptRef: native(ref),
  itemType: "concept",
});

/** The pinned definitions of the natives a binding walk can enter (`docs/spec/native-concepts.md`). */
const NATIVE_FIELDS: ReadonlyMap<string, readonly FieldDecl[]> = new Map([
  [
    "Text",
    [field("text"), field("url"), field("size", "integer"), field("mime_type"), field("preview")],
  ],
  [
    "Image",
    [
      ...[
        "url",
        "public_url",
        "source_prompt",
        "source_negative_prompt",
        "caption",
        "mime_type",
      ].map((n) => field(n)),
      field("width", "integer"),
      field("height", "integer"),
      field("filename"),
    ],
  ],
  [
    "Document",
    ["url", "public_url", "mime_type", "filename", "title", "snippet"].map((n) => field(n)),
  ],
  [
    "Audio",
    [
      ...["url", "public_url", "mime_type", "filename", "title"].map((n) => field(n)),
      field("duration_seconds", "number"),
      field("source_text"),
    ],
  ],
  [
    "Transcript",
    [
      field("text"),
      listField("segments", "TranscriptSegment"),
      field("language"),
      field("duration_seconds", "number"),
    ],
  ],
  [
    "TranscriptSegment",
    [
      field("text"),
      field("speaker"),
      field("start_seconds", "number"),
      field("end_seconds", "number"),
    ],
  ],
  [
    "Html",
    [
      field("inner_html"),
      field("css_class"),
      field("url"),
      field("size", "integer"),
      field("mime_type"),
      field("preview"),
    ],
  ],
  [
    "TextAndImages",
    [conceptField("text", "Text"), listField("images", "Image"), field("raw_html")],
  ],
  ["Number", [field("number", "number")]],
  ["YesNo", [field("yes_no", "boolean"), field("probability", "number")]],
  ["Choice", [field("choice"), field("confidence", "number"), field("probabilities", "dict")]],
  [
    "Rating",
    [
      field("level", "integer"),
      field("label"),
      field("confidence", "number"),
      field("probabilities", "dict"),
      field("position", "number"),
    ],
  ],
  ["Date", [field("date", "date"), field("time", "time")]],
  ["Time", [field("time", "time")]],
  ["Page", [conceptField("text_and_images", "TextAndImages"), conceptField("page_view", "Image")]],
  [
    "JSON",
    [
      field("json_obj", "dict"),
      field("url"),
      field("size", "integer"),
      field("mime_type"),
      field("preview"),
    ],
  ],
  ["SearchResult", [field("answer"), listField("sources", "Document")]],
]);

/** The natives whose pinned definition holds a single value: a binding walk never enters one. */
const SINGLE_VALUE_NATIVES = ["Text", "Number", "Time", "JSON"];

/** The natives whose values are files (MTHDS, "Naming Produced Files"). */
const FILE_NATIVES = ["Image", "Document", "Audio"];

/** The native concept a plain field of each type holds. */
const LEAF_OF_TYPE: ReadonlyMap<string, string> = new Map([
  ["text", "Text"],
  ["number", "Number"],
  ["integer", "Number"],
  ["boolean", "YesNo"],
  ["date", "Date"],
  ["datetime", "Date"],
  ["time", "Time"],
  ["dict", "JSON"],
]);

export class ConceptKnowledge {
  constructor(private readonly decls: MethodDecls) {}

  private declared(ref: string): ConceptDecl | undefined {
    const dot = ref.lastIndexOf(".");
    return this.decls.domains.get(ref.slice(0, dot))?.concepts.get(ref.slice(dot + 1));
  }

  /** The concept and the concepts it refines, nearest first, as far as the method declares them. */
  chain(ref: string | null): string[] {
    const chain: string[] = [];
    let current: string | null | undefined = ref;
    while (current && !chain.includes(current)) {
      chain.push(current);
      current = this.declared(current)?.refines;
    }
    return chain;
  }

  /** Whether a concept is one of the natives named, itself. */
  static is(ref: string | null, ...codes: string[]): boolean {
    return ref !== null && codes.some((code) => ref === native(code));
  }

  /** Whether a concept is one of the natives named, or its refinement chain reaches one. */
  reaches(ref: string | null, ...codes: string[]): boolean {
    return this.chain(ref).some((link) => ConceptKnowledge.is(link, ...codes));
  }

  /** Whether a concept is a native or its refinement chain reaches one. */
  private reachesAnyNative(ref: string): boolean {
    return this.chain(ref).some((link) => link.startsWith(`${NATIVE_DOMAIN}.`));
  }

  /** A concept's hints, a nearer declaration along its refinement chain winning key by key. */
  hints(ref: string | null): Record<string, string> {
    const hints: Record<string, string> = {};
    for (const link of this.chain(ref).reverse()) Object.assign(hints, this.declared(link)?.hints);
    return hints;
  }

  /** The concept along a chain that states `key` nearest, for naming the source of a hint. */
  hintSource(ref: string | null, key: string): string | null {
    return this.chain(ref).find((link) => this.declared(link)?.hints[key] !== undefined) ?? null;
  }

  /**
   * A concept's effective fields: those of the structure it declares, else of the one its
   * nearest structured base declares; for a native, and a concept refining one, its pinned
   * definition's, which carry no hints.
   */
  fields(ref: string | null): readonly FieldDecl[] {
    for (const link of this.chain(ref)) {
      if (link.startsWith(`${NATIVE_DOMAIN}.`))
        return NATIVE_FIELDS.get(link.slice(NATIVE_DOMAIN.length + 1)) ?? [];
      const structure = this.declared(link)?.structure;
      if (structure) return structure;
    }
    return [];
  }

  /**
   * A field's effective `part` and `intent`: its own hints over those of the concept its
   * `concept_ref` or `item_concept_ref` names, keeping only a word that applies to the field.
   */
  fieldHints(fieldDecl: FieldDecl): { part?: string; intent?: string } {
    const merged = { ...this.hints(fieldDecl.conceptRef), ...fieldDecl.hints };
    const effective: { part?: string; intent?: string } = {};
    if (merged.part !== undefined && this.partApplies(merged.part, fieldDecl))
      effective.part = merged.part;
    if (
      merged.intent !== undefined &&
      this.intentApplies(merged.intent, this.fieldClasses(fieldDecl, true))
    ) {
      effective.intent = merged.intent;
    }
    return effective;
  }

  /** The fields of a concept whose effective `part` or `intent` is one of `words`, in declaration order. */
  fieldsWithHint(ref: string | null, key: "part" | "intent", ...words: string[]): string[] {
    // A native's pinned fields, and those a refinement of one inherits, carry no hints.
    if (ref === null || this.reachesAnyNative(ref)) return [];
    return this.fields(ref)
      .filter((fieldDecl) => {
        const word = this.fieldHints(fieldDecl)[key];
        return word !== undefined && words.includes(word);
      })
      .map((fieldDecl) => fieldDecl.name);
  }

  /** Whether a concept holds a `part`: one of its fields has it, effective. */
  holdsPart(ref: string | null, ...words: string[]): boolean {
    return this.fieldsWithHint(ref, "part", ...words).length > 0;
  }

  /**
   * Whether a concept holds an `intent`: one of its fields has it, effective, or the concept
   * declares it, directly or along its refinement chain, and the word applies to the concept.
   */
  holdsIntent(ref: string | null, word: string): boolean {
    if (this.fieldsWithHint(ref, "intent", word).length > 0) return true;
    return this.hints(ref).intent === word && this.intentApplies(word, this.conceptClasses(ref));
  }

  /** A structure of the method's own: a concept outside the native domain that reaches no native concept and has at least one field. */
  isStructure(ref: string | null): boolean {
    if (ref === null || this.reachesAnyNative(ref)) return false;
    return this.fields(ref).length > 0;
  }

  // ─── Applicability (intent-hints.md, "The Intent Vocabulary" and "The Part Vocabulary") ───

  /** Whether a concept declares neither a structure nor a refinement: a description-only concept, text-valued. */
  private descriptionOnly(ref: string): boolean {
    const declared = this.declared(ref);
    return declared !== undefined && !declared.declaresStructure && declared.refines === null;
  }

  /** The classes of site a concept is: text-, number-, image- or document-valued. */
  conceptClasses(ref: string | null): Set<IntentSiteClass> {
    const classes = new Set<IntentSiteClass>();
    if (ref === null) return classes;
    const chain = this.chain(ref);
    if (chain.some((link) => link === native("Text") || this.descriptionOnly(link)))
      classes.add("text");
    if (this.reaches(ref, "Number")) classes.add("number");
    if (this.reaches(ref, "Image")) classes.add("image");
    if (this.reaches(ref, "Document")) classes.add("document");
    return classes;
  }

  /** The classes of a field; for a list field, with `asItem`, those of its item as if it stood alone. */
  private fieldClasses(fieldDecl: FieldDecl, asItem: boolean): Set<IntentSiteClass> {
    const type =
      fieldDecl.type === "list" && asItem ? (fieldDecl.itemType ?? "text") : fieldDecl.type;
    if (type === "text") return new Set(["text"]);
    if (type === "integer" || type === "number") return new Set(["number"]);
    if (type === "concept") return this.conceptClasses(fieldDecl.conceptRef);
    return new Set();
  }

  private intentApplies(word: string, classes: Set<IntentSiteClass>): boolean {
    return [...classes].some((siteClass) => intentWordAppliesTo(word, siteClass));
  }

  /** Whether a `part` applies to a field, judged against the field itself, never a list field's item. */
  private partApplies(word: string, fieldDecl: FieldDecl): boolean {
    const classes = this.fieldClasses(fieldDecl, false);
    switch (word) {
      case "title":
      case "summary":
        return classes.has("text");
      case "metric":
        return classes.has("number");
      case "verdict":
        return (
          fieldDecl.hasChoices ||
          fieldDecl.type === "boolean" ||
          classes.has("number") ||
          (fieldDecl.type === "concept" &&
            this.reaches(fieldDecl.conceptRef, "YesNo", "Choice", "Rating"))
        );
      default:
        // `body`, `evidence` and `detail` apply to any field; a word outside the vocabulary no rule reads.
        return true;
    }
  }

  /** Whether a concept's values are files: it reaches native.Image, native.Document or native.Audio. */
  isFileValued(ref: string | null): boolean {
    return this.reaches(ref, ...FILE_NATIVES);
  }

  /**
   * The concept a binding step's `from` path derives, walked from the root's concept through
   * the declared structures (MTHDS, "The Concept of the Result"); `null` when the walk cannot
   * follow the path.
   */
  walkPath(rootConcept: string | null, path: string): string | null {
    let current = rootConcept;
    let leaf = false;
    for (const segment of path.split(".").slice(1)) {
      if (current === null || leaf || this.reaches(current, ...SINGLE_VALUE_NATIVES)) return null;
      const found = this.fields(current).find((candidate) => candidate.name === segment);
      if (found === undefined) return null;
      if (
        (found.type === "concept" || (found.type === "list" && found.itemType === "concept")) &&
        found.conceptRef
      ) {
        current = found.conceptRef;
        continue;
      }
      // A list field that states no `item_type` holds nothing the walk can name.
      if (found.type === "list" && found.itemType === null) return null;
      const type =
        found.type === "list"
          ? (found.itemType as string)
          : found.hasChoices
            ? "text"
            : (found.type ?? "text");
      const leafCode = LEAF_OF_TYPE.get(type);
      if (leafCode === undefined) return null;
      current = native(leafCode);
      leaf = true;
    }
    return current;
  }
}
