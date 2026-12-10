import { describe, expect, it } from "vitest";
import type {
  AudioFileFormat,
  DocumentFileFormat,
  ImageFileFormat,
} from "../../../src/protocol/file_formats.js";
import { fileClassTakesFormat } from "../../../src/protocol/file_formats.js";
import type {
  AudioFieldNode,
  DocumentFieldNode,
  ImageFieldNode,
  InputFormField,
  InputFormTopLevelField,
} from "../../../src/protocol/input_form.js";
import type { PipeOutputFormDescriptor } from "../../../src/protocol/output_form.js";

/**
 * The `file_formats` slot of the three file kinds, MTHDS standard `11.2.0`
 * (`mthds/docs/spec/input-form-descriptor.md`, "Contract Facts on a
 * Descriptor", and `output-form-descriptor.md`, "Contract Facts on an Output
 * Node"), stated as literals declared with the artifact types, as
 * `contract-facts.test.ts` does: `npm run typecheck:test` is the test for the
 * type-level cases, and a `@ts-expect-error` that stops being needed is a type
 * that drifted from the page. One property per line, since a
 * `@ts-expect-error` suppresses the next line only.
 */

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

type ElementOf<L> = L extends readonly (infer E)[] ? E : never;

export type DocumentTakesDocumentAndImageTokens = Expect<
  Equal<
    ElementOf<NonNullable<DocumentFieldNode["file_formats"]>>,
    DocumentFileFormat | ImageFileFormat
  >
>;
export type ImageTakesImageTokens = Expect<
  Equal<ElementOf<NonNullable<ImageFieldNode["file_formats"]>>, ImageFileFormat>
>;
export type AudioTakesAudioTokens = Expect<
  Equal<ElementOf<NonNullable<AudioFieldNode["file_formats"]>>, AudioFileFormat>
>;

// ── Positive cases: the pages' own examples ─────────────────────────────────

/**
 * The page's slot `nda = { concept = "legal.Nda", file_formats = ["docx"] }`,
 * where `legal.Nda` refines `native.Document` and declares `["pdf", "docx"]`:
 * the slot's own list, whole.
 */
const ndaNarrowed: InputFormTopLevelField = {
  kind: "document",
  name: "nda",
  concept_ref: "legal.Nda",
  refines: ["native.Document"],
  required: true,
  presence: "plain",
  gating: true,
  file_formats: ["docx"],
};

/** The same slot without its own list carries its concept's effective list. */
const ndaInherited: InputFormTopLevelField = {
  kind: "document",
  name: "nda",
  concept_ref: "legal.Nda",
  refines: ["native.Document"],
  required: true,
  presence: "plain",
  gating: true,
  file_formats: ["pdf", "docx"],
};

/** The spec's `ClaimForm`, a scanned document: a document node takes image tokens too. */
const claimForm: InputFormTopLevelField = {
  kind: "document",
  name: "claim",
  concept_ref: "insurance.ClaimForm",
  refines: ["native.Document"],
  required: true,
  presence: "plain",
  gating: true,
  file_formats: ["pdf", "jpeg"],
  hints: { intent: "scan" },
};

/** On a plural slot the list sits on the `item`; the `list` node carries none. */
const recordings: InputFormTopLevelField = {
  kind: "list",
  name: "recordings",
  concept_ref: "native.Audio",
  required: true,
  presence: "plain",
  gating: false,
  item: {
    kind: "audio",
    concept_ref: "native.Audio",
    required: true,
    file_formats: ["mp3", "wav"],
  },
};

/** A native site has no list, so its node carries no `file_formats`. */
const photo: InputFormField = {
  kind: "image",
  name: "photo",
  concept_ref: "native.Image",
  required: true,
};

/**
 * The output node carries its concept's effective file formats, so a consumer
 * can tell that a step's output is a Word document before any run.
 */
const wordReport: PipeOutputFormDescriptor = {
  field: {
    kind: "document",
    name: "output",
    concept_ref: "reports.WordReport",
    refines: ["native.Document"],
    required: true,
    file_formats: ["docx"],
  },
};

// ── Negative cases: what the types refuse ───────────────────────────────────

const pdfOnImage: InputFormField = {
  kind: "image",
  name: "picture",
  required: true,
  // @ts-expect-error an image site takes image formats only
  file_formats: ["pdf"],
};

const pngOnAudio: InputFormField = {
  kind: "audio",
  name: "recording",
  required: true,
  // @ts-expect-error an audio site takes audio formats only
  file_formats: ["png"],
};

const mp3OnDocument: InputFormField = {
  kind: "document",
  name: "contract",
  required: true,
  // @ts-expect-error a document site takes document and image formats, never audio ones
  file_formats: ["mp3"],
};

const unknownToken: InputFormField = {
  kind: "document",
  name: "contract",
  required: true,
  // @ts-expect-error `jpg` is no token: the table names the format `jpeg`
  file_formats: ["jpg"],
};

const emptyList: InputFormField = {
  kind: "document",
  name: "contract",
  required: true,
  // @ts-expect-error an effective list is non-empty, and absent when the site has none
  file_formats: [],
};

const onText: InputFormField = {
  kind: "text",
  name: "title",
  required: true,
  // @ts-expect-error a text node carries no file formats
  file_formats: ["txt"],
};

describe("file formats on a descriptor", () => {
  it("the compile-time cases above are real values", () => {
    const fields: InputFormField[] = [
      ndaNarrowed,
      ndaInherited,
      claimForm,
      recordings,
      photo,
      wordReport.field,
      pdfOnImage,
      pngOnAudio,
      mp3OnDocument,
      unknownToken,
      emptyList,
      onText,
    ];
    expect(fields.map((field) => field.name)).toHaveLength(fields.length);
  });

  it("every token the positive cases carry is one their site takes", () => {
    for (const node of [ndaNarrowed, ndaInherited, claimForm, wordReport.field]) {
      if (node.kind !== "document") throw new Error("a document node");
      for (const token of node.file_formats ?? []) {
        expect(fileClassTakesFormat(token, "document")).toBe(true);
      }
    }
    if (recordings.kind !== "list" || recordings.item.kind !== "audio") {
      throw new Error("a list of audio items");
    }
    for (const token of recordings.item.file_formats ?? []) {
      expect(fileClassTakesFormat(token, "audio")).toBe(true);
    }
    expect("file_formats" in recordings).toBe(false);
    expect("file_formats" in photo).toBe(false);
  });
});
