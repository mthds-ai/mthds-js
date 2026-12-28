# SDK architecture — `protocol/` ⊥ `runners/`

The SDK is split into two layers that mirror `mthds-python` (`mthds/protocol/` ⊥ `mthds/runners/`):

- **`src/protocol/` — the pure MTHDS Protocol.** The interface and wire models, exactly what `mthds-protocol.openapi.yaml` defines — no more, no less. It imports **nothing** from `runners/`, `cli/`, `agent/`, or `config/`.
- **`src/runners/` — the implementations.** The API client/runner, the `pipelex` CLI runner (which drives the `pipelex` CLI installed on this machine; pipelex itself executes a run locally or on the hosted Pipelex API, as it is configured), and the shared `Runner` supertype the CLI programs against.

```mermaid
flowchart TD
    A["cli/ · config/"] -->|import| B["runners/ — api · pipelex"]
    B -->|import| C["protocol/ — PURE<br/>MTHDS Protocol interface + wire models"]
```

Arrows point in the **import** direction. `protocol/` is the leaf — it depends on nothing internal but `problems/`, the problem document it is coded with, which imports nothing but itself and `protocol/exceptions`. `.dependency-cruiser.cjs` rules (run in `make check`) enforce both boundaries, so the pure layer can never quietly grow a dependency on a runner, the CLI, or config, and `problems/` never one on a Node built-in, which keeps `mthds/errors` client-safe.

## Module map

