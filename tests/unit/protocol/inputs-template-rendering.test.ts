import { describe, expect, it } from "vitest";
import type {
  InputFormField,
  InputFormTopLevelField,
  PipeInputFormDescriptor,
} from "../../../src/protocol/input_form.js";
import type { InputsTemplateFormat } from "../../../src/protocol/inputs_template.js";
import {
  InputsTemplateError,
  formatSlotSignature,
  keepsEnvelope,
  projectInputsTemplate,
  renderInputsTemplate,
} from "../../../src/protocol/inputs_template.js";

/**
 * The projection's public entry point, on the ground the fixture corpus cannot
 * cover. Twin of `mthds-python`'s `tests/unit/test_inputs_template_rendering.py`.
 *
 * The corpus pins the bytes for every captured pipe, which is the deliverable;
 * what it cannot pin is the behaviour on a form the capture holds no example of —
 * a pipe that declares no inputs at all, a plural native object slot — or the entry
 * point's own contract on the format it is asked for. Those are stated here,
 * along with the one mechanism this side has that the Python twin does not: the
 * decimal point a float placeholder keeps in both serializations.
 */

const EMPTY_DESCRIPTOR: PipeInputFormDescriptor = { fields: [] };

/** A `native.Date` payload: a required date beside the optional time that makes it an object. */
const DATE_PAYLOAD: InputFormField[] = [
  { name: "date", kind: "date", required: true, datetime: false },
  { name: "time", kind: "text", required: false, format: "time" },
];

interface SignatureCase {
  topic: string;
  field: InputFormTopLevelField;
  expected: string;
}

/** A slot declared `legal.Clause?[]`, or `legal.Clause[]` without `optional_items`. */
const CLAUSES_SLOT: InputFormTopLevelField = {
  name: "clauses",
  kind: "list",
  concept_ref: "legal.Clause",
  required: true,
  presence: "plain",
  gating: false,
  item: { kind: "text", concept_ref: "legal.Clause", refines: ["native.Text"], required: true },
};

const SIGNATURES: SignatureCase[] = [
  {
    topic: "an unmarked single slot is its bare concept reference",
    field: {
      name: "note",
      kind: "text",
      concept_ref: "native.Text",
      required: true,
      presence: "plain",
      gating: true,
    },
    expected: "native.Text",
  },
  {
    topic:
      "the force assertion is kept, not flattened into the plain marker it requires the same of",
    field: {
      name: "forced",
      kind: "text",
      concept_ref: "native.Text",
      required: true,
      presence: "force",
      gating: true,
    },
    expected: "native.Text!",
  },
  {
    topic: "an optional slot carries its marker, and never gates",
    field: {
      name: "maybe",
      kind: "text",
      concept_ref: "native.Text",
      required: false,
      presence: "optional",
      gating: false,
    },
    expected: "native.Text?",
  },
  {
    topic: "a variable-length list takes empty brackets — the element concept is what is named",
    field: {
      name: "many",
      kind: "list",
      concept_ref: "input_semantics.Thing",
      required: true,
      presence: "plain",
      gating: false,
      item: { kind: "text", concept_ref: "input_semantics.Thing", required: true },
    },
    expected: "input_semantics.Thing[]",
  },
  {
    topic: "a list whose items may be absent writes the marker of its items before the brackets",
    field: { ...CLAUSES_SLOT, optional_items: true },
    expected: "legal.Clause?[]",
  },
  {
    topic: "a fixed-count list states its count",
    field: {
      name: "two",
      kind: "list",
      concept_ref: "input_semantics.Thing",
      required: true,
      presence: "plain",
      gating: true,
      item: { kind: "text", concept_ref: "input_semantics.Thing", required: true },
      item_count: 2,
    },
    expected: "input_semantics.Thing[2]",
  },
];

interface EnvelopeCase {
  topic: string;
  field: InputFormTopLevelField;
  expected: boolean;
}

