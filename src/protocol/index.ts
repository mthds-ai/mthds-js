/**
 * Public barrel for the **pure MTHDS Protocol** surface — the `mthds/protocol`
 * subpath export.
 *
 * This is the single source of truth for the protocol wire types/helpers that
 * downstream packages (e.g. `@pipelex/sdk`) build their clients on. It re-exports
 * only `protocol/` modules and the problems they are coded with (`problems/`) — the
 * interface, wire models, request/options surface, abstract domain shapes, the
 * protocol-base exception and the problem document. It imports NOTHING
 * from `runners/`, `cli/`, `agent/`, or `config/`; `dependency-cruiser`'s
 * `protocol-stays-pure` rule enforces that purity. The top-level `mthds` barrel
 * (`src/index.ts`) re-exports this barrel so the two cannot drift.
 */

// ── Protocol interface ───────────────────────────────────────────────
export type { MTHDSProtocol } from "./protocol.js";

// ── Protocol-base exception ──────────────────────────────────────────
export { PipelineRequestError } from "./exceptions.js";

// ── Problems: the error document, the core error registry, readers and builders ──
// Every error a runner answers is a problem document coded from a registry, and a
// client reads, builds and renders one the same way whichever route failed. Free of
// Node built-ins, like the rest of this barrel; `mthds/errors` exports it too.
export * from "../problems/index.js";

// ── Request/options surface ──────────────────────────────────────────
export type {
  RunRequest,
  StartRequest,
  RunOptions,
  StartOptions,
  ExtensionOptions,
  ValidateSource,
} from "./options.js";
// Method-source predicates — invariants of the request shape itself, so every
// client that builds a `RunRequest` enforces them from one definition.
export { EMPTY_METHOD_TREE_MESSAGE, assertOneMethodSource, hasMethodSource } from "./options.js";

// ── Method-file (catalog) serialization ──────────────────────────────
// The canonical `[{ name, content }]` form a stored method's source/`python`
// serializes to; one owner so consumers stop re-porting the platform's parser.
export type { MethodFile } from "./method_files.js";
export { serializeMethodFiles, parseMethodFiles } from "./method_files.js";

// ── File entries (a method tree as it travels) ───────────────────────
// The wire form of a tree, `MethodFiles`; types only. Listing a tree and
// reading a map as a receiver does need Node and live in `src/method-tree/`.
export type {
  TextFileEntry,
  Base64FileEntry,
  HashFileEntry,
  FileEntry,
  MethodFiles,
  MethodTreeSource,
  MethodTreeSourceFile,
} from "./file_entries.js";

// ── Wire models ──────────────────────────────────────────────────────
export { MTHDS_PROTOCOL_VERSION, MODEL_CATEGORIES } from "./models.js";
export type {
  RunResultExecute,
  RunResultStart,
  ModelCategory,
  ModelInfo,
  ModelDeck,
  ValidationReport,
  InvalidValidationReport,
  ValidationResult,
  VersionInfo,
  BlobRef,
  MissingBlobsRequest,
  UploadTarget,
  MissingBlob,
  MissingBlobsResult,
} from "./models.js";
export type { VariableMultiplicity, PipeOutputAbstract } from "./pipe_output.js";
export type { StuffContentOrData, PipelineInputs } from "./pipeline_inputs.js";

// ── The absence document ─────────────────────────────────────────────
// What stands where the content of an absent value would (the standard's CLI I/O contract), in a
// run's result and the slot of a list's missing item included, and how a reader tells it from a
// value.
export { ABSENCE_KINDS, firstAbsence, isAbsenceDocument, isKnownAbsence } from "./absence.js";
export type {
  Absence,
  AbsenceDocument,
  AbsenceKind,
  AbsenceProblem,
  DeclaredAbsence,
  FailedAbsence,
  KnownAbsence,
  ListWithGaps,
  NotAttemptedAbsence,
  NotProvidedAbsence,
  SkippedAbsence,
  UnknownAbsence,
} from "./absence.js";