```
src/protocol/                 PURE — the MTHDS Protocol mirror (imports nothing from runners/cli/config)
  protocol.ts                 MTHDSProtocol<PipeOutputT> — execute/start/validate/models/version (GENERIC)
  models.ts                   RunResultExecute<T>, RunResultStart, ModelDeck/Info/Category,
                              ValidationResult (ValidationReport | InvalidValidationReport, whose errors are
                              problem items), VersionInfo, MTHDS_PROTOCOL_VERSION, the blob routes' BlobRef/
                              MissingBlobsRequest/MissingBlobsResult — slim + extension-open
  options.ts                  RunRequest/StartRequest, RunOptions/StartOptions, ExtensionOptions (the arg surface:
                              `files` or the client-only `tree`, never both), ValidateSource, assertOneMethodSource
  pipeline_inputs.ts          StuffContentOrData, PipelineInputs
  pipe_output.ts              VariableMultiplicity, PipeOutputAbstract<TWorkingMemory>
  absence.ts                  AbsenceDocument, what stands where an absent value's content would, its kinds
                              (ABSENCE_KINDS), ListWithGaps, isAbsenceDocument(),
                              isKnownAbsence() and firstAbsence()
  pipe_io_contracts.ts        PipeIOContracts (pipe_ref → PipeIOContract: inputs → PipeInputContract, output →
                              PipeOutputContract), IOMultiplicity, PresenceMarker (an input's),
                              OutputPresenceMarker — the validate extension
                              `pipe_io_contracts` (mirror of mthds/protocol/pipe_io_contracts.py)
  input_form.ts               InputForm (pipe_ref → PipeInputFormDescriptor), the recursive InputFormField /
                              InputFormItem discriminated on FieldKind (FIELD_KINDS at run time), the contract-fact
                              vocabularies (CONTRACT_FORMATS, AGGREGATES, OPTION_TONES), ChoiceOption, IntentHints —
                              the validate extension `input_form` (mirror of mthds/protocol/input_form.py)
  intent_hints.ts             HINT_KEYS (VALUE_HINT_KEYS, PIPE_HINT_KEYS), INTENT_WORDS, ROLE_WORDS, PART_WORDS,
                              STAGE_WORDS, TASK_WORDS, FOCUS_WORDS, STAKES_WORDS and their guards, and the sites each
                              intent word applies to — the words of the open `hints` map (mirror of
                              mthds/protocol/intent_hints.py)
  file_formats.ts             FILE_FORMATS and the per-class tuples, FILE_FORMAT_MEDIA_TYPES, FILE_FORMAT_CLASSES,
                              FILE_CLASS_TAKES, fileFormatOfMediaType, fileClassTakesFormat — the file-format token
                              table a file node's `file_formats` holds (mirror of mthds/protocol/file_formats.py)
  inputs_template.ts          renderInputsTemplate / projectInputsTemplate / projectConceptComments /
                              formatSlotSignature — one pipe's fill-in inputs template, projected from its
                              input-form descriptor (mirror of mthds/protocol/inputs_template.py)
  toml_emitter.ts             the deterministic TOML layout the two projections share, TemplateFloat and the
                              TemplateValue shapes (mirror of mthds/protocol/toml_emitter.py)
  file_entries.ts             TextFileEntry / Base64FileEntry / HashFileEntry, FileEntry, MethodFiles — how a
                              method's file travels in a `files` map — and MethodTreeSource, what a sender reads a
                              tree through (types only; listing and reading one is method-tree/'s)
  concept.ts                  ConceptAbstract (code + domain_code: a concept as a stuff names it, never its
                              definition) + conceptRef()
  stuff.ts                    StuffAbstract<TConcept, TContent>, StuffContentAbstract
  working_memory.ts           WorkingMemoryAbstract<TStuff>
  exceptions.ts               PipelineRequestError (protocol-level base)
src/problems/                 the protocol's problem document, coded from the core error registry — see errors.md
  registry.generated.ts       GENERATED from scripts/registry/mthds-error-registry.json by scripts/gen-error-registry.mjs:
                              the registry's version, families, extension prefixes, ERROR_CODES, the typed parameters
                              of every code (ProblemParamsByCode) and every entry (CORE_REGISTRY)
  registry-target.ts          MTHDS_ERROR_REGISTRY_TARGET_VERSION, the registry version this package targets
  vocabulary.ts / types.ts    the closed lists (domains, retry verdicts, step kinds, fix safeties and operations) and
                              the Problem, ProblemItem, SuggestedFix and FixOp types
  registry.ts / reading.ts    looking a code up, and reading a value this reader does not know into a closed list
  build.ts / read.ts          building a problem from the registry, and reading an answer as its problem
  render.ts / errors.ts       the Markdown and plain-line renderings, and ProblemError
src/runners/api/
  client.ts                   MthdsApiClient — IS the api runner: implements Runner (protocol + health), plus pipeIo,
                              the blob routes (findMissingBlobs, uploadBlob) a tree sent by hash needs, and runAndWait,
                              which starts and follows a run on the Pipelex Hosted API and executes it elsewhere
  tree-sending.ts             the inline-or-by-hash choice, the runner's announced tree limits, the two maps — pure
  models.ts                   DictStuff/DictWorkingMemory/DictPipeOutput + DictRunResultExecute (default binding) — the
                              Pipelex /v1/validate narrowing (PipelexValidationResult) lives in @pipelex/sdk
  exceptions.ts               ApiResponseError (an answer read as its problem), RunStillRunningError (a 202 on execute),
                              RunFailedError (a followed run that ended without a result), ApiTransportError (no
                              answer), MalformedBlobsAnswerError — each a ProblemError — and
                              BlobUploadError, a PipelineRequestError carrying no problem yet
  transport.ts                whether a transport failure proves the request never left
src/runners/pipelex/
  runner.ts                   PipelexRunner (drives the pipelex CLI on this machine)
src/runners/
  method-target.ts            resolveMethodTarget: a command line's path or --content and -L into one method tree
  tree-screening.ts           screenMethodTree: leaving the secret files out of a tree before a command sends it
  secret-files.ts             the rule for what counts as a secret file, by its name or by a key format in its bytes
  bundle.ts                   writing a files map to disk for the pipelex runner
  types.ts                    Runner interface (extends MTHDSProtocol<DictPipeOutput>) + Runners enum + pipe-io types
  registry.ts                 createRunner() factory
src/method-tree/              the method tree, Node-side: listMethodTree + MethodTree, the membership rule with git's
                              .gitignore matching, tree paths and case folding, the tree digest, file references,
                              function names, reading a map of file entries — see method-tree.md
src/index.ts                  public barrel → re-exports protocol/ + runners/ + method-tree/
src/errors.ts                 client-safe error subpath (mthds/errors) → the exception classes and the problem module
```

## Entry points

The package's entry points differ in what they drag into a bundler's graph:

| Import | Source | Carries | Bundles where | Use for |
|---|---|---|---|---|
| `mthds` | `src/index.ts` | protocol surface + `MthdsApiClient` + error classes + the method tree | **server/Node** (statically pulls `MthdsApiClient → config/ → node:fs`) | the full SDK |
| `mthds/protocol` | `src/protocol/index.ts` | the pure protocol surface — types + runtime values (`PipelineRequestError`, `MTHDS_PROTOCOL_VERSION`/`MODEL_CATEGORIES`/`FIELD_KINDS`, `conceptRef`, the run-source predicates `assertExclusiveRunSources`/`hasBundlePayload`, the method-file serialization `serializeMethodFiles`/`parseMethodFiles`, the inputs-template projection `renderInputsTemplate`/`projectInputsTemplate`/`projectConceptComments`/`formatSlotSignature` with `INPUTS_TEMPLATE_FORMATS`, `TemplateFloat` and the two errors `InputsTemplateError`/`TomlEmissionError`) | isomorphic | the protocol surface, with no runner or Node deps |
| `mthds/errors` | `src/errors.ts` | the exception classes and the problem module (`ProblemError`, the problem types, the core registry, its readers and renderers) | **client-safe** (no `node:fs`) | classifying a failure by its problem's code in client code |

### Why `mthds/errors` exists

The top-level barrel can't be imported from a client bundle: re-exporting `MthdsApiClient` drags `config/ → node:fs` into the graph, which a bundler like Turbopack cannot externalize — even for a consumer that only wanted an error class for an `instanceof` check (a Next.js client component classifying a Server Action rejection is the motivating case).

So `mthds/errors` re-exports only the exception classes — `ApiResponseError`, `ApiTransportError`, `RunStillRunningError`, `RunFailedError`, `ProblemError` and the protocol base `PipelineRequestError` — and the problem module they carry. Its graph is `protocol/exceptions` (zero imports), `problems/` (importing only itself and `protocol/exceptions`) and `runners/api/exceptions` (importing only those), so it carries no `node:fs` and survives a browser/client bundler. Client-reachable code imports error classes from here; server code that needs the client keeps importing `MthdsApiClient` from `mthds`. The two error sets cannot drift — both re-export from the same source modules.

See [errors.md](./errors.md) for the problem document, each class, how the client reads every answer, and how to classify an error in client code.

## Design decisions

### The protocol interface is generic

`MTHDSProtocol<PipeOutputT>` is generic so `protocol/` never names a runner-side concrete. `execute` returns `RunResultExecute<PipeOutputT>`; the default `DictPipeOutput` binding — `DictRunResultExecute = RunResultExecute<DictPipeOutput>` — lives in `runners/api/models.ts`, not in the protocol. `Runner` binds it as `MTHDSProtocol<DictPipeOutput>`. The generic is the mechanism that keeps the boundary pure.

### The run response is split

| Response | From | Fields | Why |
|---|---|---|---|
| `RunResultExecute<T>` | `execute` (200) | `pipeline_run_id`, `pipe_output` | a completed run always has output |
| `RunResultStart` | `start` (202) | `pipeline_run_id` | a started run has no output yet; how it is later delivered (polling, callbacks) is implementation-defined and outside the protocol |

Both are **extension-open** (an index signature): anything more an implementation returns (`state`, `created_at`, `main_stuff_name`, …) is preserved but never named by the SDK. The discovery models (`ModelDeck`, `VersionInfo`) and the valid arm `ValidationReport` are slim + extension-open the same way.

### A model deck entry's category is read open

The protocol's model categories are `MODEL_CATEGORIES`, a `const` tuple from which the `ModelCategory` union is derived, so the runtime list and the type cannot drift. They are the settings families of the language: `llm`, `extract`, `img_gen`, `search`, `judgment`, and, since protocol `2.1.0`, `transcription` (`TranscriptionSetting`, named by `PipeTranscribe`) and `speech_gen` (`SpeechGenSetting`, named by `PipeSpeechGen`). It is the closed set a runner emits and the `models(category?)` filter accepts, and every place that names the categories to a person — the agent CLI's `--type` help and its error, the pipelex runner's `checkModel` error — reads it rather than restating it.

What a client *reads* is wider. The protocol says that "a client reading a model list MUST NOT fail it because an entry carries a category it does not recognize; it keeps that entry with its raw value or leaves it out", and this SDK keeps it: `ModelInfo.type` is `ModelCategory | (string & {}) | null`, so an entry from a runner of a later protocol minor reaches the caller with its raw category, while the `string & {}` keeps the editor's completion on the known values. A consumer that indexes a table by an entry's `type` therefore has to say what an unknown category does. Both runners keep such an entry: the API client returns the deck as the runner served it, and the pipelex runner carries each category of `pipelex-agent models` through as it came. The routing extensions the pipelex runner maps, `aliases` and `waterfalls`, stay keyed by category, the shape pipelex's own protocol runner serves, because one alias name can name a different model in each category.