const ENVELOPE_RETENTION: EnvelopeCase[] = [
  {
    topic:
      "a single object-shaped native keeps its envelope: a bare date object is not re-shapable",
    field: {
      name: "date_in",
      kind: "object",
      concept_ref: "native.Date",
      required: true,
      presence: "plain",
      gating: true,
      fields: DATE_PAYLOAD,
    },
    expected: true,
  },
  {
    topic:
      "a list of that same native keeps it too — the question is the element's, never the list's",
    field: {
      name: "dates_in",
      kind: "list",
      concept_ref: "native.Date",
      required: true,
      presence: "plain",
      gating: false,
      item: { kind: "object", concept_ref: "native.Date", required: true, fields: DATE_PAYLOAD },
    },
    expected: true,
  },
  {
    topic: "a list of an out-of-matrix native keeps it, exactly as the single does",
    field: {
      name: "htmls_in",
      kind: "list",
      concept_ref: "native.Html",
      required: true,
      presence: "plain",
      gating: false,
      item: {
        kind: "object",
        concept_ref: "native.Html",
        required: true,
        fields: [{ name: "inner_html", kind: "text", required: true }],
      },
    },
    expected: true,
  },
  {
    topic: "a list of a scalar native does not: a bare URL per element is what a shaper takes back",
    field: {
      name: "images_in",
      kind: "list",
      concept_ref: "native.Image",
      required: true,
      presence: "plain",
      gating: false,
      item: { kind: "image", concept_ref: "native.Image", required: true },
    },
    expected: false,
  },
  {
    topic:
      "a list of JSON does not, though its element is an object: a shaper reads a bare object literally",
    field: {
      name: "payloads_in",
      kind: "list",
      concept_ref: "native.JSON",
      required: true,
      presence: "plain",
      gating: false,
      item: {
        kind: "object",
        concept_ref: "native.JSON",
        required: true,
        fields: [{ name: "json_obj", kind: "unknown", required: true }],
      },
    },
    expected: false,
  },
  {
    topic: "a list over an authored concept does not: it names no native to be unbuildable as",
    field: {
      name: "gadgets_in",
      kind: "list",
      concept_ref: "probe.Gadget",
      required: true,
      presence: "plain",
      gating: false,
      item: {
        kind: "object",
        concept_ref: "probe.Gadget",
        required: true,
        fields: [{ name: "label", kind: "text", required: true }],
      },
    },
    expected: false,
  },
];

// The verdict natives the standard pinned at 3.0.0, with their fields as the input-form descriptor
// states them: a `dict` member is `unknown`, and `integer` is a `number` with `integer: true`.
const CHOICE_PAYLOAD: InputFormField[] = [
  { name: "choice", kind: "text", required: true },
  { name: "confidence", kind: "number", required: false, integer: false },
  { name: "probabilities", kind: "unknown", required: false },
];
const RATING_PAYLOAD: InputFormField[] = [
  { name: "level", kind: "number", required: true, integer: true },
  { name: "confidence", kind: "number", required: false, integer: false },
  { name: "probabilities", kind: "unknown", required: false },
  { name: "position", kind: "number", required: false, integer: false },
];

interface VerdictNativeCase {
  topic: string;
  field: InputFormTopLevelField;
  keeps: boolean;
  /** The compact template's JSON, byte for byte — the float placeholders keep their decimal point. */
  compactJson: string;
}

// Each case carries the compact template it renders to, so a `YesNo` that regressed to
// `{"yes_no": false}` fails here rather than only in the byte-parity corpus. Twin of the Python
// side's `CompactSlotCases.VERDICT_NATIVES`.
const VERDICT_NATIVES: VerdictNativeCase[] = [
  {
    topic: "a Choice keeps its envelope: a bare option key would read exactly as a Text does",
    field: {
      name: "choice_in",
      kind: "object",
      concept_ref: "native.Choice",
      required: true,
      presence: "plain",
      gating: true,
      fields: CHOICE_PAYLOAD,
    },
    keeps: true,
    compactJson:
      '{\n  "choice_in": {\n    "concept": "native.Choice",\n    "content": {\n      "choice": "choice_value",\n      "confidence": 0.0,\n      "probabilities": {}\n    }\n  }\n}',
  },
  {
    topic: "a Rating keeps it too: a bare level would read exactly as a Number does",
    field: {
      name: "rating_in",
      kind: "object",
      concept_ref: "native.Rating",
      required: true,
      presence: "plain",
      gating: true,
      fields: RATING_PAYLOAD,
    },
    keeps: true,
    compactJson:
      '{\n  "rating_in": {\n    "concept": "native.Rating",\n    "content": {\n      "level": 0,\n      "confidence": 0.0,\n      "probabilities": {},\n      "position": 0.0\n    }\n  }\n}',
  },
  {
    topic:
      "a YesNo does not: its input is a boolean, its probability being what a judging model reports",
    field: {
      name: "yes_no_in",
      kind: "boolean",
      concept_ref: "native.YesNo",
      required: true,
      presence: "plain",
      gating: true,
    },
    keeps: false,
    compactJson: '{\n  "yes_no_in": false\n}',
  },
];