// ── Validate extensions the standard recommends ──────────────────────
// The artifacts MTHDS defines as pages of their own and names as recommended
// extension fields of the validate response — `pipe_io_contracts` (mirror of
// `mthds/protocol/pipe_io_contracts.py`), `input_form` (mirror of
// `mthds/protocol/input_form.py`) and `output_form` (mirror of
// `mthds/protocol/output_form.py`). Types only; the runtime values are the
// closed vocabularies — `FIELD_KINDS`, `CONTRACT_FORMATS`, `AGGREGATES` and
// `OPTION_TONES` — from which their unions are derived, and they cover the
// output form too, which reuses the same node union. The intent-hint
// vocabularies (mirror of `mthds/protocol/intent_hints.py`) name the words of
// the open `hints` map for a consumer reading a hint by name, the pipe keys
// of a pipe's own `hints` included.
export type {
  IOMultiplicity,
  PresenceMarker,
  OutputPresenceMarker,
  PipeInputContract,
  PipeOutputContract,
  PipeIOContract,
  PipeIOContracts,
} from "./pipe_io_contracts.js";
export { AGGREGATES, CONTRACT_FORMATS, FIELD_KINDS, OPTION_TONES } from "./input_form.js";
export type {
  Aggregate,
  ChoiceOption,
  ContractFormat,
  ExampleValue,
  FieldKind,
  OptionTone,
  IntentHints,
  InputFormField,
  InputFormItem,
  InputFormTopLevelField,
  TextFieldNode,
  ProseFieldNode,
  DateFieldNode,
  NumberFieldNode,
  BooleanFieldNode,
  EnumFieldNode,
  DocumentFieldNode,
  ImageFieldNode,
  AudioFieldNode,
  ObjectFieldNode,
  ListFieldNode,
  UnknownFieldNode,
  PipeInputFormDescriptor,
  InputForm,
} from "./input_form.js";
export type { PipeOutputFormDescriptor, OutputForm } from "./output_form.js";
export {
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
} from "./intent_hints.js";
export type {
  FocusWord,
  HintKey,
  IntentSiteClass,
  IntentWord,
  PartWord,
  PipeHintKey,
  RoleWord,
  StageWord,
  StakesWord,
  TaskWord,
  ValueHintKey,
} from "./intent_hints.js";
// The file-format tokens a file node's `file_formats` holds (mirror of
// `mthds/protocol/file_formats.py`): the closed token table, the class of file
// each token belongs to, which classes a site takes, and the media types each
// token names, for a consumer narrowing a file picker to a site's formats.
export {
  AUDIO_FILE_FORMATS,
  DOCUMENT_FILE_FORMATS,
  FILE_CLASSES,
  FILE_CLASS_TAKES,
  FILE_FORMATS,
  FILE_FORMAT_CLASSES,
  FILE_FORMAT_MEDIA_TYPES,
  IMAGE_FILE_FORMATS,
  UNKNOWN_MEDIA_TYPE,
  fileClassTakesFormat,
  fileFormatOfMediaType,
  isFileFormat,
} from "./file_formats.js";
export type {
  AudioFileFormat,
  DocumentFileFormat,
  FileClass,
  FileFormat,
  ImageFileFormat,
} from "./file_formats.js";

// ── The inputs-template projection ───────────────────────────────────
// A pipe's fill-in template, projected client-side from the `input_form`
// descriptor above rather than fetched from a build route — once here and once
// in `mthds-python`, held to the same bytes by the shared fixture corpus. The
// serialization is part of it: `toml_emitter` states the TOML layout the two
// languages must agree on, and `TemplateFloat` is the decimal point TypeScript's
// single number type cannot otherwise keep. The layout functions themselves stay
// module-level — a consumer renders through `renderInputsTemplate`.
export {
  INPUTS_TEMPLATE_FORMATS,
  InputsTemplateError,
  formatSlotSignature,
  projectConceptComments,
  projectInputsTemplate,
  renderInputsTemplate,
} from "./inputs_template.js";
export type { InputsTemplateFormat } from "./inputs_template.js";
export { TemplateFloat, TomlEmissionError } from "./toml_emitter.js";
export type { TemplateTable, TemplateValue } from "./toml_emitter.js";

// ── Abstract domain shapes (exact mirror of mthds-python) ─────────────
export { conceptRef } from "./concept.js";
export type { ConceptAbstract } from "./concept.js";
export type { StuffAbstract, StuffContentAbstract } from "./stuff.js";
export type { WorkingMemoryAbstract } from "./working_memory.js";