### `/validate` is a 200-diagnostic surface

`POST /validate` is a diagnostic endpoint: **every produced verdict rides a `200`**, discriminated in the body on the mandatory `is_valid` field. A non-2xx is reserved for *no-verdict* conditions — a malformed request, a `files` map that is not a tree, auth, a server fault — which throw `ApiResponseError`. A consumer pattern-matches `is_valid`; it never branches on a status code or a caught exception body.

The protocol layer models the verdict as `ValidationResult = ValidationReport (is_valid: true) | InvalidValidationReport (is_valid: false)`, and that neutral union is what `MthdsApiClient.validate()` returns — the standard's client speaks the standard's verdict:

| Arm | Discriminant | Carries |
|---|---|---|
| `ValidationReport` | `is_valid: true` | only the discriminant; any structural artifacts the server adds (`bundle_blueprint`, `graph_spec`, `validated_pipes`, …) ride the extension index signature — preserved but untyped, except the two the standard recommends, `pipe_io_contracts` and `input_form`, which have types to narrow by (see below) |
| `InvalidValidationReport` | `is_valid: false` | `errors[]` (`ProblemItem`: `code`, `detail`, `params`, `location`, `suggested_fix`; non-empty on every invalid verdict), `warnings[]`, `pending_signatures`, `is_runnable: false`, and the runner's own `message` |