const FIXED_COUNT_SLOT: InputFormTopLevelField = {
  name: "two",
  kind: "list",
  concept_ref: "probe.Gadget",
  required: true,
  presence: "plain",
  gating: true,
  item_count: 1_000_000,
  item: {
    kind: "object",
    concept_ref: "probe.Gadget",
    required: true,
    fields: [{ name: "label", kind: "text", required: true }],
  },
};

const NESTED_FIXED_COUNT_SLOT: InputFormTopLevelField = {
  name: "gadget",
  kind: "object",
  concept_ref: "probe.Gadget",
  required: true,
  presence: "plain",
  gating: true,
  fields: [
    {
      name: "tags",
      kind: "list",
      required: true,
      item_count: 1_000_000,
      item: { kind: "text", required: true },
    },
  ],
};

/** A structure field typed `number` and nothing more — the float placeholder's own slot. */
const FLOAT_SLOT: InputFormTopLevelField = {
  name: "ratio",
  kind: "number",
  concept_ref: "probe.Ratio",
  required: true,
  presence: "plain",
  gating: true,
  integer: false,
};

/**
 * Two text slots, the first named for the one string JavaScript treats as an instruction rather
 * than as a key. The ordinary slot beside it is what shows the whole table did not simply vanish.
 */
const PROTOTYPE_COLLIDING_SLOTS: InputFormTopLevelField[] = [
  {
    name: "__proto__",
    kind: "text",
    concept_ref: "native.Text",
    required: true,
    presence: "plain",
    gating: true,
  },
  {
    name: "ordinary",
    kind: "text",
    concept_ref: "native.Text",
    required: true,
    presence: "plain",
    gating: true,
  },
];

/**
 * The audio slots of MTHDS standard `10.0.0`: a `native.Audio` slot, a concept refining it, and a
 * plural one. The shared corpus captures the native ones in `scaffold_recording_natives`; the
 * refining concept is held here alone, since no captured bundle declares one. Each is an `audio`
 * node, a file carried by its URL exactly as an `image` or a `document` node is.
 */
const AUDIO_SLOT: InputFormTopLevelField = {
  name: "recording",
  kind: "audio",
  concept_ref: "native.Audio",
  description: "An audio recording",
  required: true,
  presence: "plain",
  gating: true,
};

const REFINED_AUDIO_SLOT: InputFormTopLevelField = {
  name: "interview",
  kind: "audio",
  concept_ref: "probe.Interview",
  refines: ["native.Audio"],
  required: true,
  presence: "plain",
  gating: true,
};

const AUDIO_LIST_SLOT: InputFormTopLevelField = {
  name: "recordings",
  kind: "list",
  concept_ref: "native.Audio",
  required: true,
  presence: "plain",
  gating: false,
  item: { kind: "audio", concept_ref: "native.Audio", required: true },
};

interface AudioTemplateCase {
  topic: string;
  field: InputFormTopLevelField;
  explicit: boolean;
  format: InputsTemplateFormat;
  expected: string;
}

const AUDIO_TEMPLATES: AudioTemplateCase[] = [
  {
    topic: "a compact audio slot is a bare URL, as a shaper takes a file back",
    field: AUDIO_SLOT,
    explicit: false,
    format: "json",
    expected: '{\n  "recording": "https://mock.invalid/url"\n}',
  },
  {
    topic: "a compact audio slot in TOML carries its concept comment above the bare URL",
    field: AUDIO_SLOT,
    explicit: false,
    format: "toml",
    expected: '# concept: native.Audio\nrecording = "https://mock.invalid/url"\n',
  },
  {
    topic: "an explicit audio slot keeps the envelope, its content the url of the file",
    field: AUDIO_SLOT,
    explicit: true,
    format: "json",
    expected:
      '{\n  "recording": {\n    "concept": "native.Audio",\n    "content": {\n      "url": "https://mock.invalid/url"\n    }\n  }\n}',
  },
  {
    topic: "an explicit audio slot in TOML is the envelope's two tables",
    field: AUDIO_SLOT,
    explicit: true,
    format: "toml",
    expected:
      '[recording]\nconcept = "native.Audio"\n\n[recording.content]\nurl = "https://mock.invalid/url"\n',
  },
  {
    topic: "a concept refining Audio renders as Audio does, under its own concept",
    field: REFINED_AUDIO_SLOT,
    explicit: true,
    format: "json",
    expected:
      '{\n  "interview": {\n    "concept": "probe.Interview",\n    "content": {\n      "url": "https://mock.invalid/url"\n    }\n  }\n}',
  },
  {
    topic: "a plural audio slot is a list of bare URLs, decided by its element",
    field: AUDIO_LIST_SLOT,
    explicit: false,
    format: "json",
    expected: '{\n  "recordings": [\n    "https://mock.invalid/url"\n  ]\n}',
  },
];