- **The Pipelex-API narrowing lives in `@pipelex/sdk`, not here.** `PipelexValidationResult` (its `PipelexValidationReport` / `PipelexInvalidReport` arms typing `bundle_blueprint`, `graph_spec`, `validated_pipes` and the opt-in `rendered_markdown`) is owned by the runtime SDK. A consumer that wants the typed Pipelex artifacts uses `@pipelex/sdk`'s `PipelexApiClient`; `mthds` keeps to the standard. This is the MTHDS/Pipelex brand boundary: the standard's client returns the standard's neutral verdict. The two artifacts the standard itself owns — `pipe_io_contracts` and `input_form` — are the exception, typed here and imported by the SDK rather than restated (see the next section).
- `validate()` takes the method's tree, as a `files` map or as a `tree` the client sends inline or by hash like a run's (see [api-runner.md](./api-runner.md#sending-a-methods-tree)), and each item names its file by tree path in its `location.file`.
- `ProblemItem`, the one structured per-fault item, is the protocol's: the invalid verdicts of `validate` and **`pipe-io`** (`CrateInvalidReport.errors`) carry it, and so does a **run route's** `422` refusal, in its problem's `errors`. The client refuses an invalid verdict whose items are not of that shape as `client.response_unreadable`.
- `VersionInfo.implementation_version` — the one well-known `VersionInfo` extension is typed (still optional) so capability gating reads `version().implementation_version` directly.

### The standard's recommended validate extensions are typed here

MTHDS v0.9.0 gave two validate artifacts pages of their own — [Pipe I/O Contracts](https://mthds.ai/spec/pipe-io-contracts/) (`mthds/docs/spec/pipe-io-contracts.md`) and [Input-Form Descriptor](https://mthds.ai/spec/input-form-descriptor/) (`mthds/docs/spec/input-form-descriptor.md`, with the `hints` slot's shape from [Intent Hints](https://mthds.ai/spec/intent-hints/)) — and names them in the protocol as **recommended extension fields** of the validate response, `pipe_io_contracts` and `input_form`. The protocol's base fields did not change, so they are not fields of `ValidationReport`; they ride its extension index signature, and `src/protocol/pipe_io_contracts.ts` and `src/protocol/input_form.ts` are the types a consumer narrows them by (`report.input_form as InputForm`). The modules are exact mirrors of `mthds/protocol/pipe_io_contracts.py` and `mthds/protocol/input_form.py`, so a payload parsed by one mirror types against the other; the Pipelex SDKs and the `@pipelex/mthds-form` kernel import these rather than restating the wire shape.

What the types say, in the pages' own terms:

- **`PipeIOContracts`** — `pipe_ref` → `PipeIOContract` (`inputs`: name → `PipeInputContract`, `output`: `PipeOutputContract`). An input carries `concept_ref` (multiplicity suffix stripped), the three-valued `presence` (`PresenceMarker`: `plain` | `optional` | `force`, so `!` survives), `multiplicity` (`IOMultiplicity`: `single` | `variable` | `fixed`), `item_count` and `json_schema`; an output carries `concept_ref`, its own `presence` (`OutputPresenceMarker`: `plain` | `optional` | `tolerant`, the word for `??`), `multiplicity`, `item_count`, `json_schema` and `optional`, which is `true` exactly when `presence` is not `plain`. The two sides share the member `presence` and not its values: an input is never `tolerant` and an output never `force`, and each marker type leaves the other's word out. `item_count` is **always on the wire** here, `null` off the fixed arm. Both contracts are unions discriminated on `multiplicity`, so the pages' pairing rules are the type rather than prose beside it: `item_count` is `number` exactly on the fixed arm, and because a list as a whole is never absent, a plural slot is always `presence: "plain"` on either side. The one pairing a type cannot state — a fixed count is always greater than one — stays a producer obligation. A slot declared `Concept?[]`, a list whose items may be absent (MTHDS standard `14.0.0`), carries `optional_items: true` on the variable arm. The member is **left out** of every other slot, never `false`, so a contract without it, any written before `14.0.0` included, reads as `false`: test `contract.optional_items === true`, which needs no narrowing.
- **`InputForm`** — `pipe_ref` → `PipeInputFormDescriptor`, whose `fields` list is **ordered** (authored input order — the order the contract's `inputs` map deliberately does not carry). Each field is an `InputFormField`, a recursive node discriminated on the closed `kind` union (`FieldKind`; `FIELD_KINDS` at run time: `text`, `prose`, `date`, `number`, `boolean`, `enum`, `document`, `image`, `audio`, `object`, `list` and `unknown`, `audio` joining at MTHDS standard `10.0.0`) with the per-kind slots the page defines — `datetime` on `date`, `integer`, the four bounds, `unit` and `aggregate` on `number`, `choices` and `options` on `enum`, `file_formats` on `document`, `image` and `audio`, `fields` on `object`, `item`, the fixed-arm-only `item_count` and, on a slot or an output declared `Concept?[]` only, `optional_items: true` on `list`, the text constraints on `text` / `prose` — plus the common slots (`concept_ref`, `refines`, `required`, `default_value`, `examples`, `hints`). A `list`'s `item` is an `InputFormItem`: the same node minus `name`, because an item has no authored name; a descriptor's `fields` entry is an `InputFormTopLevelField`: an `InputFormField` plus the two **required** pipe-slot facts `presence` and `gating`, which the page scopes to top-level fields only and which therefore appear on no nested shape. That layer is a union discriminated on `required`, so the page's derivations are the type rather than prose: `required` restates the marker (`required: true` pairs only with `"plain"` or `"force"`, `required: false` only with `"optional"` — the pairing `mthds-python` rejects at the parse), and the optional arm pins `gating: false`, the gating table's `Concept?` row. The one derivation a type cannot state — a variable list is required yet never gates — stays a producer obligation. Inapplicable slots are **absent**, never `null`, so every conditional slot is an optional property; `item_count` is absent off the fixed arm — the deliberate opposite of the contract.
- **Contract facts (MTHDS standard `9.2.0`).** The language authors the constraint slots and the description slots as contract facts, and a producer states each one on the node of the site that declares it: a field's on the field's node, a slot's on the top-level node, or on a plural slot's `item`. The types state each slot's own shape: `format` is the closed `ContractFormat` (the language's formats `email`, `uri`, `date-time`, `uuid`, `hostname`, `ipv4`, `ipv6`, plus `time`), `aggregate` is `sum` or `average`, `unit` is the site's effective unit carried as written, `examples` is a non-empty list of strings and numbers, and a top-level node's `description` is the slot's own when it declares one, else its concept's. An `enum` node's `choices` is the list of option values, and `options`, present only when an option carries a word, holds one closed `ChoiceOption` (`value`, and the optional `label`, `description` and `tone`) per value of `choices` in the same order. Three rules a type cannot state stay producer obligations, which the parity test checks over every captured node: lengths are non-negative integers, `options` follows `choices`, and `options` appears only when an option carries a word. The relations between facts, such as contradictory bounds, are the producer's validation of the method, never the descriptor's. The output form reuses the node, so an output's fields carry the same facts.
- **Closed shapes, open report.** Every object the two pages define is closed: an unknown member is version drift a producer must not emit and a consumer may reject. The validate *report* stays extension-open, as before. The `hints` map is the one exception, in content and not in shape — unknown keys and unknown words are carried through. `src/protocol/intent_hints.ts` names the keys and the words of each that the standard pins at `11.2.0`, with a guard per vocabulary (`isRoleWord(word)`), for a consumer reading a hint by name, and `INTENT_WORD_SITES` with `intentWordAppliesTo(word, site)` states the value classes (`text`, `number`, `image`, `document`) each `intent` word applies to, so that `webpage`, the word `11.1.0` added, applies to a document-valued site only and `scan` to an image-valued or a document-valued one. Which class a site belongs to is judged from the site itself, which is narrower than a node's kind: a `text` node carrying `format: "time"` is of no class. Nothing narrows the map against these words, so a word from a later version still type-checks as a string. `role` rides a top-level field and `part` a nested one, and neither changes a node's kind. The four pipe keys `11.2.0` added, `stage`, `task`, `focus` and `stakes` (`PIPE_HINT_KEYS`), describe a step rather than a value: they sit in a pipe's own `hints`, which rides the pipe objects of the library crate and the runner's graph, never a descriptor node, so this package types no pipe blueprint to carry them, nor the pipe's `action`; a consumer reading a pipe's hints from those sources compares its words against `STAGE_WORDS`, `TASK_WORDS`, `FOCUS_WORDS` and `STAKES_WORDS`.
- **File formats.** A `document`, `image` or `audio` node carries its site's effective `file_formats` (MTHDS standard `11.2.0`), the site's own list or else its concept's, in declared order and absent when the site has none; on a plural slot it sits on the `item`, and the output node carries its concept's list. Each kind's type admits only the tokens its site takes, so `["pdf"]` on an `image` node does not compile. `src/protocol/file_formats.ts` is the standard's token table: the tokens of each class, the media types each names (the first the one a producer writes in `mime_type`), which classes a site takes (a `document` site takes image tokens too), and `fileFormatOfMediaType`, which compares a media type on its type and subtype, ignoring case and parameters. The list has no JSON Schema keyword, so a consumer reads it from the descriptor, never from a contract's `json_schema`, and checking a file against it is the runner's work.
- **Types only.** There is no runtime validator in `protocol/`; engines own their emission gates (`pipelex` validates with the `mthds.protocol` models, `@pipelex/runtime` with its Zod schema) and are pinned to these types. The runtime values are the closed vocabularies — `FIELD_KINDS`, `CONTRACT_FORMATS`, `AGGREGATES`, `OPTION_TONES` and the hint vocabularies — the `const` tuples their unions are derived from, the `MODEL_CATEGORIES` precedent, so a renderer can guard `kind` or `tone` exhaustively at run time.

**The parity fixture.** `tests/fixtures/protocol/` holds one real payload pair of both artifacts, emitted by the reference engine and committed byte-for-byte identical in `mthds-python`, where the pydantic mirror parses it — that identity is how the two mirrors are checked against one payload. `npm run fixtures:protocol` generates a `.fixture.ts` twin per JSON — the payload as a fresh object literal declared `InputForm` / `PipeIOContracts` — which is the compile-time check: `npm run typecheck:test` fails when the fixture and the types disagree. `tests/unit/protocol/input-form-parity.test.ts` asserts each twin deep-equals its JSON and checks the cross-artifact rules the pages state (shared key set, closed vocabularies, how `presence`, `required`, `gating` and `item_count` line up between a slot's contract and its descriptor). Where the engine is known to disagree with a page, the page wins: the types follow the page, the fixture stays what the engine produced — never edited to hide the difference — and the README beside it names the ledger item that tracks each divergence. The current capture carries none: it is what `pipelex-dev generate-projection-corpus` emits over the bundles `tests/fixtures/protocol/README.md` names, in the order it names them, taken after the engine caught up to MTHDS v0.9.0, and it conforms at every site it reaches.

The capture is older than MTHDS standard `13.0.0` on one point: its output contracts state `optional` and no `presence`. The JSON keeps the engine's bytes, so the twin generator and the parity test derive the member from `optional`, and a test fails once a capture states it, which is when both derivations go (`tests/fixtures/protocol/README.md`).

### An absent value is an absence document

When a value is absent, the standard writes an **absence document** where its content would stand, a run's result included (`mthds/docs/spec/cli-io-contract.md`, "The Absence Document"). `src/protocol/absence.ts` types it, exported by `mthds/protocol` and `mthds`:

```typescript
import { isAbsenceDocument, isKnownAbsence } from "mthds/protocol";

if (isAbsenceDocument(output)) {
  console.log(output.reason);
  if (isKnownAbsence(output) && output.kind === "failed") console.log(output.problem.code);
}
```

- **`isAbsenceDocument(value)` decides alone.** An object is an absence document exactly when it holds `_absent` with the value `true`, a key no concept can declare. No other member identifies one, since a concept may declare `absent`, `kind` or `reason`.
- **The kinds can grow.** `ABSENCE_KINDS` holds those the standard defines: `declared_absent`, `skipped`, `not_provided`, `failed` and `not_attempted`, an item a batch never started because another one failed with a code that [stops the batch](./errors.md#which-failures--tolerates). A document of another kind is an absence all the same, typed `UnknownAbsence`, and its `reason` is there to show. `isKnownAbsence` tells the kinds apart, and answers `false` for a document lacking the member its kind requires.
- **`upstream` is there exactly when the kind is `skipped`, and `problem` exactly when it is `failed`.** `problem` is a problem document without its `status`. A `not_attempted` absence carries neither. To tell a person why a value is missing, show the `reason` of `firstAbsence(absence)`, which follows `upstream` from each `skipped` absence to the first one of the chain. `mthds-python` gives it as the `origin` of its absence model.
- **A member with no value is left out**, never `null`.
- **Nothing here is specific to a method's main output**, so the same types serve any place an absence is written. `Absence` is the document without `_absent`, the shape `upstream` holds.

**A list declared `X?[]` holds a gap where an item is missing**: its absence document stands in the item's slot, so the list has one entry per item and an entry's index is the item's position. `ListWithGaps<Item>` types its content, and `isAbsenceDocument` narrows each entry to a gap or a value:

```typescript
import { firstAbsence, isAbsenceDocument } from "mthds/protocol";
import type { ListWithGaps } from "mthds/protocol";

const readings = content as ListWithGaps<GroupReading>;
readings.forEach((entry, index) => {
  if (isAbsenceDocument(entry)) console.log(`${index}: ${firstAbsence(entry).reason}`);
  else use(entry);
});
```

A gap is due to a failure exactly when `firstAbsence(entry).kind` is `failed`. The CLIs change nothing in such a list: `mthds run` prints and writes it with its gaps, as the runner gave it.

### The inputs template is projected from the descriptor, not fetched

A pipe's **fill-in inputs template** — what a person at a form or an agent preparing a run fills in and hands back — used to be built server-side and fetched over HTTP (`POST /v1/build/inputs`). It is projected here instead, from the `input_form` descriptor the standard already defines, so a client holding a descriptor needs nothing further to offer a template for a method it does not have on disk. `renderInputsTemplate(descriptor, { explicit, format })` is the entry point; `projectInputsTemplate` returns the template as a value, `projectConceptComments` and `formatSlotSignature` build the io-ref notation (`Concept`, `Concept[]`, `Concept?[]`, `Concept[2]`, `Concept?`, `Concept!`) a compact TOML rendering carries above each key.

Two shapes, and the difference is what the runtime's own input shaper can take back. The **compact** shape is the light form a smart-inputs run accepts directly — a bare string for a text slot, a bare URL for a file-ish one, the content mapping for a structured one, the JSON object itself for a `native.JSON` one, which a shaper reads literally — except where a bare value is not re-shapable, which keeps the `{concept, content}` envelope because a template that does not run is not a template. Every native the descriptor states as an object keeps it too, as a rule of the reference projection the shared corpus pins: for `native.Date` the envelope is the only form that runs, while `native.Transcript`, an object in its own right, would shape bare as well and keeps the envelope by the same rule. The **explicit** shape keeps that envelope on every slot. The projection walks the *descriptor*, never a runtime content class, which is the whole difference from the reference engine's own renderer: the engine's template states what the runtime holds, this one states what the method declares. Each class of difference is declared, with worked sites, in the corpus manifest.

A list shows **one** example element, whatever count it declares, so a template's size follows the method's text and never a number written in it. A runtime that holds a fixed `Concept[N]` slot to its count refuses the template until whoever fills it in has repeated the element. The `# concept: Concept[N]` comment of the compact TOML states that count; explicit TOML and JSON do not carry it, so there it is read from the descriptor's `item_count`. A `Concept?[]` slot shows the same example as `Concept[]`, since a list of values is a valid value for it, and only its comment differs.

**The bar is byte identity with `mthds-python`**, across every kind of the closed vocabulary, both shapes and both formats — otherwise the JS/Python asymmetry that retiring the build routes removed is rebuilt one layer up. Two consequences for how this is written. The TOML is emitted by `toml_emitter.ts` rather than by `smol-toml`: a library emits no comments and may change its layout in a patch release, in one language and not the other, so the layout is stated in the few dozen lines it takes and mirrored line for line. And a number carries a `TemplateFloat` marker where it must print with its decimal point — TypeScript has one number type where Python has two, so `0.0` would otherwise print as `0` — which is also why the JSON half is written here rather than handed to `JSON.stringify`.

`tests/fixtures/protocol/inputs_template/` is the corpus that holds the two sides to it: one file per pipe, shape and format, committed identically in both repos. The rules the captured bundles do not reach are stated on their own — each TOML layout rule as bytes in `toml-emitter.test.ts`, and the forms no capture produced (an input-less pipe, a plural native object slot such as `native.Date[]`, the verdict natives the standard added at 3.0.0, an unknown format) in `inputs-template-rendering.test.ts`. Those verdict natives need no table of their own: the descriptor states `Choice` and `Rating` as `object`s, which keep their envelope through the same kind rule as any object native, and `YesNo` as a `boolean`, whose compact slot is a bare boolean. The `audio` kind of MTHDS standard `10.0.0` (`native.Audio`, or a concept refining it) is a file node like `image` and `document`: its compact slot is a bare URL and its content `{"url": …}`, while a `Transcript` or a `TranscriptSegment` is an `object`. The corpus captures it in `scaffold_recording_natives`, whose `native.Audio` slots, single and plural, sit beside a `native.Transcript` one, so the kind-coverage check holds the whole vocabulary with no kind excepted; `inputs-template-rendering.test.ts` keeps the audio slot whose concept refines `native.Audio`, which no captured bundle declares.

`mthds-agent inputs` and `mthds build inputs` on the API runner use this projection: they read the pipe's descriptor from `POST /v1/pipe-io` through `MthdsApiClient.pipeIo()` and render the template here, so `--format` and `--explicit` are honoured on the API runner as on the pipelex one, and neither command calls `POST /v1/build/inputs` any more. See [pipe-io.md](./pipe-io.md).

### Token precedence

In the constructor, an explicitly-passed `apiKey` wins over `MTHDS_API_KEY` from the environment (`options.apiKey ?? process.env.MTHDS_API_KEY`), so a wrapper — e.g. the VS Code extension's SecretStorage — can override a native env read.

### The API client *is* the API runner

There is one class, not a client wrapped by a runner. `MthdsApiClient implements Runner`:

- **`pipelex-studio`** instantiates it directly and uses its protocol subset (`execute`, `start`, `validate`, `version`).
- **The CLI** gets it via `createRunner('api')`, which wires the config-derived base URL + token, and uses the full `Runner` surface (protocol + `health`), `pipeIo`, and `runAndWait` for `mthds run pipe` and `mthds run bundle`.

## Run lifecycle lives in `@pipelex/sdk`

`mthds-js` implements the protocol's `start` (`POST /v1/start`), which hands back the authoritative `pipeline_run_id`. The **durable run-lifecycle** — polling a run by id until it reaches a terminal state — is a hosted-API extension, not part of `MTHDSProtocol`, and lives in the Pipelex runtime SDK (`@pipelex/sdk`). That keeps this package scoped to the protocol surface. The one exception is `runAndWait`, which follows the runs it starts itself through the hosted status and results routes, because the Pipelex Hosted API declines the blocking `execute` and `mthds run` must still run a method there; it is not on `MTHDSProtocol` either. See [run-lifecycle.md](./run-lifecycle.md).

## See also

- [errors.md](./errors.md) — the problem document and the classes carrying it (`mthds/errors`): how every answer is read, the codes the client raises, and client-side classification.
- [run-lifecycle.md](./run-lifecycle.md) — the `execute` / `start` run model these types back.
- [api-runner.md](./api-runner.md) — pointing the client at a hosted or self-hosted runner.
- [method-tree.md](./method-tree.md) — listing a method's files, the tree digest, file references and file entries, against the conformance corpus.
- [client-identification.md](./client-identification.md) — the `User-Agent` every request carries, the `appInfo` option, and how the two CLIs name themselves.