const SHAPES: { explicit: boolean; label: string }[] = [
  { explicit: false, label: "compact" },
  { explicit: true, label: "explicit" },
];

describe("a pipe declaring no inputs", () => {
  for (const { explicit, label } of SHAPES) {
    it(`projects to an empty template in the ${label} shape`, () => {
      // An empty input form is a valid form, and the projection says so rather than refusing: the
      // reference engine's own renderer is the one that raises on a pipe with no inputs.
      expect(projectInputsTemplate(EMPTY_DESCRIPTOR, { explicit })).toEqual({});
      expect(renderInputsTemplate(EMPTY_DESCRIPTOR, { explicit, format: "json" })).toBe("{}");
      expect(renderInputsTemplate(EMPTY_DESCRIPTOR, { explicit, format: "toml" })).toBe("");
    });
  }
});

describe("the format the entry point is asked for", () => {
  it("refuses an unknown one rather than rendering an empty document", () => {
    // The alternative is a switch that falls through every arm and hands back `undefined`, which
    // reads downstream as a template with no content rather than as a caller error.
    expect(() =>
      renderInputsTemplate(EMPTY_DESCRIPTOR, {
        explicit: false,
        format: "yaml" as InputsTemplateFormat,
      }),
    ).toThrow(InputsTemplateError);
  });
});

describe("a slot signature", () => {
  for (const { topic, field, expected } of SIGNATURES) {
    it(topic, () => {
      // The `# concept: …` comment a compact TOML template carries is io-ref notation, and a client
      // projection has only the descriptor to rebuild it from: the concept reference, the `list`
      // node's own count, and the authored presence marker.
      expect(formatSlotSignature(field)).toBe(expected);
    });
  }
});

describe("a slot whose items may be absent", () => {
  const plain = { fields: [CLAUSES_SLOT] };
  const gappy = { fields: [{ ...CLAUSES_SLOT, optional_items: true as const }] };

  it("is signed in the compact TOML with the line mthds-python writes", () => {
    const rendered = renderInputsTemplate(gappy, { explicit: false, format: "toml" });
    expect(rendered.split("\n")).toContain("# concept: legal.Clause?[]");
  });

  it("takes the example of the same list without gaps", () => {
    for (const explicit of [false, true]) {
      expect(projectInputsTemplate(gappy, { explicit })).toEqual(
        projectInputsTemplate(plain, { explicit }),
      );
    }
  });
});

describe("whether a compact slot keeps its envelope", () => {
  for (const { topic, field, expected } of ENVELOPE_RETENTION) {
    it(topic, () => {
      // What a shaper is handed at a plural slot is one element at a time, so the envelope
      // question is the element's. The corpus's only plural native slot is a `native.Audio[]`, a
      // file node, so it captures no plural native object slot, which is why the rule is stated
      // here: without it `native.Date[]` unwraps to a bare array of the very objects a single
      // `native.Date` keeps its envelope to avoid, and the template no longer runs.
      expect(keepsEnvelope(field)).toBe(expected);
      const compact = projectInputsTemplate({ fields: [field] }, { explicit: false });
      const slot = compact[field.name];
      const wrapped = typeof slot === "object" && slot !== null && "content" in slot;
      expect(wrapped).toBe(expected);
    });
  }
});

describe("a verdict native's compact slot", () => {
  for (const { topic, field, keeps, compactJson } of VERDICT_NATIVES) {
    it(topic, () => {
      // The standard's 3.0.0 natives reach the projection through the descriptor's own kinds, with
      // no table naming them: `Choice` and `Rating` as `object`s, `YesNo` still as a `boolean`. The
      // shared corpus captures neither new native, so the rule is held here.
      expect(keepsEnvelope(field)).toBe(keeps);
      expect(renderInputsTemplate({ fields: [field] }, { explicit: false, format: "json" })).toBe(
        compactJson,
      );
    });
  }
});

describe("a fixed-count slot", () => {
  for (const { explicit, label } of SHAPES) {
    it(`shows one example element in the ${label} shape`, () => {
      // A list shows one element whatever count it declares, so a template's size follows the
      // method's text and never the number written in it. The slot's signature states the count.
      const template = projectInputsTemplate({ fields: [FIXED_COUNT_SLOT] }, { explicit });
      const slot = template[FIXED_COUNT_SLOT.name];
      const elements = (explicit ? (slot as Record<string, unknown>).content : slot) as unknown[];
      expect(elements.length).toBe(1);
      expect(elements).toEqual([{ label: "label_value" }]);
    });

    it(`shows one example element of a list inside a structure in the ${label} shape`, () => {
      // The same rule below the top level, where a list is a field of the slot's own structure.
      const template = projectInputsTemplate({ fields: [NESTED_FIXED_COUNT_SLOT] }, { explicit });
      const slot = template[NESTED_FIXED_COUNT_SLOT.name] as Record<string, unknown>;
      const content = (explicit ? slot.content : slot) as { tags: unknown[] };
      expect(content.tags.length).toBe(1);
      expect(content).toEqual({ tags: ["tags_item_value"] });
    });
  }
});

describe("a float placeholder", () => {
  it("keeps its decimal point in both serializations", () => {
    // TypeScript has one number type, so `0` and `0.0` are the same value and `JSON.stringify`
    // spells both `0`. The corpus is bytes, and Python's `json.dumps` writes `0.0` — so the
    // projection carries the distinction itself and renders JSON through its own writer.
    const descriptor: PipeInputFormDescriptor = { fields: [FLOAT_SLOT] };
    expect(renderInputsTemplate(descriptor, { explicit: false, format: "json" })).toBe(
      '{\n  "ratio": 0.0\n}',
    );
    expect(renderInputsTemplate(descriptor, { explicit: false, format: "toml" })).toBe(
      "# concept: probe.Ratio\nratio = 0.0\n",
    );
  });
});

describe("a slot whose name collides with Object.prototype", () => {
  for (const { explicit, label } of SHAPES) {
    it(`keeps its place in the ${label} shape`, () => {
      // `template[field.name] = …` reaches `Object.prototype`'s own `__proto__` accessor rather than
      // defining a key, so the declared slot leaves no enumerable entry and disappears from both
      // serializations — silently, and differently in each shape: the explicit shape's envelope is an
      // object, so the setter fires and rehomes the table's prototype, while a compact text slot is a
      // bare string, which the setter ignores outright. The projection therefore builds its table the
      // way the rest of this module already does, by defining every key rather than assigning it.
      const descriptor: PipeInputFormDescriptor = { fields: PROTOTYPE_COLLIDING_SLOTS };
      const template = projectInputsTemplate(descriptor, { explicit });
      expect(Object.keys(template)).toEqual(["__proto__", "ordinary"]);
      expect(Object.getPrototypeOf(template)).toBe(Object.prototype);
      expect(renderInputsTemplate(descriptor, { explicit, format: "json" })).toContain(
        '"__proto__"',
      );
    });
  }
});

describe("an audio slot", () => {
  for (const { topic, field, explicit, format, expected } of AUDIO_TEMPLATES) {
    it(topic, () => {
      // The `audio` kind joined the closed vocabulary at MTHDS standard 10.0.0. The shared corpus captures
      // the single and plural `native.Audio` slots in `scaffold_recording_natives`; these cases restate
      // that rule beside the one no captured bundle declares, a concept refining `native.Audio`: a file
      // node carried by its URL, which never keeps the envelope in the compact shape, exactly as an
      // `image` or a `document` does.
      expect(keepsEnvelope(field)).toBe(false);
      expect(renderInputsTemplate({ fields: [field] }, { explicit, format })).toBe(expected);
    });
  }

  it("signs a plural audio slot with its element concept", () => {
    expect(formatSlotSignature(AUDIO_LIST_SLOT)).toBe("native.Audio[]");
  });
});
