# Changelog

## [v0.52.2] - 2026-12-31

### Fixed

- **The manifest's `mthds_version` and `address` patterns follow the documented grammar**: in a constraint, a patch is read only after a minor, and an address's host is read label by label. The values a manifest may hold are unchanged.

## [v0.52.1] - 2026-12-29

### Changed

- **`mthds-agent` requires pipelex 0.89.0 or later**: the pipelex floor checked for the `pipelex` and `pipelex-agent` binaries moves from `>=0.73.0` to `>=0.89.0`, the first release whose `validate bundle <folder>` judges every bundle of a method's folder, where an older one refuses a folder of several bundles without a `bundle.mthds`. With an older pipelex, a command that `mthds-agent` hands to pipelex fails with the upgrade command to run, `uv tool install --upgrade "pipelex>=0.89.0"`, or upgrades it first under `--auto-install`.

## [v0.52.0] - 2026-12-28

### Added

- **Lists whose items may be absent, `X?[]`**: `mthds/protocol`, and `mthds` with it, types a list in which each missing item is an absence document in its own slot, as `ListWithGaps<Item>`, whose entries `isAbsenceDocument` narrows to a gap or a value. `firstAbsence(absence)` follows a chain of absences to the first one, whose `reason` is the one to show.
- **`optional_items` on contracts and form descriptors**: `PipeInputContract`, `PipeOutputContract` and `ListFieldNode` gain the optional member `optional_items`, whose only value is `true`, present exactly for a slot declared `X?[]`. A contract or a descriptor without it, such as any written before, reads as `false` and still type-checks. The compact TOML inputs template signs such a slot `# concept: legal.Clause?[]`.
- **The absence kind `not_attempted`**: `ABSENCE_KINDS` and `isKnownAbsence` know the kind of an item that a batch never started, typed `NotAttemptedAbsence`, which carries neither `problem` nor `upstream`. An exhaustive `switch` over `AbsenceKind` has one more case.
- **Which error codes stop a batch**: `isBatchStoppingCode(code, extensionEntries?)`, exported by `mthds/errors`, `mthds/protocol` and `mthds`, says whether a batch starts no other item once one failed with that code, as with a spent quota. It answers for core codes and for an extension registry's, as `isTolerableCode` does, and only for a tolerable code.

### Changed

- **MTHDS standard `14.0.0` (Breaking)**: the package implements it, so a manifest requiring `>=14.0.0` is accepted, and `package init` writes that floor. A manifest whose `mthds_version` is capped below it, such as `^13.0.0`, `13.*` or `>=13.0.0, <14.0.0`, is no longer satisfied, so its method is skipped by `install`, `publish` and `share`. Open it to a floor such as `>=13.0.0`.
- **The core error registry follows the standard `14.0.0`**: every `RegistryEntry` states the boolean `stops_batch` (Breaking for code that builds one), and the values of the `site` of `method.optional_unhandled` are described for `X?[]` too.
- **The default readings read `X?[]`**: `defaultReadings` and `mthds readings` read an input or an output declared `X?[]` as they read `X[]`, where they took it for a concept they could not read.

### Fixed

- **A presence marker after brackets is no longer read**: `defaultReadings` and `mthds readings` read `X[]?`, `X[]!` or `X[3]??` as the list without its marker, though the standard refuses such a declaration. They now take it for a concept they cannot read, as they do `X?[3]`, and an input declared so gets the `invalid-concept-ref` diagnostic.

## [v0.51.0] - 2026-12-28

### Added

- **The absence document**: `mthds/protocol`, and `mthds` with it, types what the standard writes where an absent value's content would stand, such as the result of a run whose output is absent. `isAbsenceDocument(value)` says whether a decoded JSON value is one, which its `_absent: true` alone decides, and `isKnownAbsence(absence)` narrows it to one of the kinds of `ABSENCE_KINDS`: `declared_absent`, `skipped`, which carries the `upstream` absence, `not_provided`, and `failed`, which carries the `problem` that was tolerated. A document of a kind this version does not know still reads as an absence, with its `reason`.
- **Which error codes `??` tolerates**: `isTolerableCode(code, extensionEntries?)`, exported by `mthds/errors`, `mthds/protocol` and `mthds`, says whether a pipe whose output is declared `??` turns a failure with that code into an absence. It answers for core codes, and for an extension registry's when given that registry's entries. A code that no registry declares, or whose entry does not say, is not tolerable.

### Changed

- **An output contract states its presence marker (Breaking)**: `PipeOutputContract` gains the required member `presence`, an `OutputPresenceMarker`: `plain`, `optional` or `tolerant`, the word for `??`. `optional` stays, and is `true` exactly when `presence` is not `plain`, which the type enforces. `PresenceMarker` remains the marker of an input, which is never `tolerant`, as an output is never `force`. Code that builds an output contract has to state the member.
- **A manifest's `main_pipe` must be listed under `[exports]` (Breaking)**: `mthds install`, `publish` and `share`, `mthds package list` and `validate`, and their `mthds-agent` twins refuse a manifest whose `main_pipe` no domain under `[exports]` lists, as the standard now requires and as a run already did. To repair a manifest, add the pipe to the `pipes` of the domain that defines it. `mthds-agent package init --main-pipe` takes the pipe with its domain, as in `legal.review_nda`, and then lists it; given a bare code it still writes the code alone, which is refused until you list the pipe.
- **MTHDS standard `13.0.0` (Breaking)**: the package implements it, so a manifest requiring `>=13.0.0` is accepted, and `package init` writes that floor. A manifest whose `mthds_version` is capped below it, such as `^12.0.0`, `12.*` or `>=12.0.0, <13.0.0`, is no longer satisfied, so its method is skipped by `install`, `publish` and `share`. Open it to a floor such as `>=12.0.0`.
- **The core error registry follows the standard `13.0.0`**: every `RegistryEntry` states the boolean `tolerable` (Breaking for code that builds one), the `site` of `method.optional_unhandled` gains `batch_result`, and several titles, steps and descriptions are reworded.
- **The `.gitignore` matcher is an independent implementation**: the code that matches `.gitignore` files and `[package] exclude` patterns is now written from git's documentation and measured answers, in place of a translation of git's own source. It gives the same answers, except for a file or directory whose name is not UTF-8: such a name is now matched as its decoded text, so a pattern counting its bytes, such as `caf?.md`, may no longer exclude it, which refuses the tree with `invalid_tree_path`, or may exclude it where it did not.

### Fixed

- **The default readings read an output declared `??`**: `defaultReadings` and `mthds readings` took `Text??` for a concept they could not read, and gave the value no concept and its pipe another stage, task and focus than the same output without the marker.
- **A domain whose name only begins like a reserved one**: `mthds install`, `publish` and `share` skipped a package exporting a domain such as `native_ads` or `pipelex_demo`, though `package validate` accepted it. The reserved names are `native`, `mthds` and `pipelex` as the first segment of a domain, and nothing else.
- **Time to match a pattern repeating `**/`**: listing a method tree no longer takes a time that multiplies with each `**/` of a `.gitignore` line or an `exclude` pattern. It now grows at most with the pattern's length times the path's.

## [v0.50.0] - 2026-12-27

### Changed

- **Secret files left out of the method sent to the API runner (Breaking)**: `mthds run pipe`, `run bundle`, `validate pipe`, `build inputs pipe` and the validation step of `install`, and `mthds-agent validate bundle`, `validate pipe`, `inputs bundle`, `inputs pipe` and `run start`, no longer send a file that looks like a secret, such as a `.key` file, `credentials.json` or a file holding a well-known key format. Each one is named on stderr with the reason, in a warning or, when an `mthds-agent` command fails, in the problem's new `withheld_files` member, and a step that reads it finds it missing.
- **A bundle or a manifest holding a key is refused (Breaking)**: on the same commands, a `.mthds` file, inline `--content` or a root `METHODS.toml` holding a well-known key format is a `client.argument_invalid` whose reason is `secret_in_method`, and nothing is sent.

### Fixed

- **Time to read a method holding many conditions**: `defaultReadings` and `mthds readings` no longer take a time that grows with the square of the number of conditions in the method. The readings are the same.

## [v0.49.0] - 2026-12-25

### Changed

- **An inputs template shows one example element for a `Concept[N]` slot (Breaking)**: `projectInputsTemplate` and `renderInputsTemplate` wrote the element N times, and now write it once, as they do for `Concept[]`, so a template is short whatever count a slot declares. Whoever fills the template in repeats the element, since a run takes exactly N. The `# concept: Concept[N]` comment of the compact TOML states that count, and for the other renderings it is the descriptor's `item_count`.

### Removed

- **`collectAllExportedPipes()` helper**: the function that listed every pipe name of a manifest's `[exports]` tree is gone. Nothing has called it since the rule that a `main_pipe` be listed there was dropped, and no entry point of the package exported it.

## [v0.48.1] - 2026-12-18

### Fixed

- **Documentation of the default pipe of `POST /v1/pipe-io`**: the types and docs of `pipeIo()` and `CLI.md` now state the rule the runner applies when no pipe is named: the manifest's `main_pipe`, in a domain exporting it, or, only in a method with no manifest, the one `main_pipe` its bundles declare. The `--pipe` help of `mthds-agent inputs` now gives the default as the bundle's `main_pipe` or the method's entry pipe. The docs also name the code of each refusal: a manifest's `main_pipe` that gives no single pipe is refused as `method.package_invalid`, `method.pipe_unresolved` or `method.ref_ambiguous`, which are outside `PIPE_SELECTION_CODES`.
- **A manifest's `main_pipe` split between a signature and its definition**: when the one domain exporting the pipe holds its signature in one bundle and its definition in another, `defaultReadings`, `resolveManifestMainPipe` and `mthds readings` now give it as the main pipe, and the readings start from the definition, as a run does, where there was no main pipe and an `ambiguous-main-pipe` error. A manifest's `main_pipe` is now ambiguous only when several exporting domains define it: two definitions in one domain give one main pipe, the first being read with a `duplicate-pipe` warning.

## [v0.48.0] - 2026-12-18

### Added

- **The declared order of a condition's outcomes**: `mthds/readings`, and `mthds` with it, exports `outcomeOrderReader(content)`, which takes a bundle's text and returns a function putting a pipe's outcome keys in the order the method declares them, where a parsed JavaScript object lists the keys that read as integers first. It is the order `defaultReadings` names its outcome sites by.

### Fixed

- **Outcome groups named by the first declared key in every TOML spelling**: `defaultReadings` now reads the declared order of integer outcome keys from any spelling of the `outcomes` table, such as a section per outcome (`[pipe.route.outcomes.9]`), dotted keys (`outcomes.9 = "…"`) or a quoted table name, where it took the smallest integer first and so gave the site of a group written `9` then `1` the path `outcome_1` instead of `outcome_9`.

## [v0.47.0] - 2026-12-18

### Fixed

- **Default readings decide a never-run pipe on the pipe references**: a pipe the main pipe never runs is now one that no chain of pipe references leads to from it, so a pipe the main pipe runs that the walk did not reach before the cap on depth or on sites stopped it has no reading, where it read as a method of its own, and the `readings-truncated` warning names those pipes and gives their count. The pipes the main pipe never runs are still read on their own.
- **A bundle's `main_pipe` gives the main pipe as a run takes it (Breaking)**: in a method with no manifest and no `mainPipe` named, several bundles declaring a `main_pipe`, even the same pipe, now give no main pipe and an `ambiguous-main-pipe` error, every pipe reading as its own, where the first bundle's `main_pipe` won silently. The one bundle declaring a `main_pipe` names a pipe of its own domain: a code its domain does not define, or a `main_pipe` that is not a bare pipe code, gives no main pipe and an `unresolved-pipe-ref` error, where it was read from another domain's pipe of that code.
- **Outcome keys read in one pass over a bundle**: reading the declarations of a bundle with many conditions whose outcome keys read as numbers, such as `"1"`, scanned the bundle's whole text once per condition, so a bundle of half a megabyte took seconds; each bundle's pipe sections are now indexed once.

## [v0.46.0] - 2026-12-18

### Added

- **The main pipe a manifest names**: `defaultReadings` takes the method's `METHODS.toml` text as `manifest` and reads from its `main_pipe` resolved as a runner resolves it, through the domains whose `[exports.<domain>] pipes` list it, and `mthds/readings` exports `resolveManifestMainPipe(manifestToml, bundles)`, which gives `{ mainPipe, diagnostics }` alone. A code that two domains define and one exports reads from the exported pipe instead of as `ambiguous-main-pipe`, and `mthds readings` reads a tree's manifest this way.

### Changed

- **No main pipe where a run would have none (Breaking)**: `defaultReadings` accepts `mainPipe: null`, which names no main pipe, so there are no sites and no inputs and every pipe reads as its own. A manifest that declares no `main_pipe`, cannot be read, or names one that no domain exports (`main-pipe-not-exported`), that no exporting domain defines (`unresolved-pipe-ref`) or that several bundles define (`ambiguous-main-pipe`) now gives no main pipe with a diagnostic, where `mthds readings` fell back to a bundle's `main_pipe` or to any domain holding the code.

### Fixed

- **Default readings stay bounded**: the walks of one `defaultReadings` call add at most `READINGS_MAX_SITES` sites (`2000`), counting the pipes the main pipe never runs, each now read alone, and go no deeper than `READINGS_MAX_DEPTH` levels (`200`), stopping with a `readings-truncated` warning that names the cap and how many sites were kept; the `maxSites` option sets another cap on sites. A method that reuses pipes could name an exponential tree, and a chain of nested pipes a few hundred deep overflowed the call stack.
- **Default readings in linear time**: the subject's thread, the values reaching a deliverable or gathered into the main output, and each batch read as one step are now computed in one pass each, with unchanged output, so a 14-level doubling method read without a cap takes about a quarter of a second where it took twenty.
- **Parse diagnostics carry no source text**: a `toml-parse-error` diagnostic, and an `invalid-manifest` one, give the parser's one-line summary with the line and column, where the bundle's diagnostic copied the faulty line and its neighbours, prompt text included.

## [v0.45.0] - 2026-12-18

### Added

- **Default readings, `defaultReadings` and `mthds readings`**: the new `mthds/readings` export, also re-exported by `mthds`, computes a method's default readings from its `.mthds` bundles as standard `13.0.0` defines them: each site's and pipe's stage, task, focus and stakes, each method input's role, each value's standing and the subject's thread, every reading stated by a hint or derived by a named rule of the standard, with the rule tables, site paths and value addresses described in `docs/readings.md`. `mthds readings [path] [--main-pipe <ref>]` prints them as JSON for a method directory or a `.mthds` file.

### Fixed

- **`smol-toml` requires `^1.9.1`**: the runtime dependency that parses `METHODS.toml`, including a remote dependency's manifest, now requires `^1.9.1` instead of `^1.6.0`, so an install can no longer keep an older parser that a malformed manifest could stall.
- **Locked dependency versions**: the lockfiles now resolve `axios`, `follow-redirects`, `form-data`, `zod`, `cross-spawn`, `js-yaml`, `postcss`, `source-map-js`, `brace-expansion`, `minimatch`, `vite`, `esbuild` and `vitest` to patched releases within the declared ranges, and the development dependencies `vitest` and `@vitest/coverage-v8` now require `^4.1.12`.

## [v0.44.0] - 2026-12-14

### Changed

- **Standard version `12.0.0` and the core error registry `12.0.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves from `11.2.0` to `12.0.0`, so `mthds package init` writes `mthds_version = ">=12.0.0"`, the standard's own complete manifest example, which now carries that floor, validates, and a manifest capped below it, such as an exact `11.2.0`, `~11.2.0`, `^11.0.0`, `11.*` or `>=11.2.0, <12.0.0`, is no longer satisfied and the installer skips its method, while `>=11.2.0` still is. The native set is still the one pinned at `10.0.0`, and the rules `12.0.0` adds on a PipeCompose construct that reads an optional input are the runner's to enforce. The package vendors the registry of the `v12.0.0` release, and `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `12.0.0`.
- **`method.optional_unhandled` names a construct field (Breaking)**: its `site` parameter gains `construct_field`, which a runner reports when a `from` path of a PipeCompose construct reads an optional input into a required field or under `list_to_dict_keyed_by`. Code that matches exhaustively on the site must add a `construct_field` arm. The code's next-step sentences now name every remedy: guarding the input where it is used, declaring the receiving side optional, or making the input itself no longer optional.

## [v0.43.0] - 2026-12-10

### Changed

- **Default base URL is a local runner (Breaking)**: when no option, no `MTHDS_BASE_URL` and no `base-url` in `~/.mthds/config` sets one, `MthdsApiClient`, `DEFAULT_API_BASE_URL` and the `mthds` CLI's API runner now use `http://localhost:8081`, a local `pipelex-api` runner on its default port, where they used `https://api.pipelex.com`. The hosted API is no longer the default target, and a key is never sent to the default: a client or API runner with an API key and no base URL set is refused with `client.not_configured` naming `base_url` (`mthds runner setup api` and `mthds-agent runner setup api` refuse to save such a setup and `mthds-agent doctor` reports it as an error). A caller that relied on the implicit hosted default must now name `https://api.pipelex.com`: an SDK caller (`MthdsApiClient`) through `baseUrl` or `MTHDS_BASE_URL`, a user of the `mthds` and `mthds-agent` CLIs through `MTHDS_BASE_URL` or `mthds config set base-url`.

### Fixed

- **`mthds-agent runner setup api` answers once (Breaking)**: with `--base-url` it printed two JSON documents on stdout, one per setting; it now answers with one `{"success": true, "config": [...]}` holding the `base-url` and `api-key` entries as `config list` shows them, the key masked.

## [v0.42.0] - 2026-12-10

### Added

- **The pipe hint words (Breaking)**: `HINT_KEYS` gains the four keys MTHDS standard `11.2.0` defines for a pipe's own `hints`, `stage`, `task`, `focus` and `stakes`, listed apart as `PIPE_HINT_KEYS` beside the value keys `VALUE_HINT_KEYS` (`intent`, `role`, `part`), with their words in `STAGE_WORDS`, `TASK_WORDS` (`extraction`, `classification`, `scoring`, `comparison`, `decision`, `summarization`, `writing`, `translation`, `transformation`, `consolidation`, `planning`, `verification`, `ranking`, `calculation`, `inspection`), `FOCUS_WORDS` and `STAKES_WORDS` and a guard for each (`isPipeHintKey`, `isValueHintKey`, `isStageWord`, `isTaskWord`, `isFocusWord`, `isStakesWord`), so a drawing of a method can read what part each step plays. Code that switches exhaustively over `HintKey` must add the four arms.
- **`file_formats` on the file nodes**: a `document`, `image` or `audio` node of the input-form and output-form descriptors may carry the site's effective `file_formats`, the formats a file there may be, in declared order and absent when the site has none, typed so that an `image` node holds image tokens, an `audio` node audio tokens and a `document` node document or image tokens; the output node carries its concept's list, so a consumer can tell that a step writes a Word document before any run.
- **The file-format token table**: `mthds/protocol` exports the standard's tokens (`FILE_FORMATS`, and `DOCUMENT_FILE_FORMATS`, `IMAGE_FILE_FORMATS`, `AUDIO_FILE_FORMATS`), the media types each names (`FILE_FORMAT_MEDIA_TYPES`, the one a producer writes first), the class of each token (`FILE_FORMAT_CLASSES`) and the classes each kind of site takes (`FILE_CLASS_TAKES`), with `isFileFormat`, `fileClassTakesFormat(token, fileClass)` and `fileFormatOfMediaType(mediaType)`, which compares a media type on its type and subtype, ignoring case and parameters, and names no format for `UNKNOWN_MEDIA_TYPE` (`application/octet-stream`) or a codec such as `audio/opus`.

### Changed

- **Standard version `11.2.0` and the core error registry `11.2.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves from `11.1.0` to `11.2.0`, so `mthds package init` writes `mthds_version = ">=11.2.0"` and a manifest capped below it, such as an exact `11.1.0`, `~11.1.0` or `>=11.0.0, <11.2.0`, is no longer satisfied and the installer skips its method, while `^11.0.0` and `>=11.1.0` still are. The vendored registry's `method.hint_invalid` gains the reasons `unknown_stage`, `inapplicable_stage`, `unknown_task`, `inapplicable_task`, `unknown_focus`, `inapplicable_focus`, `unknown_stakes` and `inapplicable_stakes`, and the meanings of `input.invalid`, `pipe.output_invalid` and `method.contract_fact_invalid` cover a file in none of its site's formats; `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `11.2.0`.

## [v0.41.0] - 2026-12-09

### Added

- **`MthdsApiClient.runAndWait`**: runs a method and waits for its result on any runner, returning what `execute` returns. On the Pipelex Hosted API (a `/v1/version` naming `pipelex-hosted`) it starts the run with `POST /v1/start`, calls `onStarted` with its id, follows `GET /v1/runs/{id}/status` until the run ends and reads `GET /v1/runs/{id}/results` into `pipe_output`; on any other runner it calls the blocking `execute`, and starts and follows the run instead when that runner declines `execute` with a `501` `runtime.unsupported` naming `synchronous execution`. A read of the followed run that fails with a fault that may pass, such as a rate limit or a `503`, is read again at the pace its `Retry-After` asks for, for up to two minutes. A followed run that ends without a result throws the new `RunFailedError`, exported from `mthds` and `mthds/errors`, carrying the run's own problem, and every other failure after the start throws `client.follow_failed` naming the run, with the original error as its cause; a used-up quota (`account.quota_exhausted`) is not waited out.

### Changed

- **`mthds run pipe` and `mthds run bundle` on the API runner start and follow a hosted run**: on the Pipelex Hosted API, which declines the blocking `POST /v1/execute`, both commands now start the run, print `Run <id> started.` once the start is acknowledged, wait for it to end and print its output as before, where they exited 1; on any other runner they keep the blocking execute. A run that fails, is cancelled, terminated or times out exits 1 with the run's own problem; a wait that gives up, after 20 minutes or two minutes of failing reads, or a completed run whose output cannot be read, exits 1 with `client.follow_failed` naming the run and where to read it, its spinner stopping with `Stopped waiting for run <id>.` rather than `Run failed.`.

### Fixed

- **`mthds run` on the API runner ends as cancelled when it is interrupted while it waits**: behind its spinner, Ctrl-C ended the CLI with status 0, recorded as a success, and SIGTERM left it running, the spinner printing "Canceled"; while it waits for the run, Ctrl-C (or Escape, which the spinner also treats as cancelling) now exits with status 130 and SIGTERM with 143, both recorded as cancelled, and a hosted run being followed keeps going on the runtime under the id the CLI printed. Nothing else listens for SIGTERM, so every other command, `mthds-agent`'s included, still dies of it as Node does.

## [v0.40.0] - 2026-12-08

### Added

- **The `webpage` intent word**: `INTENT_WORDS` gains `webpage`, which MTHDS standard `11.1.0` defines for a document-valued site whose value is a page on the web, given by its address, so a consumer can ask for the address first rather than for an upload. Code that switches exhaustively over `IntentWord` must add a `webpage` arm.
- **The sites each intent word applies to**: `mthds/protocol` exports `INTENT_WORD_SITES`, the value classes (`INTENT_SITE_CLASSES`: `text`, `number`, `image`, `document`) each `intent` word applies to, and `intentWordAppliesTo(word, site)`, so a consumer can tell an applicable word from one it ignores: `webpage` applies to a document-valued site only, `scan` to an image-valued or a document-valued one.

### Changed

- **Standard version `11.1.0` and the core error registry `11.1.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves from `10.0.0` to `11.1.0`, so `mthds package init` writes `mthds_version = ">=11.1.0"`, the standard's own complete manifest example, which now carries that floor, validates, and a manifest capped below it is not satisfied, so one that `10.0.0` satisfied, such as an exact `10.0.0`, `^10.0.0`, `10.*` or `>=10.0.0, <11.0.0`, no longer is and the installer skips its method, while `>=10.0.0` still is. The native set is still the one pinned at `10.0.0`, and the rules `11.0.0` added on a contract fact's `pattern` and a PipeExtract's `page_views_dpi` are the runner's to enforce. The package vendors the registry of the `v11.1.0` release, whose codes are those of `10.0.0`, and `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `11.1.0`.

## [v0.39.0] - 2026-12-04

### Added

- **The `audio` field kind (Breaking)**: the input-form and output-form descriptor types follow MTHDS standard `10.0.0`, where an `Audio`, or a concept refining it, is a node of `kind: "audio"` (`AudioFieldNode`, listed by `FIELD_KINDS` between `image` and `object`), and a `Transcript` or a `TranscriptSegment` is an `object`. The inputs template fills an audio input with its URL, as it does an image or a document: a bare `https://mock.invalid/url` in the compact shape and `{"url": …}` in the explicit one. Code that switches exhaustively over `FieldKind` must add an `audio` arm.
- **The `transcription` and `speech_gen` model categories (Breaking)**: `MTHDS_PROTOCOL_VERSION` moves to `2.1.0`, whose `MODEL_CATEGORIES` add `transcription` (the models `PipeTranscribe` names) and `speech_gen` (those `PipeSpeechGen` names), so `mthds-agent models --type` and `MthdsApiClient.models()` accept both. Code that switches exhaustively over `ModelCategory` must add the two arms.
- **The audio error codes of the `10.0.0` registry**: `ERROR_CODES` gains `MODEL_SPEAKER_MISSING` (`model.speaker_missing`, whose parameters are the `model` and the position of the first `segment` left without a speaker) and `PIPE_PROMPT_TOO_LONG` (`pipe.prompt_too_long`, whose parameters are the `pipe`, the `part`, today only `speech_text`, and the `limit` and `size` in characters), each with its entry in `CORE_REGISTRY` and its parameters in `ProblemParamsByCode`.

### Changed

- **Standard version `10.0.0` and the core error registry `10.0.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves from `9.2.0` to `10.0.0`, so `mthds package init` writes `mthds_version = ">=10.0.0"`, the standard's own complete manifest example, which now carries that floor, validates, and a manifest capped below it, such as an exact `9.2.0`, `~9.2.0`, `^9.0.0`, `9.*` or `>=9.0.0, <10.0.0`, is no longer satisfied and the installer skips its method, while `>=9.2.0` still is. The native set `10.0.0` selects adds `native.Audio`, `native.Transcript` and `native.TranscriptSegment`, which the package meets only through the descriptors. The package vendors the registry of the standard's `10.0.0` content, and `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `10.0.0`.
- **`input.too_large` states its `unit` (Breaking)**: the code's parameters gain the required `unit` (`bytes`, `cells` or `seconds`), what `size` and `limit` count, and its sentences name it, so a client tells a file too heavy from a recording too long; code building an `input.too_large` problem must give it.
- **`pipe.prompt_empty` reports an empty speech text**: its `part` gains `speech_text`, which a `PipeSpeechGen` whose `text` renders empty reports.

## [v0.38.0] - 2026-11-28

### Added

- **`unit` and `aggregate` on a `number` node**: the input-form and output-form descriptor types carry the facts MTHDS `9.2.0` authors on a number: `NumberFieldNode.unit`, the site's effective unit, carried as written, and `aggregate` (`Aggregate`: `sum` or `average`, listed at run time by `AGGREGATES`).
- **Choice options on an `enum` node**: `EnumFieldNode.options` lists one `ChoiceOption` per value of `choices`, in the same order, with its optional `label`, `description` and `tone` (`OptionTone`: `positive`, `caution`, `negative`, `neutral`, listed by `OPTION_TONES`), and is present only when at least one option carries a word.
- **The intent-hint vocabularies of `9.2.0`**: `mthds/protocol` exports `HINT_KEYS`, `INTENT_WORDS` (with `code`, `identifier`, `question`, `photo`, `screenshot` and `scan`), `ROLE_WORDS` and `PART_WORDS`, their types and a guard for each (`isRoleWord`, …), for a consumer reading a hint by name; a `hints` map is still a plain string map, unknown words included.
- **`result_line` and `examples` in a manifest**: `[package] result_line` and `examples` are accepted wherever a `METHODS.toml` is read and written back as written, and `mthds package list`, `package validate` and their `mthds-agent` twins show them. A `result_line` or a non-empty `examples` without `main_pipe`, and an empty or blank `result_line`, refuse the manifest, and `mthds-agent package validate` then answers `method.package_invalid` with the format's reason (`result_line_without_main_pipe`, `examples_without_main_pipe` or `result_line_invalid`, carried by `ManifestValidationError.reason`); parsing the template and checking the example files are left to the runtime.

### Changed

- **Standard version `9.2.0` and the core error registry `9.2.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves to `9.2.0`, so `mthds package init` writes `mthds_version = ">=9.2.0"` and a manifest capped below it, such as an exact `9.0.0`, `~9.0.0`, `~9.1.0` or `>=9.0.0, <9.2.0`, is no longer satisfied and the installer skips its method, while `>=9.0.0` and `^9.0.0` still are. The package vendors the registry of the standard's `v9.2.0` release, and `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `9.2.0`: it adds `method.contract_fact_invalid` (parameters `fact`, `field_path` and a `reason` among `inapplicable`, `not_value_slot`, `malformed`, `contradictory`, `value_breaks_contract` and `duplicate_option`) and the warning `method.choice_option_dubious` (`field_path`, and a `reason` of `empty_value` or `duplicate_value`), and gives `method.hint_invalid`'s `reason` the values `unknown_role`, `inapplicable_role`, `unknown_part`, `inapplicable_part` and `duplicate_part`. The protocol stays at `2.0.1`.
- **Descriptor contract-fact slots are typed (Breaking)**: a text node's `format` is the closed `ContractFormat` (`email`, `uri`, `date-time`, `uuid`, `hostname`, `ipv4`, `ipv6` and `time`, listed by `CONTRACT_FORMATS`) where it was any string, `examples` is a non-empty list of strings and numbers where it was `unknown[]`, and an `enum` node's `choices` is `string[]` where it was `unknown[]`, so code building a descriptor with another format, an empty or boolean example or a non-string choice no longer compiles.

### Fixed

- **A manifest without `[exports]`, or whose `main_pipe` no export lists**: `mthds install`, `publish` and `share` no longer skip such a method, since the manifest format makes `[exports]` optional and exports the main pipe whether or not `[exports]` lists it; an `[exports]` section that is present is still checked.

## [v0.37.0] - 2026-11-25

### Changed

- **Standard version `9.0.0` and the core error registry `9.0.0` (Breaking)**: the package follows the standard's `v9.0.0` release, which carries `v8.2.0` with it: `MTHDS_STANDARD_VERSION` moves to `9.0.0`, so `mthds package init` writes `mthds_version = ">=9.0.0"`, the standard's own complete manifest example now validates, and a manifest capped below `9.0.0`, such as `^8.0.0`, `8.*`, `~8.2.0`, an exact `8.2.0` or `>=8.0.0, <9.0.0`, is no longer satisfied and the installer skips its method. In the native set pinned at `9.0.0`, `native.Text`, `native.Html` and `native.JSON` may carry a stored value at `url` with its `size`, `mime_type` and `preview` in place of the inline `text`, `inner_html` or `json_obj`; the package models none of them, and the inline placeholder an inputs template writes stays compliant. The package vendors the registry the standard publishes with its `v9.0.0` release, and `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `9.0.0`: no code, title, domain, retry verdict, step kind or parameter changes, and the protocol stays at `2.0.1`.
- **A `native.JSON` slot's compact inputs template (Breaking)**: the compact template of a `native.JSON` slot, or of a concept refining it, is now the JSON object itself, `{}` to fill in, instead of `{"concept": …, "content": {"json_obj": {}}}`, matching the reference engine, which reads a bare object at a `JSON` input literally; a plural `JSON[]` slot is a list of such objects, and the explicit template is unchanged.

### Security

- **The pipelex runner's pipe code and model reference**: `PipelexRunner.execute` refuses a `pipe_code` that is not a pipe reference of the standard's grammar, a snake_case pipe code (`[a-z][a-z0-9_]*`) optionally behind a domain path (`legal.contracts.answer`) and a package alias (`alias->domain.pipe_code`), with `client.argument_invalid` naming `pipe_code` before it starts pipelex, so a code such as `-L /elsewhere` can no longer pass as an option of `pipelex run pipe`; the code and `checkModel`'s reference now reach `pipelex run pipe` and `pipelex-agent check-model` last, behind `--`.
- **`mthds share` on Windows**: the share URLs open with `explorer.exe` instead of `cmd /c start`, which cut the Reddit and LinkedIn URLs at their first `&` and ran the rest as commands, so each URL reaches the browser whole.

## [v0.36.0] - 2026-11-06

### Added

- **`categories` in a manifest**: `[package] categories`, the key the standard adds in `8.1.0`, is accepted wherever a `METHODS.toml` is read, so a package declaring it validates, installs and publishes, where `mthds package validate` and `mthds-agent package validate` refused it as an unknown key. Each entry must be a lowercase slug matching `^[a-z0-9]+(-[a-z0-9]+)*$`, and a manifest holding one that does not is refused, while a repeated entry, a value the CLI does not know and an empty array are accepted and carried as written. `mthds package list` and `mthds package validate` show the categories, and `mthds-agent package list` and `package validate` answer them in the manifest's JSON.

### Changed

- **Standard version `8.1.0` and the core error registry `8.1.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves to `8.1.0`, so `mthds package init` writes `mthds_version = ">=8.1.0"` and a manifest capped below it, such as an exact `8.0.1`, `<=8.0.1`, `~8.0.0` or `>=8.0.0, <8.1.0`, is no longer satisfied and the installer skips its method, while `>=8.0.0`, `^8.0.0` and `8.*` still are. The package vendors the registry the standard publishes with its `v8.1.0` release, and `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `8.1.0`: no code, wording, domain, retry verdict, step kind or parameter changes, and the protocol stays at `2.0.1`.

### Fixed

- **`exclude` in `mthds-agent package` answers**: `mthds-agent package list` and `package validate` now answer `[package] exclude` in the manifest's JSON, which they left out.
- **The README's sample manifest**: its `name` is now `your_method`, since the `your-method` it showed is not a valid method name.

## [v0.35.0] - 2026-11-06

### Security

- **`config get`, `config list` and `config set` mask the API key (Breaking)**: `mthds-agent config get api-key`, `config list` and `config set api-key`, and `runner setup api`, which answered `MTHDS_API_KEY` whole, now answer it masked, never more than a quarter of its characters, such as `plx_sk_a1b2c…9f3e`, or `…` alone for a key shorter than sixteen characters, with `"masked": true` beside it; `mthds config set api-key` no longer prints the key it saved, and `mthds config get`, `config list`, `runner status` and `runner setup api` show it by the same rule instead of its first four characters and a star for every other one. No command prints the raw key: read it from `MTHDS_API_KEY` or `~/.mthds/config`. A base URL holding an `@`, where credentials would stand, is shown with everything before its last `@` replaced by `…`, such as `…@example.com`, wherever either CLI shows it, `mthds-agent doctor` included, or quotes it in a refusal, and in the refusal `MthdsApiClient` raises for such a URL.

## [v0.34.0] - 2026-10-29

### Changed

- **Standard version `8.0.1`, protocol version `2.0.1` and the core error registry `8.0.1` (Breaking)**: `MTHDS_STANDARD_VERSION` moves to `8.0.1` and `MTHDS_PROTOCOL_VERSION` to `2.0.1`, so `mthds package init` writes `mthds_version = ">=8.0.1"` and a manifest capped at `8.0.0`, such as an exact `8.0.0` or `<=8.0.0`, is no longer satisfied and the installer skips its method, while `>=8.0.0`, `^8.0.0` and `~8.0.0` still are; the protocol's `2.0.1` only clarifies the order of a files map's checks, which `readFileEntryMap` already follows. The package vendors the registry the standard publishes with its `v8.0.1` release, whose titles and `other` steps for the codes a run can raise are written for someone following a run of a method they did not write, so `CORE_REGISTRY` and every problem `buildProblem` or `problemError` builds for such a code carry the new wording, such as "A step's result does not have the structure the method declares" for `pipe.output_invalid` where it read "A pipe's output does not fit its concept". `MTHDS_ERROR_REGISTRY_VERSION` and `MTHDS_ERROR_REGISTRY_TARGET_VERSION` are `8.0.1`, and no code, domain, retry verdict, step kind or parameter changes.
- **Method events follow the endpoint override**: a loopback `PIPELEX_USAGE_STATS_ENDPOINT` now sends `method_install` and `method_publish` to the server it names instead of PostHog, as it does the usage statistics, and any other value turns them off, so an environment that points the override at a test server keeps every event the CLIs send on the machine.

## [v0.33.0] - 2026-10-18

### Added

- **The core error registry, vendored and typed**: the package vendors the MTHDS core error registry `8.0.0`, the snapshot the standard publishes with its `v8.0.0` release, and generates its types from it, so every entry point (`mthds`, `mthds/protocol` and the client-safe `mthds/errors`) exports the problem document's types (`Problem`, `ProblemItem`, `SuggestedFix`, `FixOp`), `ERROR_CODES`, `CORE_REGISTRY`, `ProblemParamsByCode`, the readers that turn an unknown `domain`, `retry`, step kind or fix safety into a value of the protocol's closed lists, `buildProblem`, the Markdown and plain-line renderings, and `ProblemError`. `make vendor-error-registry REF=<commit>` or `RELEASE=<version>` moves it to another registry.
- **`--error-format` on every `mthds-agent` command**: every command, and the program before it, accepts `--error-format markdown|json`, as the CLI I/O contract asks of a CLI that runs a method, the last one written winning when it is given more than once. On the pipelex runner the option is moved after the command forwarded to `pipelex-agent`, the one place `pipelex-agent` accepts it, and dropped for `inputs`, whose failures `pipelex-agent` writes as JSON; `plxt fmt` and `plxt lint` never forward it to `plxt`, which takes no such option, while everything from `--` on is forwarded as written.
- **Sending a method's tree by hash**: when a tree's inline map, measured as its JSON in UTF-8, weighs more than 256 KiB or the runner's announced `max_inline_bytes`, and the runner's handshake declares a blob store, `MthdsApiClient` asks `POST /v1/blobs/missing` which blobs the runner lacks, uploads only those with exactly the method and headers the runner gave, and sends the tree as hash entries; a `422` `request.blobs_missing` problem is answered by uploading the blobs its `missing_blobs` parameter lists and sending the request once more. `findMissingBlobs`, `uploadBlob` and `prepareMethodFiles` expose the steps, `methodTreeLimits` gives the runner's announced tree limits as lister limits, the protocol gains `VersionInfo.blob_store` and the blob routes' types, the first failed upload stops the others and raises `BlobUploadError`, which keeps the target's host and never its URL, and an answer of `/v1/blobs/missing` not shaped as the protocol says raises `MalformedBlobsAnswerError`, a `ProblemError` of `client.response_unreadable` naming the faulty entry. Against a runner with no blob store, a tree past its announced `max_inline_bytes` is refused before it is sent, naming the limit.
- **The runner's handshake is kept for `HANDSHAKE_TTL_MS`**: `MthdsApiClient` asks `GET /v1/version` again once the kept answer is older than five minutes, and at once when a refusal shows it stale, a `404` from `/v1/blobs/missing`, or a run or a validation refusing the tree as too large (a `method.package_invalid` problem naming the limit it reached, the hosted platform's `method_tree_too_large` code or pipelex-api's `MethodTreeTooLarge` error type), preparing the tree again and sending it once more.
- **`MethodTreeSource` and the file-entry encoding helpers**: the protocol's `MethodTreeSource` is what a sender reads a tree through (its files' paths, sizes and hashes, its digest and `readFile`), `MethodTree` implements it, and `inlineFileEntry`, `encodeBase64`, `utf8TextOf` and `defineFileEntry` build an inline `files` map from a file's bytes.

### Changed

- **`MthdsApiClient` reads every answer as a problem (Breaking)**: every error the client raises is a `ProblemError` whose `problem` has a registered `code`, but for the failures of sending a tree by hash that the registry has no code for yet: a `BlobUploadError` from the blob store, and a `POST /v1/blobs/missing` answer naming a blob the tree does not hold, each a `PipelineRequestError`; a `422` `request.blobs_missing` naming a blob the request did not carry is not answered and reaches the caller as an `ApiResponseError` carrying that problem. An answer that is not the route's result is an `ApiResponseError` carrying the runtime's problem as received, or, when the body is none, `client.outcome_unknown` for a server error on `execute` or `start`, since a gateway's `504` may stand in front of a run that started, else the one core code of its status (`request.method_not_allowed`, `runtime.unavailable`) or `client.response_unreadable`; a success that is not the route's result is `client.outcome_unknown` on `execute` or `start`, naming the run when the body names one, and `client.response_unreadable` elsewhere; a `202` on `execute` is a `RunStillRunningError` of `client.follow_failed`, naming the run as its `pipeline_run_id`; and no answer is an `ApiTransportError` of `client.unreachable`, `client.timeout` or, after a request that creates a run left, `client.outcome_unknown`. `ApiResponseError` loses `errorType`, `serverMessage`, `validationErrors`, `errorDomain`, `retryable` and `userAction`: read `err.problem.code`, `err.domain`, `err.retry` and `err.nextStep` instead. A refused argument, base URL or API key the `Authorization` header cannot carry as written, which the constructor refuses, is a `ProblemError` of `client.argument_invalid` or `client.not_configured` rather than a bare `Error` or `PipelineRequestError`. A redirect on `execute` or `start` is never followed, since following it would send the request again, and reads as `client.response_unreadable` naming its status. An error's message is the problem's sentence followed by its next step, which always ends it, opened by the route and status on an `ApiResponseError`, which quotes the start of a body that is no problem on its own line before the next step and keeps it as `answerExcerpt`, every URL in it cut before its query and stripped of its userinfo, and never quotes an answer of `POST /v1/blobs/missing`, whose upload URLs are presigned; a problem body holding a number no double holds, such as `1e999`, or nested deeper than `MAX_BODY_NESTING`, is no problem document, while a route's result is read as `JSON.parse` reads it, so a run's output is never refused for its shape; and a `Retry-After` that is neither ASCII digits nor an HTTP date gives no delay.
- **Standard version `8.0.0`, protocol version `2.0.0` and the verdict's items (Breaking)**: `MTHDS_STANDARD_VERSION` moves from `7.0.0` to `8.0.0` and `MTHDS_PROTOCOL_VERSION` to `2.0.0`, so `mthds package init` writes `mthds_version = ">=8.0.0"` and a manifest whose `mthds_version` is capped below `8.0.0`, such as `^7.0.0` or an exact `7.0.0`, is no longer satisfied and the installer skips its method; and an invalid verdict of `validate` (`InvalidValidationReport`) and of `pipe-io` (`CrateInvalidReport`) lists its faults in `errors`, each a `ProblemItem` with its `code`, `detail`, `params`, `location` and `suggested_fix`, in place of `validation_errors`. The client refuses an invalid verdict whose items are not of that shape as `client.response_unreadable`.
- **`PIPE_SELECTION_CODES` replaces `PIPE_SELECTION_ERROR_TYPES` (Breaking)**: a refused pipe selection is told apart by its problem's code, `request.pipe_not_found`, `request.pipe_ambiguous` or `request.pipe_unspecified`, whose parameters list the candidates.
- **`mthds-agent` writes every failure as one problem, in Markdown by default (Breaking)**: the error stream is the problem rendered as Markdown unless `--error-format json`, or `--format json` with no `--error-format`, asks for its JSON form, which is the problem without `status`, with the command's sentence in `message` and `server_answer` (the route, the status and the start of a body that is no problem), `recovery`, `is_valid`, `skipped_methods` and `registrations` beside it, none of them replacing a member of the runtime's problem. The envelope's `error`, `error_type`, `error_domain`, `hint`, `retryable` and `validation_errors` are gone: a program reads `code`, `domain`, `retry`, `next_step` and `errors`. A runner's refusal is relayed whole, an invalid verdict is the `method.invalid` problem holding its items, and a warning on stderr takes the error stream's form. A method source `install`, `publish` and `share` cannot read is `method.not_found` when nothing is there and `method.fetch_failed`, worth a retry, when GitHub is unreachable, rate limited or failing, and an install that `uv` ran and failed is `client.tool_missing` naming the program a command runs, such as `plxt`, never the package it comes from, while a missing `uv` is `client.tool_missing` naming `uv`. A local file or target the system refuses is `client.file_unreadable` whose `reason` is the system's own code in lower case, such as `enoent` or `eacces`. An `install` that fails writing is `client.write_failed` naming the path the system refused, a method whose name or file would land outside its install directory `method.package_invalid`, and any other failure `runtime.unexpected`.
- **`PipelexRunner` raises a `ProblemError` for every failure**: a run, a validate with no verdict, a health check and a call to `pipelex-agent` that fail are coded from the registry, a problem `pipelex-agent` printed being relayed, where they were plain errors. The health check reads a `pipelex doctor` report of any length a real one reaches, and a doctor stopped for printing past that limit is `runtime.unexpected`, never a timeout.
- **The `mthds` CLI prints a failure as its problem**: `run`, `validate`, `build` and `install` print the problem's title, detail, next step, code, request id and items, each item as `- <code>: <detail> (<location>)` with its suggested fix under it, and, for an answer of the runtime, the route and the status with the start of a body that is no problem document, so that what the server said is never lost.
- **The Codex hook reads `pipelex-agent`'s problem documents**: `mthds-agent codex hook` blocks an edit on a problem whose fix is in the file, listing each item with its suggested fix, and passes a problem of the account, the operator, the runtime or the machine's set-up to the agent as context; a problem whose domain it does not know reads as the codes of its family it knows, and blocks when the hook knows nothing of its family, such as an extension code, rather than taking the protocol's `runtime` reading, which would only warn. The envelope of a `pipelex-agent` older than problem documents is still read.
- **`health()` is bounded and read like every route**: it calls `GET /health` with a time limit of thirty seconds and reads its answer by the same rules as the protocol routes.
- **Run requests carry the method's tree as `files` (Breaking)**: `RunRequest` loses `mthds_contents` and `bundle_b64`, its `files` is a `MethodFiles` map from tree path to file entry, and the run options take a `tree` instead, which the client sends inline or by hash and which is exclusive with `files`. An empty `files` map or tree is refused with `EMPTY_METHOD_TREE_MESSAGE` rather than dropped, and `extra` refuses `tree` and `bundleMain` as it refuses the protocol's fields. `assertOneMethodSource` and `hasMethodSource` replace `assertExclusiveRunSources` and `hasBundlePayload` in `mthds/protocol`.
- **`validate()` takes the method's tree (Breaking)**: `MthdsApiClient.validate(source, allowSignatures?, render?)` and `Runner.validate` take `{ files }` or `{ tree }` and post `files` to `POST /v1/validate`, each diagnostic naming its file by tree path; the `mthds_sources` argument, `validateFiles`, `MthdsFile` and `ValidateFilesOptions` are gone.
- **`pipeIo()` takes the method's tree (Breaking)**: `PipeIORequest` and `CrateRequestBase` take the method as `POST /v1/pipe-io` now reads it, `files` being a `MethodFiles` map from tree path to file entry or `tree` a `MethodTreeSource`, which the client sends inline or by hash as it does for a run, beside `dependencies`, `resources` and `read_scope`; `files` and `tree` together, or an empty tree, are refused before anything is sent. `MthdsFileItem` is gone, and the valid arm's `include_files` echo is a map from tree path to bundle text. A runner older than the `pipelex-api` release that follows 0.88.0 refuses the map.
- **The CLIs send a method's tree on the API runner (Breaking)**: `mthds run pipe`, `mthds run bundle`, `mthds validate pipe`, `mthds build inputs pipe`, `mthds-agent validate bundle`, `mthds-agent validate pipe`, `mthds-agent inputs bundle`, `mthds-agent inputs pipe` and `mthds-agent run start` send the tree the standard's lister defines, its Python, templates, images and manifest included, so the inputs commands no longer walk folders for `.mthds` files, choose `bundle.mthds` as a directory's entry or skip `results/` and `venv/` by name. A `.mthds` file with no `METHODS.toml` above it now travels alone, the outermost library directory (`-L`) holding such a file roots its tree whatever the order of the flags, every other `-L` must lie inside that root, `-L` does not apply to `--content`, `mthds-agent run start` takes `-L`, a named `.mthds` file declaring no `main_pipe` is refused by a run without `--pipe`, the inputs commands ask for a named file's `main_pipe` qualified with its own domain and leave a directory's pipe to the runner, and the hosted API's announced limits refuse an oversized folder while it is listed, before anything is read.
- **The pipelex runner hands pipelex the method's directory (Breaking)**: `PipelexRunner` passes a tree the lister read from disk where it is, and writes any other tree or `files` map into a directory of its own under its tree paths, Base64 entries decoded, with the run's inputs, working memory and results kept outside it; with no `bundleMain` it runs `pipelex run bundle <directory>` and `pipelex validate bundle <directory>`, so pipelex chooses the entry by the protocol's rule; it refuses a `bundleMain` that is not a `.mthds` file of the tree, and before writing a `files` map it reads the map as a runner receiving it does, refusing every key and entry a receiver refuses, such as a dot segment or a run's `inputs.json`, and any hash entry. `mthds run` of a `.mthds` file with no manifest above it no longer brings the Python beside it, so name the method's directory, or pass `-L`, which pipelex reads itself.
- **A run's inputs file stays out of the method tree (Breaking)**: as the MTHDS standard's membership rule now says, `listMethodTree` keeps a regular file or symbolic link named exactly `inputs.json` or `inputs.toml`, at any depth, out of every tree, naming the new `ExclusionRule` `run_inputs` in `excludedBy`, and `readFileEntryMap` refuses a key whose last segment is either name as `excluded_name`, while a directory of either name excludes nothing and `RUN_INPUTS_NAMES` exports the two names. A tree that held such a file now has another digest, and `mthds files`, `mthds install` and every command that sends a tree leave the file behind, while `mthds-agent run start <dir>` still reads `<dir>/inputs.json` as the run's inputs, but only a regular file, refusing a link or anything else of that name as `client.argument_invalid` naming `inputs`, with the reason `not_a_regular_file` and a message pointing to `--inputs <path>`; give example inputs a method ships any other name, such as `examples/invoice-inputs.json`.
- **`mthds install` installs a method's whole tree (Breaking)**: the resolvers read each method's tree as the MTHDS standard's lister defines it, its Python, templates and images included with each file's exact bytes, the configured runner validates that whole tree, and the install writes it into `.mthds/methods/<name>/`, replacing an earlier install of the method, which a failed install leaves whole; a method on GitHub is read from one commit, its manifest included, and accepted exactly when the lister would accept a checkout of it; a method whose tree the standard refuses, such as one holding a symbolic link, is skipped with the reason, and `mthds publish` and `mthds share` resolve methods the same way.

### Fixed

- **`mthds-agent plxt fmt` and `plxt lint` forward only what `plxt` reads**: an option of `mthds-agent`'s own written after the command, `--runner`, `--log-level`, `--auto-install` or `-L`/`--library-dir` in any form the command line's parser reads it in, is no longer forwarded to `plxt`, which refused it, and a `--` written before any operand, between `plxt` and its command included, is no longer lost but given back after the command, so that what follows it reaches `plxt` as operands.

### Removed

- **`ApiUnreachableError`, `PipelineExecuteTimeoutError`, `ClientAuthenticationError` and the agent's error tables (Breaking)**: an unreachable runtime is an `ApiTransportError` of `client.unreachable`; a run cut short behind the hosted gateway reads as the gateway's answer or as `client.outcome_unknown`, the client no longer guessing a timeout from a `502` or `504`; `ValidationErrorItem`, `ValidationError`, `UserAction`, `ProblemDetails`, `AGENT_ERROR_DOMAINS`, `RUNNER_ERROR_DOMAINS` and `AGENT_ERROR_HINTS` go with them.

## [v0.32.0] - 2026-10-16

### Added

- **Anonymous usage statistics**: `mthds` and `mthds-agent` send one `command_completed` event per command, naming the command, its outcome, who can fix a failure, its duration, the CLI's version, the operating system family and whether it ran in CI or a container, under an anonymous identifier kept in `~/.mthds/usage-stats/` and shared with every Pipelex and MTHDS tool; no argument, path, method or content is ever sent. The first `mthds` command that sends one prints a notice once; `mthds-agent`, whose output agents and hooks parse, never prints it. Turn them off with `mthds telemetry disable`, `DO_NOT_TRACK=1` or `PIPELEX_USAGE_STATS=0`; `PIPELEX_USAGE_STATS_DEBUG=1` prints each event on stderr instead of sending it, and `PIPELEX_USAGE_STATS_ENDPOINT=http://127.0.0.1:<port>` sends them to a local server, the only place the events queued under it are ever posted.
- **`mthds telemetry reset-id` and `mthds telemetry status --format json`**: `reset-id` replaces the anonymous identifier and drops every queued event, and `status --format json` prints the status object (`enabled`, `off_by`, `installation_id`, `notice_version`, `internal`, `ci`, `container`, `state_dir`) alone on stdout, listing every switch that keeps statistics off.
- **`mthds-agent` names itself to the tools it runs**: `pipelex`, `pipelex-agent` and `plxt` started by `mthds-agent`, through its passthrough or through a pipelex runner created for it, get `PIPELEX_USAGE_STATS_HOST=mthds-agent`, so their own statistics say who ran them. `PipelexRunner` takes an optional `env` for the processes it starts.
- **`MTHDS_HUB_URL`**: points `mthds publish` and `mthds-agent publish` at a fake hub for tests; only a loopback `http` origin is accepted.
- **The method tree**: the package exports `listMethodTree`, which lists a directory or a `.mthds` file as the standard's method tree, rooted at the nearest `METHODS.toml` and filtered by the membership rule (dot segments, `__pycache__`, `node_modules`, virtual environments, nested repositories and packages, the tree's `.gitignore` files read with git's own matching, and the manifest's `exclude`), refusing symbolic links, special files, invalid names and paths that collide once normalized or case-folded, and stopping at the caller's file size, file count and total size limits before hashing anything. The `MethodTree` it returns carries each file's size and SHA-256 and the tree digest, resolves file references and locates PipeFunc function names by the standard's rules, and gives the tree as a map of file entries; `readFileEntryMap` reads such a map as a runner receives it, refusing non-NFC keys, duplicate keys, non-canonical Base64 and a `size` that is not written as an integer, and the protocol exports the `FileEntry` and `MethodFiles` types.
- **`mthds files`**: lists the method tree of a directory or a `.mthds` file, each file with its size, and the tree digest, so an author sees what will travel with a method before anything travels; `--format json` prints the same as an object.
- **`[package] exclude`**: a manifest may list patterns in `.gitignore` syntax naming files to keep out of the method tree without keeping them out of git; the parser, the validator and `mthds package validate` check that it is a list of strings with no line break.

### Changed

- **Publishing goes through mthds.sh's registry route and no longer depends on telemetry (Breaking)**: `mthds publish` and `mthds-agent publish` ask `POST https://mthds.sh/api/v1/registry/methods` to list each method and report what it answered, so they work with `DO_NOT_TRACK` set and never claim a method the hub did not list. `mthds publish` exits 1 unless every selected method was listed, and `mthds-agent publish` names only the listed methods in `published_methods`, carries every answer in a new `registrations` field, and fails with a `PublishError` when none was listed. A private repository or an address naming a subdirectory is refused before any request; `mthds publish --local` publishes by each manifest's address once GitHub says the repository is public, and its event carries only what the hub read from GitHub, while `mthds-agent publish --local` registers nothing and says so in a `message`.
- **The telemetry opt-out is the machine's shared choice (Breaking)**: `mthds telemetry disable` and `enable`, and `mthds config set telemetry`, now write `~/.mthds/usage-stats/disabled`, which every Pipelex and MTHDS tool reads, instead of `DISABLE_TELEMETRY` in `~/.mthds/config`; a `DISABLE_TELEMETRY=1` already there is carried over once and still holds, until `enable` (or `config set telemetry true`) takes it out of the file. `DISABLE_TELEMETRY=0` in the environment no longer turns anything on, `config set telemetry` refuses a value it cannot read, and the `method_install` and `method_publish` events follow `DO_NOT_TRACK`, `DISABLE_TELEMETRY` and the shared choice.
- **Standard version `7.0.0` and protocol version `1.0.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves from `4.0.0` to `7.0.0` and `MTHDS_PROTOCOL_VERSION` from `0.7.0` to `1.0.0`. The cuts at `5.0.0` and `6.0.0` change PipeJudge and stored names, which this package does not parse, and `7.0.0` brings the method tree. `mthds package init` writes `mthds_version = ">=7.0.0"`, and a manifest's `mthds_version` is evaluated against `7.0.0`, so `>=4.0.0` and `>=6.0.0` pass while a constraint capped below it, such as `^4.0.0`, `~6.0.0` or an exact `4.0.0`, no longer does, and the installer skips such a method.
- **The lock records tree digests (Breaking)**: the lock model this package carries records a locked package's `digest`, the tree digest of its method tree, in place of `hash`. A lock entry carrying `hash` is refused when the lock is parsed, with a message saying that it predates tree digests and that running `lock` regenerates it, and no old hash is ever verified.
- **Manifest discovery reads entries without following links (Breaking)**: looking for `METHODS.toml` above a directory or a bundle stops at an entry named `.git` of any kind, a symbolic link included even when it leads nowhere, and takes as the manifest only a regular file named exactly `METHODS.toml`, never a symbolic link, a directory, or a differently cased name that a case-insensitive file system answers for.

### Fixed

- **The pipelex runner reports the protocol version pipelex speaks (Breaking)**: `PipelexRunner.version()` reads `protocol_version` from the `mthds-protocol` line of `pipelex --version` rather than reporting the version this package follows, and its `runner_version`, `implementation_version` and `runtime_version` from the `pipelex` line rather than the whole of that output, which has held three lines since pipelex 0.57.0. A pipelex older than 0.57.0, which names no protocol version, is refused with a message to upgrade it.

## [v0.31.0] - 2026-10-11

### Changed

- **`/contract-check` reads the specs from `conformance`**: the skill reads the interface specs at `../conformance/specs/`, where they now live beside the tests that verify them, and files a finding that needs a spec edit, with its conformance test, as a `spec` item owned by `conformance` rather than `workspace`, under a `spec:conformance/specs/<file>#<section>` ref. `/release` runs it against the same path.
- **`mthds-agent` requires pipelex 0.73.0 or later**: the pipelex floor checked for the `pipelex` and `pipelex-agent` binaries moves from `>=0.72.0` to `>=0.73.0`, the first release without the Pipelex Gateway, so a runtime that would still need `accept-gateway-terms`, which `mthds-agent` no longer forwards, is upgraded rather than left half working.
- **Standard version `4.0.0` (Breaking)**: `MTHDS_STANDARD_VERSION` moves from `2.0.0` to `4.0.0` once each cut on the way is ported: a stuff names its concept on the wire by its crate key (`2.1.0`), the inputs-template projection reads the verdict natives re-pinned at `3.0.0` through the descriptor's own kinds, keeping the `{concept, content}` envelope of a `Choice` or `Rating` slot, which the descriptor states as an object, and leaving a `YesNo` slot a bare boolean, with no native table naming them, and an input name is a plain name (`4.0.0`), which this package never parsed, so `PipeInputContract`'s docstring stops describing dotted input names. `mthds package init` writes `mthds_version = ">=4.0.0"`, and a manifest's `mthds_version` is evaluated against `4.0.0`, so `>=2.0.0`, `>=3.0.0` and `^4.0.0` pass while a constraint over `3.0.0`, such as `^3.0.0`, `~3.0.0`, `3.*` or an exact `3.0.0`, no longer does, nor does one over `2.x` such as `^2.0.0`, `~2.0.0` or an exact `2.0.0`, and the installer skips such a method. The native set stays pinned at `3.0.0`, and `MTHDS_PROTOCOL_VERSION` stays `0.7.0`, which already carries the `judgment` category.

### Fixed

- **`mthds run pipe` and `run bundle` honour `--dry-run` and refuse unknown flags (Breaking)**: both used to accept any flag and drop the ones they did not declare, so `--dry-run` started a real, paid run. They now pass `--dry-run`, `--mock-inputs`, `--hosted` and `--local` on to `pipelex run`; the API runner, which has no dry run, refuses those four before sending anything; and any other flag or extra argument fails as an unknown option instead of being ignored.
- **`mthds login` describes the Pipelex API key it gets**: its help and `CLI.md` say that it runs `pipelex login`, which gets a Pipelex API key through the browser and saves it as `PIPELEX_API_KEY` in `~/.pipelex/.env` for pipelex's hosted runs, not for the API runner, that it needs pipelex 0.79.0 or later, and that `pipelex login --paste` serves a machine with no browser.
- **`CLI.md` and the README describe where the pipelex runner executes a run**: they cover pipelex's `[run] execution` setting and its `--hosted`/`--local` flags, the way to choose pipelex's execution through `mthds-agent run` since `mthds-agent` keeps `--runner` for itself, as well as the `execution` field of `mthds-agent init --config`, the real options of `pipelex-agent run` and the question `pipelex init` asks during `mthds runner setup pipelex`. They also correct the default runner to `pipelex` and the README's `mthds setup runner` commands to `mthds runner setup`.
- **The telemetry honours `DO_NOT_TRACK`**: set to anything but an empty string, `0` or `false`, the universal opt-out turns the `mthds` CLI's telemetry off whatever `DISABLE_TELEMETRY` or `~/.mthds/config` says, so `config get telemetry` reports `1` from `env`. `mthds telemetry status` names the environment variable holding telemetry off, and `mthds telemetry enable` warns, rather than reporting success, when `DO_NOT_TRACK` or `DISABLE_TELEMETRY=1` in the environment keeps it off.
- **`mthds publish` and `mthds-agent publish` refuse a public repository while telemetry is off (Breaking)**: mthds.sh registers a method from the CLI's `method_publish` event alone, so a publish with telemetry off, by `DO_NOT_TRACK`, `DISABLE_TELEMETRY` or `mthds telemetry disable`, used to report success while registering nothing. It now fails before sending anything, with a message naming the switch, and `mthds-agent publish` answers a `PublishError` carrying `skipped_methods`.

### Removed

- **`ConceptAbstract`'s `description`, `structure_class_name` and `refines` (Breaking)**: the protocol's concept shape keeps `code` and `domain_code`, as the trimmed Python model in the `mthds` PyPI package does, since a concept's definition belongs to the library the method loads and never travels beside a stuff. Code that built a `ConceptAbstract` drops those three members, and a runtime that needs one of them in memory declares it on its own extension of the interface; `conceptRef()` is unchanged.
- **The concept object as a stuff's `concept` on the pipelex runner (Breaking)**: `PipelexRunner.execute`, behind `mthds run pipe` and `mthds run bundle` on the pipelex runner, passes each stuff's `concept` through as the ref string pipelex writes, whatever its form, where it rebuilt a `<domain>.<Code>` ref from a concept object and turned a missing concept into an empty string. A working memory whose stuff carries the concept object or no concept at all is now refused with an error naming the stuff, so a pipelex old enough to write one is upgraded.
- **`mthds-agent accept-gateway-terms` and the Pipelex Gateway wording (Breaking)**: the pipelex runner no longer forwards `accept-gateway-terms` to `pipelex-agent`, whose command pipelex 0.73.0 deleted along with the `pipelex_gateway` backend, so `mthds-agent accept-gateway-terms` now fails as an unknown command on either runner. `mthds login` no longer names the Gateway, and `CLI.md` drops `pipelex_gateway` and `accept_gateway_terms` from the `init` examples and the `--config` schema, showing bring-your-own-keys backends such as `openai`, `anthropic` and `mistral` instead.
- **`manifest_raw` in the `method_install` and `method_publish` events**: the telemetry events still send a method's manifest fields one by one, and no longer send the whole text of its `METHODS.toml` beside them, which counting installs and publishes does not need.

## [v0.30.1] - 2026-10-04

### Changed

- **`mthds-agent` requires pipelex 0.72.0 or later**: the pipelex floor checked for the `pipelex` and `pipelex-agent` binaries moves from `>=0.46.4` to `>=0.72.0`, the first release whose `pipelex-agent` accepts `--type judgment`, so `mthds-agent models --type judgment` and `mthds-agent check-model … --type judgment` on the pipelex runner no longer pass an older runtime's environment check only to fail as a usage error.

### Fixed

- **`CLI.md` no longer points at `pipelex build runner`**: the Build section names `pipelex build output` alone for a pipe's output representation, since `pipelex` drops `build runner`, and points a reader who wants the typed structures of a method's concepts at `pipelex codegen types`.

## [v0.30.0] - 2026-10-04

### Added

- **`MthdsApiClient.pipeIo()`**: reads a method's pipe I/O contracts, input form and output form from `POST /v1/pipe-io` in one call, with no dry run. The closure is inline `files`, a `method_ref` address or a hosted catalog `method_id`, and a `method_ref` request gets a three-minute budget for the server's fetch. `PipeIORequest`, `PipeIOResponse`, `PipeIOValidReport`, `CrateInvalidReport`, `CrateRequestBase`, `MthdsFileItem` and `PIPE_SELECTION_ERROR_TYPES`, the two `error_type` values of a refused pipe selection, are exported from `mthds`.
- **`mthds-agent inputs method` on the API runner**: takes a published method's address (`github.com/<owner>/<repo>[/<selector>][@<tag>]`) or a hosted catalog id (`mt_…`) and prints the method's inputs template, where it answered `UnsupportedError`. A bare installed-method name or a local path is refused with an `ArgumentError` that points at `inputs bundle` and the pipelex runner.

### Changed

- **`mthds-agent inputs` and `mthds build inputs pipe` on the API runner read `POST /v1/pipe-io` (Breaking)**: `mthds-agent inputs bundle`, `mthds-agent inputs pipe` and `mthds build inputs pipe` project the template locally from the pipe's input form instead of calling `POST /v1/build/inputs`, so they need a runner serving the new route (`pipelex-api` v0.33.0 or later). The `mthds-agent` commands now honour `--format json|toml`, printing TOML raw on stdout, and `--explicit`, which the API runner used to ignore. Against `pipelex-api` v0.33.1 or later, which types these refusals, `mthds-agent` reports a refused pipe selection (a `--pipe` the method does not declare, or no `--pipe` when it declares no entry pipe or several) as an `ArgumentError` carrying the runner's message, where it was a `RunnerError`.

### Fixed

- **`mthds build inputs pipe` on the API runner sends the whole method**: it now sends every `.mthds` file of each `-L` directory after the bundle file, as `mthds validate pipe` does, and when those are several and `--pipe` is omitted it asks for the bundle file's own `main_pipe`, so a method split across files gets its inputs template there as it does on the pipelex runner. `-L` was ignored before.
- **Both CLIs refuse an unknown subcommand by name**: a path naming a subcommand that does not exist, such as `mthds build output --help` or `mthds-agent concept --spec …`, now fails, `mthds` with `unknown command` and `mthds-agent` with an `ArgumentError` reading `Unknown command: <word>` on either runner, whether it is run or asked for its help. Under `--help` both printed the banner or the root help and exited 0 as if the command existed, and `mthds-agent` refused a run of one as an unknown option or an excess argument.

### Removed

- **`mthds build output`, `mthds build runner`, `mthds-agent concept` and `mthds-agent pipe` (Breaking)**: these commands are gone on both runners, together with `MthdsApiClient.buildOutput()`, `buildRunner()`, `buildInputs()`, `concept()` and `pipeSpec()`, the `Runner` interface's methods of the same names and the pipelex runner's implementations, so `mthds` no longer calls any `/v1/build/*` route and `mthds build inputs` is the one command left under `mthds build`. A pipe's output representation and its Python runner script are generated with `pipelex build output` and `pipelex build runner`. In place of the spec-to-TOML commands, write a method's concepts and pipes as TOML and check them with `mthds-agent validate bundle`; `pipelex-agent concept` and `pipe` remain `pipelex`'s own commands.
- **`MthdsApiClient.uploadFile()` and `mthds-agent inputs upload` (Breaking)**: file storage is a Pipelex capability, not part of the MTHDS Protocol, so `mthds` no longer calls `POST /v1/upload`. The method, its `UploadFileRequest` and `UploadFileResult` types and the command are gone, and `mthds-agent inputs upload` now fails as an unknown command on either runner. Upload a file with `uploadFile()` in `@pipelex/sdk` or `upload_file()` in `pipelex-sdk`.

## [v0.29.0] - 2026-10-03

### Added

- **`judgment` model category (Breaking)**: `MODEL_CATEGORIES` and `ModelCategory` carry `judgment`, the category of the models a `PipeJudge` names, so `models("judgment")` and `mthds-agent models --type judgment` list them, and `MTHDS_PROTOCOL_VERSION` is `0.7.0`, the MTHDS Protocol release that defines it. `ModelCategory` is now derived from the `MODEL_CATEGORIES` tuple, so the two cannot drift, and a table typed `Record<ModelCategory, …>` needs a `judgment` entry.

### Changed

- **`ModelInfo.type` reads any category (Breaking)**: a model deck entry's `type` is now `ModelCategory | (string & {}) | null`, so an entry whose category this version does not define reaches the caller with its raw value, as the protocol requires of a client reading a model list. Code that indexes a table by an entry's `type` must now say what an unknown category does.

### Fixed

- **`PipelexRunner.models` keeps every alias (Breaking)**: the `aliases` and `waterfalls` of the deck the pipelex runner returns stay keyed by category, the shape the API runner already returns, where they were merged into one map that kept a single entry for an alias name defined in several categories. A consumer that read `deck.aliases[name]` reads `deck.aliases[category][name]`.
- **API-runner validate and inputs send the whole method**: on the API runner, `mthds-agent validate bundle|pipe`, `mthds-agent inputs bundle|pipe` and `mthds validate pipe` now send every `.mthds` file of a directory target and of each `-L` directory, outside the folders pipelex's library scan skips, a folder the user may not list among them, with the named file or the directory's entry file first (`bundle.mthds`, else the only root file, as the pipelex runner chooses it), so a method split across files validates and gets its entry pipe's inputs template there as it does on the pipelex runner. A directory target no longer fails with `EISDIR`, and `-L` is read whether it is written before or after the subcommand, where it was ignored. The graph options of `validate bundle` (`--graph`, `--graph-format`, `--view`, `--direction`), which only the pipelex runner can honour, are no longer silently ignored either: after a valid verdict, a stderr warning says no graph was drawn.
- **Method bundles leave out virtual environments and run outputs**: a method directory that `mthds run` and `mthds-agent run` send whole, with its custom Python, no longer carries the `venv/`, `env/`, `virtualenv/` or `results/` folders inside it, which pipelex never loads, and a folder inside it that the user may not list is skipped as pipelex skips it, where it failed the run with `EACCES`.
- **Timeout and still-running messages name `@pipelex/sdk` alone**: the messages of `PipelineExecuteTimeoutError` and of the `RunStillRunningError` that `execute()` throws on a `202` send the caller to `@pipelex/sdk` for the durable run API, where they also named `pipelex-agent`, a CLI that cannot poll a run by id.

## [v0.28.0] - 2026-09-27

### Added

- **`ApiResponseError` problem members:** a runner's refusal now exposes the RFC 9457 `type`, `title` and `instance`, the `errorDomain` (`input`, `config` or `runtime`), `retryable`, the next step as `userAction` (`{ kind, detail }`) and the `requestId`, read from the body's `request_id` or, failing that, the `X-Request-ID` response header. Each is `undefined` when the response did not carry it. The `UserAction`, `ProblemDetails` and `ApiResponseErrorOptions` types are exported from `mthds` and `mthds/errors`, and the constructor's last argument now also takes the parsed `problem`.
- **`mthds` prints what the runner said:** when the API runner refuses `run`, `validate`, `build` or the validation step of `install`, the error message is followed by the error domain, the next step, whether a retry helps and the request id to quote to support, each when the runner sent it.
- **`ValidationErrorItem` carries its next step:** an item now types the runner's `suggested_fix` (a `SuggestedFix`: `fix_code`, a `description` to act on, `safety`, the target `source` and the `ops`, semantic patches discriminated on `kind`), the `missing_pipe_code` a refused reference names, fully qualified as the runner attempted it, and the unknown-model locators `model_reference`, `model_type` and `suggestions`. `SuggestedFix`, `FixOp`, each op type, `FixOpKind`, `FixSafety` and `FixValue` are exported from `mthds`.
- **`mthds-agent run start` carries a refused method's validation items:** when the runner refuses to run an invalid method with a 422 listing its validation errors, the error envelope now carries them as `validation_errors`, each item whole with its locators, `missing_pipe_code` and `suggested_fix`, as the `validate` envelope does. Every other command that calls the API runner carries them the same way when its refusal lists any.
- **`mthds` prints a refusal's validation items and their suggested fixes:** when the runner refuses a bundle on `validate`, `build` or the validation step of `install`, each printed validation item that carries a suggested fix is followed by a `Suggested fix:` line with the fix's description, the same line the Codex hook prints. When the runner refuses to run an invalid method, `mthds run` now prints each of the refusal's items with the pipe, concept, field and file it names and its suggested fix, where it printed only the message, so the person sees what to do as well as what is wrong.
- **`mthds-agent codex hook` prints the suggested fix:** when `pipelex-agent` refuses an edited bundle, the blocking reason shows a `Suggested fix:` line under each item that has one, and names the missing pipe or concept among the item's locators.

### Changed

- **Build routes and `health` raise `ApiResponseError`:** a non-2xx answer to `buildRunner`, `buildInputs`, `buildOutput`, `concept`, `pipeSpec` or `health` now throws an `ApiResponseError` carrying the parsed message, `errorType`, `validationErrors` and problem members, where it threw a plain `Error` whose message quoted the raw body. The message now quotes the server's message when the body carries one.
- **`mthds-agent` error envelope carries the runner's classification (Breaking):** on a command that calls the API runner, a refusal whose problem document carries an `error_domain` of `input`, `config` or `runtime` now reports that domain instead of `runner` (or `validation` on a `validate` 422), the runner's next step replaces the static `hint`, `retryable: true` rides when the runner says a retry can succeed, and a new `request_id` field carries the request's correlation id. A consumer branching on `error_domain: "runner"` sees the runner's own domain whenever the runner classified the failure.

## [v0.27.0] - 2026-09-23

### Added

- **`User-Agent` client identification:** `MthdsApiClient` now sends a `User-Agent` on every request, built per the Pipelex workspace spec `docs/specs/client-identification.md` — `mthds-js/<version> node/<version> (<os>; <arch>)` (or `bun/…` / `deno/…`), and no header at all in a browser. All request helpers build their headers in one place, so no route can miss it. The version comes from a new `MTHDS_JS_VERSION` constant (`src/version.ts`), guarded by a test against `package.json`.
- **`appInfo` client option:** `new MthdsApiClient({ appInfo: { name, version?, url?, details? } })` places the integrator's own product token in front of the SDK's, Stripe-style. An invalid value is refused at construction with a `TypeError`. `AppInfo`, `MthdsApiClientOptions` and `MTHDS_JS_VERSION` are exported from the package entry.
- **The CLIs name themselves:** the `mthds` binary sends `mthds-cli/<version>` and `mthds-agent` sends `mthds-agent/<version>` in front of `mthds-js/<version>` when they use the API runner. `createRunner()` now takes the calling binary as a required first argument.

### Changed

- **`mthds-agent share` validates `--platform` before reading the repository (Breaking):** An unknown platform is now rejected as an `ArgumentError` up front, without resolving methods or fetching a GitHub repository. An invocation that is wrong in both ways — `share --local /missing --platform twitter` — now answers `error_type: "ArgumentError"` and `error_domain: "argument"` where it answered `ShareError` and `install`, so a consumer branching on either field sees a different value for that input. An envelope raised before the read is the one kind that correctly carries no `skipped_methods`.

### Fixed

- **`skipped_methods` on failures raised after the repository read:** An `mthds-agent install` that reads a repository successfully and then fails — the pipelex runtime install failing, or the install flow failing on the filesystem — now carries the repository's `skipped_methods` on its error envelope instead of dropping it. A consumer handling that failure can tell that the repository was also partial, rather than retrying against refusals it never saw.

## [v0.26.0] - 2026-09-06

### Added

- **`skipped_methods` field in agent envelopes (Breaking):** The `mthds-agent` commands (`install`, `publish`, `share`) now include a `skipped_methods` array in both success and error envelopes, reporting any methods the resolver refused to process and the reasons. This lets consumers distinguish complete from partial repository operations. *(Breaking for strict consumers that reject unknown fields.)*
- **Versioning documentation:** Added `docs/versioning.md` documenting the differences between the MTHDS standard version, protocol version, and package version, and how version constraints are evaluated.

### Changed

- **Bumped `MTHDS_STANDARD_VERSION` to `2.0.0` (Breaking):** Updated from `1.0.0` to `2.0.0` to align with the upstream MTHDS specification cut. As a result, `mthds package init` now writes `mthds_version = ">=2.0.0"` into new `METHODS.toml` files.
- **Strict `mthds_version` validation:** Manifests are now evaluated against the implemented standard version. Previously `validateManifest` only checked that the value was a string; now an incompatible or unparseable constraint is explicitly refused with a failure reason.
- **Full MTHDS constraint grammar support:** Replaced the npm `semver.Range` parser with a custom `parseConstraint` implementation that supports the full MTHDS grammar, including `,` (AND-ed clauses), `==` (exact match), and `!=` (exclusion). Also added length and clause-count limits to constraints to prevent memory exhaustion from maliciously crafted manifests.
- **Fixture corpus updates:** Updated the shared projection fixture corpus with new scaffold templates (`scaffold_anything_slot` and `scaffold_dynamic_prompt`), regenerating the corresponding JSON/TOML templates and IO contracts to maintain byte-parity with `mthds-python`.

### Fixed

- **Silent dropping of refused methods:** The agent CLI (`install`, `publish`, `share`) no longer returns `success: true` while silently dropping methods it refused to process. It now accurately reports failures, so a "zero-survivor" publish no longer fails without a reason.
- **Misleading `--method` error messages:** Filtering by `--method` no longer reports a valid but incompatible method as "not found". The CLI now checks the skip list first and reports the specific skip reason (e.g., version incompatibility); genuinely missing methods still return a "not found" error.
- **Fixture README provenance:** Corrected the fixture corpus README to accurately reflect capture provenance and to include `output_form.json` in the copy instructions.

## [v0.25.0] - 2026-09-02

### Added

- **Client-side inputs-template projection:** Clients can now project fill-in input templates directly from `input_form` descriptors (`src/protocol/inputs_template.ts`) in both JSON and TOML, without fetching them from the server via `POST /v1/build/inputs`. Includes a deterministic TOML emitter (`src/protocol/toml_emitter.ts`) that guarantees byte-for-byte parity with `mthds-python`, covering `# concept:` comment lines and float decimal formatting.
- **Output-form descriptor:** Added `OutputForm` and `PipeOutputFormDescriptor` (`src/protocol/output_form.ts`) to mirror the standard's output-form page and the `mthds-python` implementation.
- **Protocol corpus parity CI gate:** Added a GitHub Actions workflow (`.github/workflows/protocol-corpus-parity.yml`) that checks out the sibling `mthds-python` repository on every PR to ensure the shared protocol fixture corpus stays byte-identical across both languages.
- **Shared projection fixture corpus:** Added a fixture corpus (`tests/fixtures/protocol/inputs_template/`) validating byte-parity of projected templates across all supported shapes (compact/explicit) and formats (JSON/TOML), including open natives (`native.JSON`, `native.Dynamic`, `native.Composite`) and a bundle capturing output shapes rather than the single native scalar every earlier bundle resolved to.

### Changed

- `PipeOutputContract` now requires a `json_schema` member describing the payload's shape (the concept's content model); hand-built `PipeIOContract` literals will no longer type-check until this member is added (Breaking).
- `input-form-parity.test.ts` now enforces the cross-artifact rules a type cannot express: the three artifacts keyed alike, no slot facts on an output node, the plural wrap, and the fixed count agreeing between descriptor and contract.
- Updated `scripts/gen-protocol-fixture-twins.mjs` to automatically generate TypeScript twins for the new `output_form.json` artifact.
- Updated `docs/architecture.md` to document the client-side inputs-template projection architecture and its byte-identity requirements.

### Fixed

- Corrected `method_ref` resolution messaging across `docs/build-routes.md`, `BuildRequestBase` JSDoc, and local runner errors: `pipelex-api` (>= 0.21.0) resolves address-form references (`github.com/<owner>/<repo>...`), and only registry-form references return `501 Not Implemented`.

## [v0.24.0] - 2026-08-27

### Added

- **Type-level tests for the input-form shapes.** `tests/unit/protocol/input-form-shapes.test.ts` gains type-level assertions (`Expect<Equal<...>>`) and negative tests (`@ts-expect-error`) that check the strict pairing of `required`, `presence`, and `gating` at compile time rather than only at run time.

### Changed

- **`InputFormTopLevelField` is a discriminated union on `required` (breaking).** The type now enforces the spec's rules at compile time: `required: true` pairs only with `presence: "plain" | "force"`, and `required: false` only with `presence: "optional"` and `gating: false`. A literal like `{required: true, presence: "optional"}` — which `mthds-python` already rejects at the parse — no longer compiles here, closing the two-client divergence, and narrowing works both ways for consumers. *Migration:* a consumer assembling a top-level field from computed booleans must branch once on optionality and write each arm as a literal.
- **`/contract-check` files its findings as workspace ledger items.** The skill no longer writes a static `wip/contract-check-*.md` report. Each discrepancy and unmatched addition becomes one deduplicated ledger item owned by the repo that has to act on it — `workspace` for a `docs/specs/` edit, `mthds-js` for a code fix, the implementing repo for anything else.
- **`/release` supports the ledger system.** Findings now survive the release process, and a fix taken during a release lands in its own commit before the version bump.
- **Recaptured the protocol parity fixtures.** `tests/fixtures/protocol/input_form.json` and `pipe_io_contracts.json` are a fresh byte-for-byte capture from the now-conforming reference engine (`pipelex` `dev` at `bdd853c41`); `mthds-python` commits the identical bytes, so the two mirrors of the standard stay checked against one payload.
- **Promoted the drift pins in `input-form-parity.test.ts` to ordinary assertions.** The `it.fails` cases that pinned the engine's disagreement now assert the standard's rules directly, since the engine conforms.
- **Documentation.** `docs/architecture.md` records the discriminated-union types and notes that the current parity fixtures carry no known spec divergences.

### Fixed

- **Spec divergences in the captured payloads.** The historical engine-to-spec discrepancies are resolved at the source: a `list`'s `item` node no longer carries a `name` member; `native.Date` and `native.Html` slots land on the `object` arm with their pinned fields instead of on the `date` / `prose` scalars; `native.Html`'s `css_class` is optional; and a description-only concept no longer fabricates a `refines: ["native.Text"]` link nobody authored.
- **Suppressions the stale capture forced.** The generated `input_form.fixture.ts` has no `@ts-expect-error` suppressions left and `KNOWN_DIVERGENCES` in `scripts/gen-protocol-fixture-twins.mjs` is empty. The self-cleaning divergence-tracking machinery stays in place for the next one.

## [v0.23.0] - 2026-08-27

### Added

- **MTHDS protocol extensions**: Added `src/protocol/pipe_io_contracts.ts` and `src/protocol/input_form.ts` mirroring the MTHDS v0.9.0 standard, providing strict closed-shape TypeScript types for the standard's two recommended validate extensions. `PipeIOContracts` covers the per-pipe input/output contracts (`PresenceMarker`, `IOMultiplicity`, and an `item_count` that is always on the wire); `InputForm` covers the ordered, recursive input-form descriptor discriminated on the closed `FieldKind` union (exported as `FIELD_KINDS` at run time). Both ride `ValidationReport`'s extension fields rather than becoming base fields — the protocol's base did not change — and both are exported from `mthds/protocol` and the top-level barrel. `protocol/` stays pure: types only, no runtime validator. The pairing rules the pages state are encoded structurally rather than left as prose: both contracts are unions discriminated on `multiplicity` (`item_count` non-`null` exactly on the fixed arm, plural inputs always `presence: "plain"`, plural outputs never optional), and the two pipe-slot facts `presence` and `gating` are required members of the new `InputFormTopLevelField` — the shape of a descriptor's `fields` entries — and appear on no nested shape, mirroring the parse-time checks `mthds-python` enforces on the same fixture.
- **Protocol parity fixtures**: Added a fixture system under `tests/fixtures/protocol/`, shared with `mthds-python`, containing one real JSON payload pair from `pipelex` 0.53.0 committed byte-for-byte identical in both mirrors of the standard. Added `scripts/gen-protocol-fixture-twins.mjs` (via `npm run fixtures:protocol`) to generate TypeScript literal twins (`.fixture.ts`) for compile-time excess-property and discriminant checks; the README beside the fixtures records their provenance and the engine divergences the standard's pages rule against.
- **Validation tests**: Added `tests/unit/protocol/input-form-parity.test.ts` and `input-form-shapes.test.ts` to assert cross-artifact rules, per-kind shape constraints, and exact parity with the reference engine's JSON output. Extended `barrel-surface.test.ts` so the new exports cannot drift out of the public surface silently.

### Changed

- **Architecture documentation**: Updated `docs/architecture.md` to document the new protocol extensions, clarifying the strict typing of `pipe_io_contracts` and `input_form`, why they are typed here rather than in `@pipelex/sdk`, and the boundary between MTHDS standard artifacts and Pipelex-specific artifacts.
- **Contract-check skill**: Updated `.claude/skills/contract-check/SKILL.md` to reference `docs/specs/pipelex-codegen.md` as the canonical spec for the `/v1/build/*` wire surface (`files[]`, `pipe_ref`, discriminated `is_valid` verdicts, and payload splits).

### Fixed

- **Config test isolation**: `tests/unit/config/config.test.ts` now strips ambient `MTHDS_*` variables (and `DISABLE_TELEMETRY`) before each test. Env legitimately beats file in the config precedence, so a real `MTHDS_API_KEY` exported in the developer's shell used to override the temp config file the tests write and fail the file-layer assertions.

## [v0.22.1] - 2026-08-13

### Changed

- **Raised the runtime version floors `mthds-agent` enforces.** `PIPELEX_PKG.version_constraint` moves to `>=0.46.4` (the `pipelex` PyPI package, covering both the `pipelex` and `pipelex-agent` binaries), `PIPELEX_TOOLS_PKG.version_constraint` to `>=0.8.0` (the `pipelex-tools` package, covering the `plxt` binary), `MIN_PLUGIN_VERSION` to `>=0.15.1` (the Claude Code mthds plugin), and `MIN_CODEX_VERSION` to `0.144.0` (the Codex app, checked best-effort by `codex apply-config` and `doctor`). Below its floor each surface reports the way it did before — an install/upgrade recovery hint for the uv-installable packages, a `CODEX_VERSION_TOO_OLD` warning for Codex. `CODEX_PLUGIN_HOOKS_MIN` (the fixed `0.131.0` boundary below which plugin-bundled hooks cannot load) is unchanged.

## [v0.22.0] - 2026-07-24

### Added

- **Canonical method-file serialization on `mthds/protocol`.** New `MethodFile` type (`{ name, content }`) plus `serializeMethodFiles` / `parseMethodFiles`, the single owner of the `[{ name, content }]` JSON array form the hosted platform persists for a stored method's `.mthds` source and its custom PipeFunc `python`. Until now that format (the platform's `_method_source_to_contents`) was re-ported in every JS/TS consumer — `@pipelex/sdk`'s `method-source.ts`, `pipelex-mcp`'s own parser mirror — each free to drift; this gives them one definition to import. The empty list serializes to `""` (the platform's "no source" / "clear the field" sentinel, never `"[]"`) and blank-content entries are dropped, so `serialize` ↔ `parse` round-trips are stable; a non-array or unparseable source throws `PipelineRequestError`. This is the at-rest catalog representation and is deliberately distinct from the run-surface `files` map (`{ relativePath: text }`) on `RunRequest`. `protocol/` stays pure — the module depends only on `PipelineRequestError`.

### Changed

- **(Breaking) The run-source predicates moved from `runners/bundle.ts` to `protocol/options.ts` and are now exported from `mthds/protocol`.** `assertExclusiveRunSources` (which source combinations are legal) and `hasBundlePayload` (does the request carry a runnable bundle) are pure predicates over `RunRequest` — their only dependencies were already `PipelineRequestError` and `RunRequest` — so they now travel with the request shape whose invariant they enforce instead of sitting under `runners/`. `hasBundlePayload` was additionally a private duplicate inside the API client; there is now one definition. Import them from `mthds/protocol` (they are runtime values, not types); `runners/bundle.ts` no longer exports `assertExclusiveRunSources`.

  This is what lets a downstream client enforce the contract rather than restate it: `@pipelex/sdk` re-implements the protocol routes and may only import through the `mthds/protocol` subpath, so before this move it had no way to reach the check and would have had to keep a second copy that could silently disagree about which combinations are legal. `protocol/` stays pure — `dependency-cruiser`'s `protocol-stays-pure` rule passes unchanged, since neither predicate touches `fs`, `path`, or `smol-toml`; the genuinely runner-side half of `bundle.ts` (`resolveRunBundle`, `materializeBundleFiles`, `collectBundleFiles`) is untouched and imports the check back from `protocol/`.

## [v0.20.0] - 2026-07-23

### Added

- **Method-bundle transport (custom PipeFunc Python over the API and both CLIs):** a run target can now carry the whole method — the `.mthds` plus its `funcs/*.py` / `structures/*.py` and an optional `requirements.txt` — instead of only the inline `mthds_contents` text, so custom PipeFunc Python travels with the method. Two equivalent, mutually-exclusive transport forms on `RunRequest`: `files` (a `{ relativePath: text }` map) and `bundle_b64` (the same bundle as a base64 zip). `resolveRunBundle` turns a `run` target into `files` (a directory, or a `.mthds` whose folder carries Python) or the lighter `mthds_contents` (a plain `.mthds`); the API runner ships the bundle over the wire and the pipelex runner materializes it into a temp library directory before the run. A plain `.mthds` with no custom Python is unchanged.

### Security

- **Bundle path-safety on materialization:** `materializeBundleFiles` validates every bundle key resolves under the target directory before writing, so a `files` key like `../../outside` or an absolute path is rejected instead of letting the write escape the temp dir. Mirrors the runner-side guard in `pipelex-api`.
- **`files` / `bundle_b64` are reserved request keys:** they can no longer be smuggled through the `extra` passthrough (which merges last into the body and would have overwritten the validated run-source fields, bypassing the exclusivity check).

### Changed

- **Run-source exclusivity enforced by both runners:** a bundle combined with `mthds_contents`, or `files` combined with `bundle_b64`, is rejected as a clear `PipelineRequestError` before dispatch — in the API client **and** the local pipelex runner (previously it silently preferred `files`). Exclusivity keys off field presence, so an empty-but-supplied encoding is caught too, and empty encodings are never shipped on the wire. Wording mirrors the server's validator.
- **Selected `.mthds` entrypoint is preserved:** running a specific `.mthds` in a directory that holds several methods now runs the one named, not a re-inferred sibling — `resolveRunBundle` records the target as the bundle's `main` and the local runner points `run bundle` at it.
- **Robust `main_pipe` detection:** both the bundle entrypoint pick and the agent run command derive `main_pipe` with `smol-toml` instead of a regex that missed quoted/literal keys (`'main_pipe' = …`, `"main_pipe" = …`) and fell back to file order.
- **Directory bundles resolve their own entrypoint:** the agent run command finds the main `.mthds` from the directory's bundle files instead of requiring it to be named literally `bundle.mthds`, so a custom-Python bundle with any entry name can start.

### Fixed

- **Local runner rejects `bundle_b64`:** the zip transport form has no local decoder, so `PipelexRunner` now fails with a clear message pointing at `files` / the API runner instead of dispatching `run` with no target.

## [v0.19.1] - 2026-07-15

### Changed

- **Dependency bump:** Raised `PIPELEX_TOOLS_PKG.version_constraint` to `>=0.7.2`, updating the minimum `plxt` (pipelex-tools) version that `mthds-agent` enforces at runtime.

## [v0.19.0] - 2026-07-14

### Added

- **`mthds-agent codegen types|check` commands:** Passthrough stubs for the pipelex runner. `types` projects the resolved method library into typed artifacts; `check` performs an offline drift check. Requires a pipelex install that ships `codegen` (enforced by a version constraint); the API runner cleanly returns an `UnsupportedError`.
- **Build routes documentation:** Added `docs/build-routes.md` covering the `/v1/build/*` projections — shared envelope, pipe selectors, and verdict handling — and updated `CLI.md` and `docs/api-runner.md` for the new commands and routing.
- **`buildInputs` CLI flags:** Added `--format` (`json` | `toml`) and `--explicit` (ceremonial `{concept, content}` envelope) to match `pipelex codegen inputs`.

### Changed

- **(Breaking) `/v1/build/*` routes now use the `files[]` envelope:** `buildInputs`, `buildOutput`, and `buildRunner` now take `files: [{ content, source? }]` instead of bare `mthds_contents: string[]`. The `source` label is threaded onto diagnostics so invalid verdicts point to the exact offending file.
- **(Breaking) `pipe_code` is now `pipe_ref` on build routes:** The reference is now qualified (`domain.pipe_code`) and optional; omitting it defaults to the closure's declared `main_pipe`. Ambiguous closures (no `main_pipe`, or multiple across domains) now throw a clear error rather than guessing.
- **(Breaking) Per-pipe build projections return a verdict:** `build/inputs`, `build/output`, and `build/runner` now return a discriminated union (a valid arm or a `CrateInvalidReport` with `is_valid: false`) on a **200 OK**, rather than a bare payload or a transport failure. Consumers must branch on `is_valid`.
- **(Breaking) Payload fields follow the requested `format`:** Responses are discriminated unions based on format to preserve data integrity. `buildInputs` returns `inputs` (parsed object) for `"json"` and `inputs_toml` (raw text) for `"toml"`; `buildOutput` returns `output` (parsed object) for `"schema"`/`"json"` and `output_python` (source text) for `"python"`.
- **`allow_signatures` is now strictly validated:** The LOCAL runner explicitly rejects the flag (it has no `--allow-signatures` to forward) instead of silently dropping it, ensuring consistent behavior across runners. The flag remains available only on `buildRunner`, where it parameterizes the dry-run sweep; it was removed from `buildInputs` and `buildOutput`, which are static reads of the resolved closure.
- **`buildRunner` structures projection:** The valid arm now carries the typed-structures projection (`structures`) alongside `python_code`. `BuildRunnerValidReport.structures` is optional because the projection is lock-gated: a closure that resolves to no crate yields no `structures/codegen.lock`, and the generated `runner.py` is valid on its own.
- **Dependency bump:** Raised `PIPELEX_PKG.version_constraint` to `>=0.39.0` to support the new codegen features.

### Fixed

- **Robust TOML parsing for bundle metadata:** The local runner now reads the bundle's `domain` and `main_pipe` via `smol-toml` instead of a brittle regex, fixing false "no domain/pipe declared" errors on valid TOML (single-quoted strings, quoted keys, comments).
- **Local `buildRunner` lock file requirement:** A local `buildRunner` no longer discards a valid generated `runner.py` just because `structures/codegen.lock` is missing.
- **Error domain tagging:** Invalid build verdicts are now tagged with `error_domain: validation` instead of `runner`, preventing agents from misfiling invalid closures as infrastructure/transport problems.
- **Diagnostic source stamping:** `mthds-agent inputs bundle <file> --content "..."` no longer stamps diagnostics with a filename whose bytes were overridden and not actually checked.
- **Runner return shape alignment:** The API runner and local `pipelex` runner now return the same envelope shape for `buildInputs`, both exposing the template under the `inputs` field.
- **Default format alignment:** The local runner now defaults `buildOutput`'s format to `schema` instead of `json`, matching the API runner.
- **Resolved pipe ref echoing:** The local runner now resolves the qualified ref itself and passes it explicitly, so the ref it reports back is the actual resolved ref rather than a bare code.
- **Nested structure artifacts:** The local `buildRunner` now walks the `structures/` projection recursively and reports each artifact under its path relative to `structures/`, instead of crashing (`EISDIR`) on a nested directory — pipelex's lock format allows multi-part relative artifact paths.
- **Loud failure on a missing `inputs` envelope key:** The local `buildInputs` now throws when the pipelex-agent JSON envelope lacks the `inputs` field, instead of silently returning an empty template under a valid verdict.
- **Invalid build closures emit `ValidateBundleError`:** `inputs bundle`/`inputs pipe` now surface an invalid closure with the produced-verdict `ValidateBundleError` envelope, matching `validate`, instead of the no-verdict `ValidationError` type.

## [v0.18.0] - 2026-07-10

### Added
- **Codex version detection** — Added a best-effort minimum-Codex-version check to `apply-config` and `doctor`, detecting the installed version via `codex --version` (with safe handling of the Windows `.cmd` shim).
- **Claude Code skills** — Updated `bump-required-versions` and `check-min-versions` to read and bump the new `MIN_CODEX_VERSION` floor alongside existing dependencies.

### Changed
- **(Breaking) Hook-disabling keys are now hard errors** — Setting `[features] hooks = false` (or its deprecated alias `codex_hooks = false`) disables ALL Codex hooks, so it now raises a conflict-style `ConfigError` in `apply-config`, `--check`, `--dry-run`, and `doctor`. Previously this was only a warning, which could make setup appear complete while the mthds hook never loaded. The stale `plugin_hooks = false` key is rejected the same way — not as an alias, but as an obsolete leftover: it was an independent opt-in for plugin-bundled hooks that disabled them on Codex ≤ 0.133 and is ignored since 0.134, so it must be removed by hand (`apply-config` never flips an explicit user choice).
- **Simplified `apply-config`** — The command no longer writes a hooks feature flag (`plugin_hooks = true`), since Codex enables hooks out of the box on every supported version (the opt-in key was removed in Codex 0.134). It now only merges `[sandbox_workspace_write] network_access = true` and sweeps obsolete hook entries.
- **Two-tiered Codex version validation** — Versions `< 0.131` trigger a hard `CODEX_HOOKS_UNAVAILABLE` error (plugin-bundled hooks cannot load at all), while versions `>= 0.131` but below the supported floor (`0.141.0`) trigger a `CODEX_VERSION_TOO_OLD` warning that fails `--check` but still lets hooks load best-effort.

### Fixed
- **Executable CLI binaries** — Published CLI binaries are now guaranteed to be executable: the `build` script sets the executable bit on every `bin` entry via a cross-platform Node script (`scripts/set-executable.mjs`), so the build also works on native Windows, and `prepare` now delegates to `build` so the bit is set on every publish path.

## [v0.17.0] - 2026-07-08

### Added

- **`mthds-agent inputs upload <file>`:** New subcommand under the `inputs` group that uploads a local file to pipelex storage and prints the returned `pipelex-storage://` URI. Built for environments where `inputs.json` must reference remote URIs only (e.g. the hosted build sandbox, whose filesystem is ephemeral and whose runner rejects local-path inputs); the uploaded file lands under the caller's `/assets/` prefix. Adds `uploadFile()` to `MthdsApiClient` — kept **off** the shared `Runner` interface because `POST /v1/upload` is non-contract and API-runner-only (a local pipelex runner has no upload route). Auth/size/server failures surface as the same typed `ApiResponseError` as the protocol surface; the content type is guessed from the file extension.

## [v0.16.0] - 2026-07-02

### Added

- **Config-dialect conformance fixture:** Added a shared fixture (`tests/fixtures/config-dialect-cases.json`), pinned by the workspace spec (`docs/specs/mthds-config-file.md`), so the TypeScript and Python parsers stay byte-identical. `parseDotenv` and `serializeDotenv` are now exported from `src/config/config.ts` and covered by a new unit suite (`tests/unit/config/config-dialect.test.ts`).

### Changed

- **BREAKING — Renamed `MTHDS_API_URL` to `MTHDS_BASE_URL`:** Aligns all naming layers (`baseUrl` config key, `base-url` CLI flag, `MTHDS_BASE_URL` env/file key) with the Python client. *Migration:* there is no read alias; an existing `MTHDS_API_URL` will be ignored, so re-set it with `mthds config set base-url <url>` and update local environment variables.
- **BREAKING — Renamed `MthdsApiClient` option `apiToken` to `apiKey`:** Matches the `MTHDS_API_KEY` environment variable it falls back to. *Migration:* update `new MthdsApiClient({ apiToken: "..." })` to `new MthdsApiClient({ apiKey: "..." })`; the `Authorization: Bearer` header behavior is unchanged.
- **Documentation:** Updated `README.md`, `CLI.md`, and architecture docs for the new `MTHDS_BASE_URL` and `apiKey` naming. Replaced the inline `@pipelex/sdk` example in `docs/run-lifecycle.md` with a link to the SDK's official docs to prevent drift.
- **Dependencies:** Bumped `axios` (1.18.1), `follow-redirects` (1.16.0), and `form-data` (4.0.6), and added `https-proxy-agent`.

### Fixed

- **Config file permissions:** `~/.mthds/config` is now written with owner-only permissions (`0600`) instead of relying on the default umask (typically world-readable `0644`), which exposed the stored `MTHDS_API_KEY`. `writeConfigFile` now sets the mode on creation and runs `chmodSync` to tighten pre-existing files.

## [v0.15.0] - 2026-06-30

### Changed — `MthdsApiClient.validate()` returns the standard's neutral verdict (breaking)

The Pipelex-API narrowing of the `/v1/validate` verdict is removed from `mthds`; the standard's client now returns the standard's neutral verdict. This is the MTHDS/Pipelex brand boundary applied to the validate surface — the Pipelex-branded narrowing belongs to the runtime SDK (`@pipelex/sdk`), not the standard package.

- **`MthdsApiClient.validate()` / `validateFiles()` now return the protocol's neutral `ValidationResult`** (`ValidationReport | InvalidValidationReport`) instead of `PipelexValidationResult`. The valid arm exposes only the `is_valid: true` discriminant (server-added structural artifacts — `bundle_blueprint`, `graph_spec`, `validated_pipes`, … — ride the extension index signature, preserved but untyped); the invalid arm exposes the standard `validation_errors[]` (`category` + `message`), `pending_signatures`, `is_runnable`, `message`. The wire is unchanged — only the static type narrows.
- **Removed from the public barrel:** `PipelexValidationReport`, `PipelexInvalidReport`, `PipelexValidationResult`, and the narrowing-only supporting types `ValidatedPipeEntry` and `DryRunStatus`. A consumer that wants the typed structural artifacts (or the closed-vocabulary `validation_errors[]` / the opt-in `rendered_markdown`) uses `@pipelex/sdk`'s `PipelexApiClient` / `PipelexValidationResult`.
- **Kept:** the neutral `Dict*` concretes (`DictStuff`, `DictWorkingMemory`, `DictPipeOutput`, `DictRunResultExecute`) and `ValidationErrorItem` / `ValidationErrorCategory` — the latter still type the **build routes'** `422` problem bodies (`ApiResponseError.validationErrors`). They are neutrally named, so no brand violation.

## [v0.14.0] - 2026-06-30

### Added

- **`mthds/errors` subpath export:** A new client-safe error taxonomy is published as the `mthds/errors` subpath (`src/errors.ts`). It re-exports the SDK's exception classes — `PipelineRequestError`, `ApiResponseError`, `ApiUnreachableError`, `ClientAuthenticationError`, `PipelineExecuteTimeoutError`, and `RunStillRunningError` — from a module whose import graph has no Node-only dependencies. Client/browser bundles (e.g. Next.js / Turbopack) can now `instanceof`-check these errors without statically pulling `MthdsApiClient`'s `config/` → `node:fs` graph, which previously broke client builds. The classes are identical to those on the top-level `mthds` barrel (both re-export from the same source modules, so they cannot drift).

## [v0.13.1] - 2026-06-28

### Changed
- **Minimum Node.js raised to `>=22`:** Bumped `engines.node` from `>=18` to `>=22`. Node 18 reached end-of-life in April 2025 and Node 20 in April 2026, so 22 is the lowest LTS line still in maintenance (until April 2027). CI now provisions Node 22 in `publish.yml` and `quality-checks.yml` to match. `engines` is advisory — npm only warns on a mismatched runtime unless the consumer sets `engine-strict` — so this won't hard-break existing installs.

## [v0.13.0] - 2026-06-28

This minor both exposes the pure protocol surface as a subpath (additive) and pulls the durable run-lifecycle out of `mthds-js` (breaking). They ship in one release: `0.13.0` was never published, so the run-lifecycle removal lands in the same minor as the subpath export instead of minting a separate `0.14.0`.

### Added — `mthds/protocol` subpath export

- **`mthds/protocol` subpath export:** The pure MTHDS Protocol surface (interface, wire models, request/options surface, abstract domain shapes, and the protocol-base `PipelineRequestError`) is now published as a dedicated `mthds/protocol` subpath via a new `src/protocol/index.ts` barrel. This lets downstream packages (notably `@pipelex/sdk`) import the protocol wire types without pulling in the runner/CLI surface. The barrel is import-pure (no `runners/`, `cli/`, `agent/`, `config/`), enforced by the existing `dependency-cruiser` `protocol-stays-pure` rule.

### Changed

- **Single-source protocol exports:** The top-level `mthds` barrel (`src/index.ts`) now re-exports the protocol surface wholesale from the `protocol/` barrel (`export * from "./protocol/index.js"`) instead of listing each protocol type itself, so the `.` and `./protocol` entry points cannot drift. This re-export change is itself additive — it doesn't alter the public surface of `mthds` (the removal below does).

### Removed — durable run-lifecycle pulled out of `mthds-js`

The durable run-lifecycle (poll a run by id) is a hosted-API extension, not part of the MTHDS Protocol. It now lives in the Pipelex runtime SDK (`@pipelex/sdk` / `pipelex-agent`) and has been removed from `mthds-js`. This is a breaking change to the public SDK surface.

- **SDK surface removed:** `MthdsApiClient.getRunStatus` / `getRunResult` / `waitForResult` / `startAndWaitForResult` and the `private` lifecycle plumbing (the `/v1/version` handshake feature-detection, the blocking-execute fallback). The `Runner` interface drops those four lifecycle members; `MthdsApiClient` and `PipelexRunner` no longer extend a shared `BaseRunner` (the `runners/base-runner.ts` composites and the `runners/api/runs.ts` lifecycle types + `pollUntilResult` loop are deleted).
- **Exceptions removed:** `RunFailedError`, `RunTimeoutError`, `RunLifecycleUnavailableError` are gone from the public barrel. `PipelineExecuteTimeoutError` and `RunStillRunningError` stay (transport/202-degrade errors), reworded to point at the durable run API now provided by `@pipelex/sdk` / `pipelex-agent`.
- **Types removed from the barrel:** `RunStatus`, `RunPublic`, `RunRead`, `RunResults`, `RunResultState`, `WaitForResultOptions`, and the `isTerminalRunStatus` / `isSuccessRunStatus` helpers. The protocol surface (`execute` / `start` / `validate` / `models` / `version`), the build helpers, the Pipelex-rich `validate` (`PipelexValidationResult`), and `DryRunStatus` are unchanged.
- **CLIs:** `mthds run` (API runner) now executes via the blocking `POST /v1/execute` instead of the durable start+poll. The durable `mthds-agent --runner api run` subcommands `run status`, `run result`, `run poll`, and the durable `run pipe` / `run bundle` were removed (`run start` — the protocol `POST /v1/start` — and the `run method` stub are kept). These removed agent commands are slated to return on a `pipelex-agent` bin over `@pipelex/sdk`.

## [v0.12.1] - 2026-06-22

### Changed
 - **Dependencies:** Bumped minimum `pipelex` (and `pipelex-agent`) to `>=0.35.1` and the minimum Claude Code mthds plugin version to `>=0.14.1`.
 - **Tests:** `plugin-version` test fixtures now derive their satisfying versions from `MIN_PLUGIN_VERSION` instead of hardcoded literals, so future floor bumps no longer require test edits.

## [v0.12.0] - 2026-06-19

### Added
 - **CLI `validate` command:** Added `--format` and `--error-format` options to choose between `markdown` (default) and `json` output. An out-of-vocabulary value (e.g. a typo) is rejected with a clear `ArgumentError` on the API runner rather than silently coerced to `markdown`.
 - **Server-rendered Markdown:** Added support for requesting Markdown (`render: ["markdown"]`) from the API. The CLI emits it verbatim to `stdout` on success or `stderr` on failure, ensuring parity with the local `pipelex-agent`.

### Changed
 - **Codex hook:** Now invokes the agent with `--format json --error-format json` and parses the structured JSON envelope (`is_valid`, `error_domain`, `validation_errors`) for block/warn decisions, replacing the fragile Markdown-grepping approach (and its legacy `stripErrorSourceSection` / `extractErrorDomain` utilities).
 - **`PipelexRunner` exit codes:** Refined to a strict 0/1/2 policy. Exit code `1` (invalid bundle) now returns a structured negative verdict instead of throwing; exceptions are reserved for exit codes `2+` or spawn failures.
 - **Dependencies:** Bumped minimum `pipelex` to `>=0.35.0` and the minimum plugin version to `>=0.14.0`.

## [v0.11.0] - 2026-06-17

### Added
 - **200-diagnostic `/validate` endpoint with discriminated union:** The `/validate` endpoint now returns a 200 status for both valid and invalid bundles via the `PipelexValidationResult` union, discriminated by `is_valid`. `is_valid: true` yields a `PipelexValidationReport` with structural artifacts (`bundle_blueprint`, `pipe_io_contracts`, `graph_spec`, etc.); `is_valid: false` yields a `PipelexInvalidReport` with structured `validation_errors[]` and runnability facts. An invalid bundle is now a produced verdict rather than a thrown error—only no-verdict conditions (malformed requests, auth issues, server faults) raise `ApiResponseError`.
 - **Per-content source tracking:** `MthdsApiClient.validate()` now accepts an optional `mthds_sources` array parallel to `mthds_contents`, enabling cross-file diagnostics to resolve and report the owning file.
 - **Explicit typing for `VersionInfo.implementation_version`:** Lets capability gating read the version directly instead of through an untyped index signature.
 - **`check-min-versions` Claude Code skill:** A new read-only skill (`.claude/skills/check-min-versions/SKILL.md`) reports the minimum required versions for the mthds plugin, pipelex, and pipelex-tools.
 - **Validation contract tests:** Added round-trip tests (`validation-contract.test.ts`) ensuring the TS types strictly match the wire boundary of the new 200-diagnostic response union.

### Changed
 - **Validation consumers use the discriminant:** All commands consuming `runner.validate()` (`mthds validate`, `mthds-agent validate`, `mthds install`) now check `report.is_valid === false` instead of catching 422 HTTP errors. Consequently, `ApiResponseError.validationErrors` only carries diagnostics for build routes (`/v1/build/*`); content validation errors no longer route through this exception.
 - **Agent envelope shapes aligned with the Pipelex Hosted API protocol:** For `--runner api validate bundle`, `agentError` now accepts optional `is_valid` and `validation_errors` extras to carry structured failures. For `models`, `/models` now uses the protocol's `models` list and drops the retired `presets` and `success` extras.
 - **Lenient Codex hook validation:** The Codex hook (Stage 3 / `apply_patch`) now passes `--allow-signatures` to `pipelex-agent validate bundle`, letting intermediate stepwise-refinement saves pass structural validation even with unimplemented `PipeSignature` placeholders.
 - **Local CLI runner output:** The local `PipelexRunner` now returns the minimal valid arm `{ is_valid: true }` on success instead of an empty object.
 - **Minimum dependency version bumps:** Claude Code mthds plugin `>=0.12.0` → `>=0.13.0`; `pipelex` (and `pipelex-agent`) `>=0.30.2` → `>=0.32.1`; `pipelex-tools` (`plxt`) `>=0.4.0` → `>=0.6.0`.
 - **Documentation:** Updated `README.md` and `docs/architecture.md` to reflect the 200-diagnostic validation surface, the discriminated union types, and the `mthds_sources` parameter.

### Removed
 - **Retired the `success` extra on the models surface:** `/models` consumers now read the protocol's `models` list (the `presets` / `success` extras are gone). Validation is discriminated on `is_valid`; the agent CLI's own `success` / `error` envelope is unchanged — a valid verdict still rides `success: true`.


## [v0.10.0] - 2026-06-12

### Changed — structural split: `protocol/` ⊥ `runners/` (exact mirror of mthds-python)

The SDK is physically reorganized so the pure MTHDS Protocol (the interface + wire models) is separated from the runner implementations, mirroring `mthds-python`'s `mthds/protocol/` ⊥ `mthds/runners/` tree. There is no backward compatibility — import paths change.

- **`mthds/client/*` is gone — new module layout.** The protocol interface and wire models now live in `src/protocol/` (`protocol.ts`, `models.ts`, `options.ts`, `pipeline_inputs.ts`, `pipe_output.ts`, `exceptions.ts`, plus the abstract domain hierarchy `concept.ts`, `stuff.ts`, `working_memory.ts`); the API client/runner, run-lifecycle polling, Dict-serialized concretes, and transport errors live in `src/runners/api/` (`client.ts`, `runs.ts`, `models.ts`, `exceptions.ts`); the local CLI runner lives in `src/runners/pipelex/runner.ts`. The public package barrel (`mthds`) re-exports the same surface from the new locations — only deep imports (`mthds/client/*`, never a documented entry point) break. A new `.dependency-cruiser.cjs` rule (run in `make check`) enforces that `protocol/` imports nothing from `runners/`/`cli/`/`agent/`/`config/`.
- **`protocol/` is the full exact mirror of `mthds-python/mthds/protocol/`.** Added the abstract domain shapes the protocol layer carries in python: `ConceptAbstract` (`concept.ts`), `StuffAbstract`/`StuffContentAbstract` (`stuff.ts`), `WorkingMemoryAbstract` (`working_memory.ts`), and `PipeOutputAbstract<TWorkingMemory>` (`pipe_output.ts`) — all exported so consumers import them from `mthds` instead of redefining them. `StuffContentOrData` regains its `StuffContentAbstract` members (mirroring python). The runner-side `DictPipeOutput` is realigned to python's `DictPipeOutputAbstract` shape `{working_memory, pipeline_run_id}` (dropped the never-populated `graph_spec`; the hosted graph artifact rides the durable `/v1/runs/{id}/results` payload, not `pipe_output`).
- **`MTHDS_PROTOCOL_VERSION` is `0.6.0`** (the MTHDS standard version), aligned with `mthds-protocol.openapi.yaml`, the `pipelex` runtime, and `mthds-python` (was a stale `0.1.0`).
- **`RunResult` is split into `RunResultExecute<T>` and `RunResultStart`.** `execute` returns `RunResultExecute<PipeOutputT>{pipeline_run_id, pipe_output}` (output always present — a completed run has output); `start` returns `RunResultStart{pipeline_run_id}` (id only — a started run has no output yet). Both are extension-open via an index signature (`state`, `created_at`, `finished_at`, `main_stuff_name` are implementation extension fields, never named by the SDK). **`MTHDSProtocol` is now generic in the pipe-output type (`MTHDSProtocol<PipeOutputT>`)** — the mechanism that keeps `protocol/` free of the runner-side `DictPipeOutput` concrete (the default `DictRunResultExecute = RunResultExecute<DictPipeOutput>` binding lives in `runners/api/models.ts`). `start`'s return type changing from `RunResult` to `RunResultStart` is an interface-signature change.
- **The API runner IS one client class.** `ApiRunner` is deleted; `MthdsApiClient` now `extends BaseRunner implements Runner` and is the API runner directly — `pipelex-app` uses it as a protocol client, the CLI gets it via `createRunner()`. The client's duplicate `waitForResult`/`startAndWait` are removed in favor of `BaseRunner`'s `waitForResult`/`startAndWaitForResult` composites; the bare-runner blocking-execute fallback (the `/v1/version` handshake) moves onto the client's `startAndWaitForResult` override.
- **Discovery models slimmed to their protocol base, extension-open.** `ModelDeck` base is `{models}` (`aliases`/`waterfalls` are extension fields); `VersionInfo` base is `{protocol_version, runner_version?}` (`implementation`/`implementation_version`/`runtime_version` are extension fields, read via the index signature — the bare-runner `/version` handshake still works); `ValidationReport` is extension-only. Implementations may return more; the extra fields are preserved, never named by the SDK.
- **Request-side `pipeline_run_id` dropped from the protocol surface.** It is not a protocol argument: `StartRequest`/`StartOptions` no longer name it and the client no longer forwards it as a named option. A server that accepts a client-supplied run identifier defines it as an extension arg — pass it through `extra` like any other. The `pipeline_run_id` in responses is unchanged and always authoritative.
- **Extension args removed from the SDK; generic `extra` passthrough.** The SDK carries the MTHDS Protocol's basic arguments only — server-specific extension args never appear in it, not even as named options. Both `execute` and `start` accept the generic `extra` option: any server-specific arg merges into the request body as a top-level property and the server that defines it handles it (protocol args inside `extra` are rejected client-side). The SDK and CLI never name a server-specific arg: there is no `method_id` (or any hosted selector) anywhere in mthds-js — exactly like mthds-python. The `mthds-agent run start` CLI takes a generic `--extra <json>` flag whose object is forwarded verbatim as `extra` (e.g. `--extra '{"method_id":"…"}'` for a stored-method run, or `callback_urls`, etc.).

> **n8n drift:** `n8n-nodes-pipelex` mirrors these wire shapes by hand (it builds against the public API only, no SDK dependency). The run-response split and slimmed discovery models land there separately with `09-n8n-nodes-pipelex.md` — not in this PR.

### BREAKING — MTHDS Protocol unification (one API, one base URL)

This release aligns the SDK and CLIs with the MTHDS Protocol (`mthds-protocol.openapi.yaml`): one public API per hostname, every endpoint composed as `{base}/v1/{endpoint}`. There is no backward compatibility (transition by migration, not aliases).

- **Single base URL.** `runnerUrl`/`PIPELEX_RUNNER_URL` + `platformUrl`/`PIPELEX_PLATFORM_URL` are replaced by ONE `base-url` config key / `MTHDS_API_URL` env var — the **host only, no version prefix** (hosted default `https://api.pipelex.com`; self-hosted e.g. `http://localhost:8081`). `PIPELEX_API_KEY` is replaced by `MTHDS_API_KEY`. The "platform follows runner" auto-coupling logic is deleted — there is nothing left to couple. There is NO legacy support at all — the `PIPELEX_*` keys are simply gone (not aliased, not detected, no migration hint); only the canonical `MTHDS_*` keys in `~/.mthds/config` are read. `mthds setup runner api` now asks for one base URL; `mthds-agent runner setup api` takes `--base-url` instead of `--runner-url`/`--platform-url`.
- **`MTHDSProtocol` interface.** `RunnerProtocol` is replaced by `MTHDSProtocol` — the standard's five methods: `execute` (`POST /v1/execute`), `start` (`POST /v1/start`), `validate` (`POST /v1/validate`), `models` (`GET /v1/models`), `version` (`GET /v1/version`). The `Runner` interface now extends it, adding the Pipelex build extensions (`buildInputs`/`buildOutput`/`buildRunner`/`concept`/`pipeSpec` → `/v1/build/*`) and the run-lifecycle feature (`getRunStatus`/`getRunResult`/`waitForResult`/`startAndWaitForResult`) — explicitly a hosted extension, NOT protocol.
- **Client method renames.** `executePipeline` → `execute`; `startPipeline` + `startRun` → one `start` (accepts `pipeline_run_id` — bare-runner-only, the Pipelex Hosted API rejects a client-supplied run id with 422 — plus the generic `extra` extension passthrough: server-specific args merge into the request body and the server that defines them handles them); `getRun` → `getRunStatus` (`GET /v1/runs/{id}/status`); `getResult` → `getRunResult` (`GET /v1/runs/{id}/results`); `pipelex_version` → `version()` (`GET /v1/version`, returning the protocol `VersionInfo` handshake). `hasPlatform()` is deleted — with one base URL, lifecycle availability is decided by the `/v1/version` handshake plus the bare-runner 404 mapping. `ApiRunner` constructor is now `(baseUrl?, apiKey?)`.
- **Wire shape renames (D1).** `pipeline_run_id` (unchanged — D1 revision keeps the id name) and `pipeline_state` → `state` across all request/response models (`RunRequest`, `StartRequest`, `RunResult`, `StartAck`, `RunPublic`, `RunRead`, `RunResults`, `RunResultState`) and the agent CLI JSON envelopes. The stale `dynamic_output_concept_code` field is fixed to the server's actual `dynamic_output_concept_ref` everywhere. Type renames to spec vocabulary: `PipelineRequest` → `RunRequest`, `PipelineExecuteResponse` → `RunResult`, `PipelineStartResponse` → `StartAck`, `ExecutePipelineOptions` → `RunOptions`, `StartRunOptions` → `StartOptions` (now `= StartRequest`), run-artifacts `RunResult` → `RunResults`, `PipelineState` → `RunState` (the protocol's six values). New protocol discovery types: `VersionInfo`, `ValidationReport`, `ModelDeck`/`ModelInfo`/`ModelCategory` (`src/client/protocol-models.ts`).
- **New typed errors.** `RunStillRunningError` — `execute()` maps the protocol's optional `202 + StartAck` degrade to a typed error carrying `runId`, `retryAfterSeconds`, and `location` (defensive: hosted doesn't emit 202 today, the protocol permits it). `RunLifecycleUnavailableError` — a `/v1/runs/*` 404 WITHOUT a structured `code` field (a bare runner serving Starlette's default body) now raises a clear "run polling is a hosted-API extension" error instead of a generic 404, mirroring mthds-python.
- **API `checkModel` deleted.** The `check-model` route never existed on any deployed runner — `ApiRunner.checkModel` had always 404'd. `check-model` stays a LOCAL capability of `PipelexRunner` only (off the shared `Runner` interface); `mthds-agent check-model` on the API runner now errors cleanly pointing at `--runner pipelex`.
- **Protocol-shaped `validate`.** `validate(mthdsContents, allowSignatures?)` returns the protocol `ValidationReport` on success and throws on an invalid bundle (HTTP 422 problem). `mthds-agent validate method`/bare-pipe-code targets error cleanly on the API runner (the protocol validate takes bundle contents, not URLs); `mthds install` validates each method's bundle contents in one call instead of per-pipe `method_url` calls. `models(category?)` takes a single protocol category filter (`llm`, `extract`, `img_gen`, `search`) and returns the protocol `ModelDeck`; `PipelexRunner` maps the local CLI's legacy shape onto it.
- **Minimum server requirement.** Every endpoint now lives under `/v1`: the Pipelex Hosted API requires the `/v1` gateway cutover, and a self-hosted deployment requires an OSS `pipelex-api` image that mounts its API at `/v1` (replacing `/api/v1`). A self-hoster upgrading the SDK first 404s on every call — including the `/v1/version` handshake itself. Upgrade the runner image first.

## [v0.9.0] - 2026-05-26

### Added

- **Remote upstream version probes in `mthds-agent update-check`.** Closes the "silent when both stale" gap in the env-check: previously, when a user was behind on both `mthds-agent` (npm) and the `mthds` plugin (Claude/Codex cache), the existing local floor checks all agreed with each other and nothing surfaced. `runFreshChecks` now calls `fetchLatestMthdsAgentNpm()` and `fetchLatestPluginMarketplace()` in parallel (2s timeout each, native `fetch` with `AbortController`) and overlays any upstream-newer version onto the existing `mthds_agent` / `plugin` entries of the payload, which then flows through the unchanged `UPGRADE_AVAILABLE` signal — no new stdout shape, no skill-side wiring change. When the local plugin floor (`MIN_PLUGIN_VERSION`) and upstream both flag the plugin outdated, the higher of the two thresholds wins so the user-facing `r` is always the more demanding requirement. New module `src/agent/remote-version.ts`; both probes return `null` on any failure (timeout, network, non-2xx, malformed JSON, missing field) so the rest of update-check degrades silently. Results are cached for 24h in a new `~/.mthds/state/last-remote-fetch` file with the same primary→`$TMPDIR` fallback policy as the binary cache; partial probe failures preserve the prior value for the failing field via a TTL-bypassing `readRemoteCacheRaw()`, so a brief network blip doesn't blank out a previously-known upstream version. No new config flag — the existing `cfg.updateCheck` master switch gates the whole remote layer too. The npm endpoint is `https://registry.npmjs.org/mthds/latest`; the plugin endpoint is `https://raw.githubusercontent.com/mthds-ai/mthds-plugins/main/.claude-plugin/marketplace.json` (reads global `metadata.version`).
- **Explicit `UP_TO_DATE` line on success.** `update-check` previously stayed silent when everything was current, which the skill preamble rule conflated with "no output" (a broken env-check). It now emits a terse `UP_TO_DATE mthds-agent=X.Y.Z plxt=X.Y.Z [pipelex-agent=X.Y.Z] [plugin=X.Y.Z]\n` so the preamble can distinguish a clean env-check from a script bug. Optional fields are omitted entirely rather than written as `=null`. Emitted from every silent-return UP_TO_DATE site except snooze (snooze means "user asked for quiet; respect it") and the `JUST_UPGRADED` path (which already carries the informational versions). When the user has explicitly disabled update-check via `mthds-agent config set update-check false`, the disabled-state signal is its own variant: `UP_TO_DATE update-check=disabled\n` — without this, the new preamble's "no output → WARN" rule would fire perpetually on every skill run for users who deliberately opted out. The skill-side rule split lives in mthds-plugins 0.12.0.

### Changed

- **Minimum required mthds plugin version bumped to `0.12.0`** (was `0.11.3`). `mthds-agent` running inside Claude Code or Codex with an older plugin will report `outdated` from `update-check` and emit `PLUGIN_UPDATE_AVAILABLE` from bootstrap. The new plugin floor ratchets with the preamble-rule split shipped in mthds-plugins 0.12.0.

## [v0.8.1] - 2026-05-26

### Added

- **Codex hook now runs Stage 3 (`pipelex-agent validate bundle`).** The PostToolUse(apply_patch) hook in `mthds-agent codex hook` previously stopped after `plxt lint` + `plxt fmt`; semantic validation was disabled because earlier pipelex builds eagerly fetched remote config on startup, which the Codex sandbox blocks. Pipelex's `validate bundle` path is offline-safe (no gateway or remote-config fetch), so Stage 3 is now enabled and brings Codex to parity with the Claude Code hook in `mthds-plugins` v0.11.3. Markdown stderr from pipelex is the canonical agent-facing artifact: input-domain (and unknown / missing-domain — default to block for safety) errors emit `{"decision":"block","reason":<markdown>}` so the agent revises the bundle; `config` / `runtime` domain errors emit `{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":<markdown>}}` so the agent is informed but does not edit the file (environment issue). The `## Error source` stack-trace section is stripped before the markdown reaches the agent (stopgap for users on pipelex < 0.30.2 — 0.30.2 already drops the section, so this becomes a no-op once the floor is bumped). `additionalContext` is truncated to ~9500 chars with a `[truncated, N chars omitted]` marker. When several `.mthds` files in one apply_patch produce mixed outcomes, block wins: a single block payload is emitted and any warnings are deferred to the next iteration.

### Changed

- **Minimum required pipelex/pipelex-agent version bumped to `>=0.30.2`** (was `>=0.30.0`). Pipelex 0.30.1 silences every Python logger on `pipelex-agent`'s stderr regardless of user TOML — a user setting `package_log_levels.pipelex = "DEBUG"` (or a transitive dep configuring `anthropic` / `httpx` / `botocore` / `openai` loggers) can no longer corrupt the structured stderr envelope that `PipelexRunner` parses on the validate hook.
- **Minimum required mthds plugin version bumped to `0.11.3`** (was `0.11.0`). `mthds-agent` running inside Claude Code or Codex with an older plugin will report `outdated` from `update-check` and emit `PLUGIN_UPDATE_AVAILABLE` from bootstrap.

### Fixed

- **`mthds-agent` no longer forwards `--log-level` to `pipelex-agent`.** Pipelex 0.30.1 removed the flag from `pipelex-agent` (log suppression is unconditional by design), so the catch-all passthrough — which previously kept `--log-level` so it could reach `pipelex-agent` — would have surfaced an "unknown option" error on invocations like `mthds-agent --log-level DEBUG models`. The flag is now stripped in `extractArgsForPipelexAgent` (both `--log-level <value>` and `--log-level=<value>` forms) alongside `--runner` and `--auto-install`. The run/validate paths already stripped it; this closes the gap on every other pipelex-runner command. `--log-level` remains accepted at the mthds-agent surface as a silent no-op so existing scripts keep working — for verbose debugging, use the human `pipelex` CLI, which honors the user's TOML log config.

## [v0.8.0] - 2026-05-25

### Added

- **Durable run lifecycle on `MthdsApiClient` — `startRun` / `getRun` / `getResult` / `waitForResult`.** Long pipeline runs outlive the API Gateway's 30s ceiling, so the SDK now submits a run on the platform surface (`POST /platform/v1/runs`) and polls a self-healing endpoint by bare `pipeline_run_id` (`GET /platform/v1/runs/by-id/{pipeline_run_id}` and `…/result`) until the run reaches a terminal state. `getResult` maps the platform's poll semantics (HTTP 202 / 200 / 409) to a discriminated `RunResultState`; `waitForResult` honors the server's `Retry-After`, an `AbortSignal`, and a timeout (throwing `RunTimeoutError` without cancelling the run). New `RunFailedError` / `RunTimeoutError` exceptions.
- **Clear timeout error on the blocking `executePipeline`.** When a synchronous run exceeds the Pipelex public API's ~30s gateway ceiling, `MthdsApiClient.executePipeline` now raises `PipelineExecuteTimeoutError` — a message that explains the 30s limit and points to the durable path (`startRun()` + `waitForResult()`, or `mthds-agent run start` + `run poll`) — instead of a cryptic `503 Service Unavailable`. A fast `503` (runner genuinely down) stays an ordinary `ApiResponseError`.
- **`StartRunOptions` mirrors the runner's full ad-hoc input surface.** `pipe_code` is optional (provide `pipe_code` **or** `mthds_contents` — with `mthds_contents` only, the runner resolves the pipe from the bundle's `main_pipe`), plus `output_name`, `output_multiplicity`, and `dynamic_output_concept_ref`, all forwarded through the platform to the runner. Exposed on `mthds-agent run start` as `--output-name` / `--output-multiplicity` / `--dynamic-output`.
- **Agent run commands — `mthds-agent run start` / `run status` / `run result` / `run poll`.** Because all run state lives behind `pipeline_run_id` (DynamoDB + Temporal), an agent can `start` a run, disconnect, and later resume with `status` / `result` / `poll`. `run poll` is Ctrl-C-safe — SIGINT stops waiting without cancelling the run and reports it as resumable by id.

### Changed

- **`Runner` surface reshaped around primitives + composites.** The run lifecycle is now three primitives — `start(options)` (was `startRun`), `getRun(runId)`, `getResult(runId)` — plus two composites provided once by a new `BaseRunner`: `waitForResult(runId)` (poll an already-started run to completion) and `startAndWaitForResult(options)` (start, then wait — the one-call convenience). The redundant `execute()` and the `RunnerProtocol` methods (`executePipeline` / `startPipeline`) are **removed from the `Runner` interface** — the blocking wire calls live on `MthdsApiClient` only. The API runner routes `startAndWaitForResult()` through the durable start+poll path (returning `main_stuff` + `graph_spec`), falling back self-hosted to the runner's blocking `/pipeline/execute` (native `pipe_output`); the local `pipelex` runner supports `startAndWaitForResult` (blocking, in-process) but not the granular durable primitives. The granular durable primitives are **platform-only** — there is no runner fallback, so without a platform URL they fail fast with a clear hosted-only error instead of hitting a runner endpoint that has no run store. The poll/Retry-After/abort/timeout loop is now a single shared `pollUntilResult()` in `client/runs.ts` that both `MthdsApiClient.waitForResult` and `BaseRunner.waitForResult` delegate to, so the behavior can never drift between the wire client and the runner layer.

### Fixed

- **Fixed five broken `JSON.parse` paths in `PipelexRunner` (local CLI runner).** `checkModel()` and `models()` now pass `--format json` explicitly to `pipelex-agent` — these commands have defaulted to markdown output since before v0.29.0, so parsing their stdout as JSON was silently broken. `concept()` and `pipeSpec()` no longer attempt `JSON.parse` on raw TOML output — they synthesize the expected response wrapper from the command's TOML stdout. `buildOutput()` now writes to a temp file via `-o` and reads it back, matching the pattern already used by `buildRunner()`, instead of parsing stdout which contains status messages rather than JSON.

### Changed

- **Minimum required pipelex/pipelex-agent version bumped to `>=0.30.0`** (was `>=0.28.0`). Pipelex 0.30.0 fixes log routing to stderr (was stdout, breaking JSON consumers). Pipelex 0.29.0 breaking changes that propagate through the passthrough: (a) agent CLI `run` / `validate` / `init` now default to markdown output — add `--format json` for structured output; (b) `pipelex-agent validate bundle --format` renamed to `--graph-format`.

## [v0.7.1] - 2026-05-17

### Fixed

- **`mthds-agent codex apply-config` now hard-errors on an unreadable `~/.codex/hooks.json`.** A `hooks.json` that cannot be read or parsed leaves `apply-config` unable to confirm that no obsolete entry double-fires the validation hook. `apply-config --check` already treated that as a hard failure, so the apply path now does too — the two modes no longer report opposite verdicts (and opposite exit codes) for the same state. Required `config.toml` keys are still written first, so re-running `apply-config` converges the config once the file is hand-fixed. `apply-config --check` also now reports `WOULD_APPLY` (not `ALREADY_OK`) when a parse error is present, since a real apply would surface a hard error.

### Changed

- **State writes share a single `writeWithFallback` helper.** The try-primary-then-fallback policy — write to `~/.mthds/state/`, retry in the `$TMPDIR` fallback directory only on sandbox/permission errors — is now owned by one function in `update-cache.ts` and reused by the cache, upgrade-marker, and snooze writers. `snooze.ts` no longer re-derives the state-directory paths or the sandbox-error set; it imports the exported `STATE_DIR`, `FALLBACK_DIR`, and `MS_PER_MINUTE` constants. No behavior change for callers.
- **`~/.mthds/state/` is kept private (mode `0o700`).** The primary state directory is created at — and, when it already exists, `chmod`-ed back to — owner-only permissions on every write. `mkdirSync`'s `mode` applies only on creation, so a directory left world-traversable by an older version is corrected rather than staying public.

### Security

- **The `$TMPDIR` fallback state directory is hardened against `/tmp` symlink/TOCTOU tampering.** It is now named per-uid (`mthds-agent-<uid>`) and validated before every use: the fallback is refused — and silently skipped, so state is simply not cached that run — when the directory is a symlink, is owned by another user, is not a directory, or sits in a world-writable `$TMPDIR` that lacks the sticky bit. Once a real owner-only directory exists under a sticky parent it stays trustworthy, and the result is memoized. All fallback file writes additionally open with `O_NOFOLLOW`, so a symlink planted as the target file is rejected (`ELOOP`) instead of followed. This closes the window in which a different-uid local attacker could pre-create the predictable fallback path to redirect or read agent state. (A same-uid attacker is out of scope — POSIX permissions cannot defend a uid against itself; `~/.mthds/state/` is unaffected, being outside the shared-`/tmp` attack surface.)

## [v0.7.0] - 2026-05-15

### Changed

- **`mthds-agent codex apply-config` now configures `~/.codex/` end-to-end for the mthds plugin.** It still merges `[sandbox_workspace_write] network_access = true`, and now also merges `[features] plugin_hooks = true` — the key Codex requires to discover the validation hook bundled in the mthds plugin manifest. Both keys are added additively; a key explicitly set to a conflicting value is reported as a clear error instead of silently producing a duplicate-key file. `apply-config` additionally removes any obsolete `PostToolUse`/`Stop` entry left in `~/.codex/hooks.json` by the retired `install-hook`, so the plugin-bundled hook never fires twice. `--check` and `mthds-agent doctor` flag a missing required key, a conflicting key, and a leftover hook entry.
- **Minimum required mthds plugin version bumped to `0.11.0`** (was `0.10.3`). Plugin `0.11.0` is the first release to bundle the Codex validation hook in its manifest; earlier plugins relied on `install-hook`, which this release removes. `mthds-agent` running under Codex or Claude Code with an older plugin reports `outdated` from `update-check` and emits `PLUGIN_UPDATE_AVAILABLE` from bootstrap.

### Removed

- **`mthds-agent codex install-hook`.** **Breaking.** The `.mthds` validation hook now ships inside the mthds plugin (`hooks/codex-hooks.json`, referenced from the Codex plugin manifest) and is discovered by Codex directly — no per-user wiring step. Requires Codex 0.130+ with `[features] plugin_hooks = true`, which `apply-config` sets. The standalone command that merged a `PostToolUse(apply_patch)` entry into `~/.codex/hooks.json` is gone; `apply-config` sweeps any entry it left behind. The Codex install flow drops a step — `mthds-agent codex apply-config` alone replaces `install-hook && apply-config`.

## [v0.6.5] - 2026-05-12

### Fixed

- **`just-upgraded-from` marker now falls back to `$TMPDIR/mthds-agent/` when `~/.mthds/state/` is unwritable.** Mirrors the fix v0.6.3 applied to the update-check cache: under Codex's `workspaceWrite` sandbox the home dir is read-only, so the marker write previously hit EPERM and the "just upgraded" announcement never fired. `mthds-agent upgrade` and `mthds-agent bootstrap` now go through `writeUpgradeMarker()` which tries the primary path first and falls back to `$TMPDIR` on sandbox errors. Write failures emit a one-shot stderr warning per process instead of throwing.
- **Stuck markers no longer replay forever.** Previously, if the marker was written in a non-sandboxed session and the next `update-check` ran in a sandboxed session that couldn't `unlinkSync` it, the announcement re-fired on every subsequent invocation. `readAndClearUpgradeMarker()` now (a) ignores markers older than 60 minutes — well past the seconds-scale skill flow that consumes them — and (b) falls through to overwriting the file with empty content when `unlink` fails, so the next read parses as invalid JSON and returns null. Both primary and fallback paths are inspected on read (newer mtime wins) and both are cleaned up on every consume, so a stuck marker stops replaying as soon as either directory becomes writable.
- **`update-snoozed` state now falls back to `$TMPDIR/mthds-agent/` when `~/.mthds/state/` is unwritable.** Same sandbox class as the cache and marker fixes above: under Codex's `workspaceWrite` sandbox, `writeSnooze()` previously hit EPERM on the home dir and only warned to stderr, so `mthds-agent update-check --snooze` silently failed to register the snooze and the next invocation re-announced the upgrade. `writeSnooze()` now uses the shared `writeFileAt` / `SANDBOX_WRITE_ERRORS` helpers from `update-cache.ts`, trying the primary path first and falling back to `$TMPDIR` on sandbox errors. `readSnooze()` inspects both paths and prefers the newer mtime, so escalation from level 1 → 2 → 3 stays correct when sessions move between sandboxed and non-sandboxed contexts. `clearSnooze()` cleans up both paths and, when `unlinkSync` is blocked, overwrites with empty content so the parser rejects it on next read. Write and clear failures emit at most one stderr warning per process.

### Changed

- **`update-check.ts` no longer touches `node:fs` directly for the upgrade marker.** The `readAndClearUpgradeMarker()` logic moved into `update-cache.ts` alongside `writeUpgradeMarker()`, so the sandbox-aware primary/fallback layout has a single owner. `STATE_DIR` and `ensureStateDir` are no longer exported. `writeFileAt`, `invalidateFileAt`, `SANDBOX_WRITE_ERRORS`, and the `WriteAttempt` interface are now exported so `snooze.ts` can reuse the same dual-path machinery.

## [v0.6.4] - 2026-05-12

### Changed

- **Minimum required mthds plugin version bumped to `0.10.3`** (was `0.10.2`). `mthds-agent` running inside Claude Code or Codex with an older plugin will report `outdated` from `update-check` and emit `PLUGIN_UPDATE_AVAILABLE` from bootstrap.

### Fixed

- **`detectHost()` now trusts `CLAUDECODE=1` without requiring `installed_plugins.json` to exist.** Previously the function only returned `"claude"` when both `CLAUDECODE=1` was set *and* `~/.claude/plugins/installed_plugins.json` existed, so a Claude Code session with no plugins installed yet (fresh install, or a session that never ran an install) would fall through to the Codex cache check. On a machine with a leftover Codex cache directory that surfaced the wrong upgrade command (e.g. `/plugins install mthds`) to a Claude Code user. `CLAUDECODE=1` is a runtime signal Claude Code sets itself — if it's present we are definitively inside Claude Code, and `checkPluginVersion("claude")` correctly returns `null` when no registry file exists, so nothing spurious is emitted.
- **`readCache()` now picks the most recently written cache file when both primary and fallback exist.** Previously the reader always preferred `~/.mthds/state/last-update-check`, so a stale snapshot from a pre-sandbox session could shadow a fresh `$TMPDIR/mthds-agent/last-update-check` written by the current sandboxed session. The reader now compares mtimes and returns the newer of the two; single-cache cases are unaffected.

## [v0.6.3] - 2026-05-12

### Changed

- **Minimum required pipelex version bumped to `0.27.0`** (was `0.26.1`). Applies to both the `pipelex` and `pipelex-agent` binaries — `mthds-agent` will report `outdated` and emit `UPGRADE_AVAILABLE` from `update-check` when an older version is on PATH.
- **Minimum required mthds plugin version bumped to `0.10.2`** (was `0.10.1`). `mthds-agent` running inside Claude Code or Codex with an older plugin will now report `outdated` from `update-check` and emit `PLUGIN_UPDATE_AVAILABLE` from bootstrap.

### Fixed

- **`mthds-agent` now detects the Codex plugin install when running under Codex.** Previously `plugin-version.ts` only read `~/.claude/plugins/installed_plugins.json`, so a user with the Codex plugin installed at v0.10.1 but a stale Claude install at v0.10.0 saw the agent report `plugin: outdated 0.10.0, required >=0.10.1`. Detection now picks the host via `$CODEX_HOME` env var → `~/.codex/plugins/cache/` existence → `~/.claude/plugins/installed_plugins.json` existence, and reads the appropriate registry. The Codex registry is the directory-name-as-version layout at `$CODEX_HOME/plugins/cache/mthds-plugins/<plugin>/<version>/.codex-plugin/plugin.json`; the plugin manifest's `version` field takes precedence over the directory name when both are present. Codex's `local` dev sentinel is treated like `unknown` (no nag).
- **`PLUGIN_UPDATE_AVAILABLE` now emits the right upgrade command per host.** Codex sessions see `/plugins install mthds` (the Codex slash command); Claude Code sessions continue to see `claude plugin install mthds@mthds-plugins`. The emitted JSON also includes a new `host` field (`"claude" | "codex"`) so skill docs / preambles can render host-specific instructions. The event is only emitted when a host is detected, so there is no null case.
- **`update-cache.ts` falls back to `$TMPDIR/mthds-agent/last-update-check` when `~/.mthds/state/` is unwritable.** Codex's `workspaceWrite` sandbox permits writes only under cwd, configured roots, and `$TMPDIR`, so writes to the user's home dir hit EPERM from Seatbelt — not a filesystem permission the user can grant. The cache reader now prefers the primary path and falls through to the fallback. `clearCache()` removes both paths. When both writes fail the warning fires at most once per process instead of on every invocation.
- **`detectHost()` now uses `CLAUDECODE=1` as a runtime tiebreaker** when both the Codex cache and the Claude registry are present on disk. Previously the function returned `"codex"` whenever the Codex cache directory existed, which misclassified Claude Code sessions on machines where both hosts had been used. `CLAUDECODE=1` is set by Claude Code itself (not something a user would export in a shell profile), so it disambiguates the two-host case without false positives. Single-host machines are unaffected.
- **`readCodexPluginVersion()` falls back to `mthds-dev` when `mthds` contains only non-semver subdirectories.** Previously a single unparseable directory name under `mthds` made the function return `null` immediately, skipping the `mthds-dev` candidate entirely. The loop now `continue`s to the next plugin name, and a new `sawUnparseableDirs` flag ensures the final return is still `null` (not `missing`) when every candidate has only unrecognized version layouts — we don't want to tell the user to reinstall a plugin we just couldn't parse.

### Changed

- **`plugin-version.ts` API**. The `PLUGIN_UPDATE_CMD` constant export is replaced by `pluginUpdateCommand(host)`. New exports: `detectHost()`, `readCodexPluginVersion()`, and a `PluginHost` type. `checkPluginVersion()` accepts an optional `host` argument so callers that already detected the host can avoid the duplicate work. Internal callers `bootstrap.ts` (passes an explicit host) and `update-check.ts` (relies on the default-detect path) are unchanged in shape.

## [v0.6.2] - 2026-05-05

### Changed

- **Minimum required pipelex version bumped to `0.26.1`** (was `0.26.0`). Applies to both the `pipelex` and `pipelex-agent` binaries — `mthds-agent` will report `outdated` and emit `UPGRADE_AVAILABLE` from `update-check` when an older version is on PATH.
- **Minimum required mthds plugin version bumped to `0.10.1`** (was `0.10.0`). `mthds-agent` running inside Claude Code with an older plugin will now report `outdated` from `update-check` and emit `PLUGIN_UPDATE_AVAILABLE` from bootstrap.
- **`mthds-agent doctor` now reports outdated runtime binaries as `error` severity** (was `warning`). Outdated `pipelex`, `pipelex-agent`, or `plxt` therefore makes `doctor` exit unhealthy, surfacing version drift more loudly. Tests for the doctor command updated accordingly.

## [v0.6.1] - 2026-05-05

### Changed

- **Minimum required pipelex version bumped to `0.26.0`** (was `0.25.0`). Applies to both the `pipelex` and `pipelex-agent` binaries — `mthds-agent` will report `outdated` and emit `UPGRADE_AVAILABLE` from `update-check` when an older version is on PATH.

## [v0.6.0] - 2026-04-30

### Added

- **`ApiUnreachableError` and `ApiResponseError` — typed subclasses of `PipelineRequestError`** with structured fields, so consumers can render meaningful error UIs without parsing message strings. `ApiUnreachableError` carries `apiUrl` and a `code` (`ECONNREFUSED`, `ENOTFOUND`, `ETIMEDOUT`, `EAI_AGAIN`, `ABORT_TIMEOUT`); `ApiResponseError` carries `apiUrl`, `status`, `statusText`, `responseBody`, `errorType` and `serverMessage` (the latter two parsed from the API's `{"detail": {"error_type", "message"}}` and `{"detail": "..."}` shapes).

### Changed

- **`MthdsApiClient.makeApiCall` now wraps fetch failures in `ApiUnreachableError` and non-2xx HTTP responses in `ApiResponseError`.** **Behavior change** — previously, network failures (DNS / connect / TLS / timeout) propagated as the raw `TypeError("fetch failed")` from undici, and HTTP errors threw a flat `PipelineRequestError` whose only carrier was a stringified message. The new errors both extend `PipelineRequestError`, so existing `instanceof PipelineRequestError` and `instanceof Error` checks keep working; callers that specifically caught `TypeError` for network failures must switch to `ApiUnreachableError`.
- **`PipelineRequestError` constructor now accepts `{ cause }` options** and forwards them to `Error`, so cause chains are preserved through wrapping.
- **`mthds-agent install` no longer accepts `--agent` or `--skills`.** **Breaking.** The on-disk layout for installed methods is agent-agnostic, so `--agent` was meaningless; passing it now fails with `unknown option '--agent'`. Skills are installed via the Claude Code / Codex plugin systems, not by the method install command — the `npx skills add` shell-out is gone, and `--skills` likewise fails.
- **Method packages now install under `.mthds/methods/`.** **Breaking.** Project-local installs land at `<cwd>/.mthds/methods/<name>/` and global installs at `~/.mthds/methods/<name>/` (was `.claude/methods/`). The interactive `mthds install` command already used this path; the agent CLI now matches.
- **`installed_skills` removed from `mthds-agent install` JSON success output.** Consumers that parsed this field will need to drop it.
- **The interactive `mthds install` no longer prompts about installing MTHDS skills.** The post-install skills prompt and its `npx skills add` execution have been removed.
- **Minimum required mthds plugin version bumped to `0.10.0`** (was `0.9.0`). Coordinated with mthds-plugins 0.10.0, which bumps its own `min_mthds_version` floor to 0.6.0 — each repo enforces the other's minimum so a partial upgrade fails loudly with a clean version mismatch instead of an "unknown option" error.
- **Minimum required pipelex version bumped to `0.25.0`** (was `0.23.5`). Applies to both the `pipelex` and `pipelex-agent` binaries — `mthds-agent` will report `outdated` and emit `UPGRADE_AVAILABLE` from `update-check` when an older version is on PATH.
- **Minimum required plxt version bumped to `0.3.3`** (was `0.3.2`). Triggers the same `outdated` flow for the `plxt` binary.

### Removed

- **`installer/agents/` per-agent handler abstraction.** The handler map and `Agent` type were vestigial — every agent ran the same default handler. The shared install logic now lives in `installer/methods/{types,writer,install-flow}.ts`, used by both the interactive and non-interactive install commands.

## [v0.5.0] - 2026-04-28

### Changed

- **Minimum required mthds plugin version bumped to `0.9.0`** (was `0.7.0`). `mthds-agent` running inside Claude Code with an older plugin will now report `outdated` from `update-check` and emit `PLUGIN_UPDATE_AVAILABLE` from bootstrap.
- **`mthds-agent codex install-hook`** now wires a `PostToolUse` hook with `matcher: "apply_patch"` instead of a `Stop` hook. The command field is `mthds-agent codex hook` — the validation runtime is a sibling agent subcommand, not a bash script copied into `~/.codex/hooks/`. **Breaking** — pre-0.5.0 installs need to re-run `mthds-agent codex install-hook`; the migration sweeps any legacy `Stop` entry pointing at `codex-validate-mthds.sh` and any legacy `PostToolUse(apply_patch)` entry that referenced the bash script. Existing `Stop` entries for unrelated tools are preserved.

### Added

- **`mthds-agent codex hook`** — the Codex `PostToolUse(apply_patch)` hook runtime. Reads the patch envelope from stdin, parses `*** Update File:` / `*** Add File:` / `*** Move to:` headers for `.mthds` paths, and validates each touched bundle with `plxt lint` (block on failure) + `plxt fmt` (block on failure). Emits Codex's hook block protocol (`{"decision":"block","reason":"..."}`) on stdout when validation fails; silent on pass. Replaces the previous bash hook script that mthds-plugins shipped as `codex-validate-mthds.sh`.

## [v0.4.1] - 2026-04-14

### Added

- **`mthds-agent codex install-hook`** — idempotently merges the mthds Stop hook into `~/.codex/hooks.json`. Creates the file if missing, preserves existing hooks (Stop or other categories), and no-ops if the entry is already present. Used by `mthds-plugins/bin/install-codex.sh` in place of the previous bash heredoc that could not merge into an existing hooks file.

## [v0.4.0] - 2026-04-07

### Added

- **Claude Code plugin version checking** — agent bootstrap and update-check now detect whether the installed mthds plugin version satisfies the minimum required by this release. Emits `PLUGIN_UPDATE_AVAILABLE` from bootstrap and includes plugin status in the update-check payload. Gracefully skipped when not running inside Claude Code.

### Fixed

- Hardened `plugins` field validation in plugin version check to reject null, number, or array values that would crash on property access.

## [v0.3.5] - 2026-04-06

### Added

- **`mthds-agent init` stub command** — placeholder for initializing Pipelex configuration.

## [v0.3.4] - 2026-04-05

### Added

- **`--format` option for `mthds-agent doctor`** — supports `markdown` (default) and `json` output formats. Markdown renders a human-readable report with tables; JSON preserves the previous machine-readable output.
- **`mthds-agent accept-gateway-terms` stub command** — placeholder for accepting Pipelex Gateway terms of service.

### Changed

- **`mthds-agent doctor` defaults to markdown output** — previously output JSON via `agentSuccess`; now writes a formatted markdown report to stdout by default.

## [v0.3.3] - 2026-04-01

### Changed

- **Removed legacy config migration system** — no backward compatibility with old `~/.mthds/credentials`, `config.json`, or `.env.local` files.

### Fixed

- Renamed stale `credKey` variable to `configKey` in `listConfig()`.

## [v0.3.2] - 2026-04-01

### Changed

- **Default runner changed to `pipelex`** — new installations now default to the local Pipelex CLI runner instead of the API runner.
- **Renamed config file from `~/.mthds/credentials` to `~/.mthds/config`** — the file stores general configuration (runner, telemetry, auto-upgrade), not just credentials.

## [v0.3.1] - 2026-04-01

### Added

- **`mthds-agent bootstrap` command** — first-run environment setup that installs `uv` (if missing) and all required Python binaries (`plxt`, `pipelex-agent`), designed for copy-paste install instructions.
- **`isUvInstalled()` and `installUv()` helpers** — detect and auto-install `uv` via the official install script, with PATH patching for the current process.

## [v0.3.0] - 2026-03-30

### Added

- **`mthds-agent upgrade` command** — upgrade the pipelex backend to a specific or latest version via `uv`.
- **`mthds-agent update-check` command** — check for available pipelex updates with snooze and cache support to avoid redundant network calls.
- **Always-on version checks** — `mthds-agent` automatically checks for pipelex updates on every invocation (with snooze/cache to stay fast).
- **Version-aware binary management** — the agent tracks installed pipelex versions and supports auto-upgrade via `uv`.
- **Subprocess execution timeouts** — all subprocess calls now have configurable timeouts to prevent indefinite hangs.

### Changed

- **Update-check errors are now propagated** — previously swallowed errors in version checks are surfaced to the user.
- **Runner-aware pre-flight checks improved** — TOCTOU race fixes and snooze-before-reverify optimization for faster startup.

### Fixed

- **Install/upgrade message text** — corrected misleading messages and tightened post-install verification.
- **Skills repo URL** — updated to `mthds-plugins` and fixed `mthds.ai` links.

## [v0.2.1] - 2026-03-24

### Added

- **`mthds-agent check-model <reference>`** — validate a model reference with fuzzy suggestions. Replaces `assemble` in the Runner interface.
- **`mthds-agent pipe` accepts `type`/`pipe_type` in spec JSON** — the `--type` flag is now optional; pipe type can be provided inside the `--spec` JSON payload as `type` or `pipe_type`. CLI `--type` takes precedence when both are present.

### Changed

- **Refactored agent runner commands** — split runner-aware commands into distinct API and pipelex passthrough implementations for clearer separation of concerns.

### Removed

- **`mthds-agent build` command group** — the `build runner`, `build inputs`, and `build output` subcommands have been removed from the agent CLI.
- **`mthds-agent assemble`** — removed from both the CLI and the `Runner` interface. Use `check-model` for model validation, or build bundles via the `/mthds-build` skill.
- **`Runner.assemble()` interface method** — replaced by `Runner.checkModel()`. SDK consumers must update their `Runner` implementations.

### Fixed

- **`mthds-agent --help` now shows all commands** — runner-aware commands (`validate`, `run`, `models`, etc.) are now visible in help output regardless of the active runner. Previously they were only listed with `--runner=api`.
- **`mthds-agent models` (and other runner-aware commands) now work with pipelex runner** — commands like `models` were silently swallowed by the default action handler instead of being forwarded to `pipelex-agent`.
- **Removed misleading "JSON output only" from help description** — the pipelex runner passes through non-JSON output (TOML, markdown) from `pipelex-agent`.

## [v0.2.0] - 2026-03-24

### Breaking Changes

- **`mthds_contents` is now `string[]` everywhere** — all runner request types (`BuildInputsRequest`, `BuildOutputRequest`, `BuildRunnerRequest`, `ExecuteRequest`, `ValidateRequest`) and `PipelineRequest` now use `mthds_contents: string[]` instead of `mthds_content: string`. `ValidateResponse.mthds_contents` is also `string[]`. Callers that passed a single string must now wrap it in an array (`[content]`). The `ApiRunner.validate()` method no longer wraps the value internally — it passes `request` through directly.
- **Removed `mthds-agent pipelex` and `mthds-agent api` subcommand groups** — runner-aware commands (`concept`, `pipe`, `assemble`, `validate`, `inputs`, `run`, `models`) are now registered at the top level. Use `mthds-agent --runner <type> <command>` to override the runner, or rely on the default runner configured via `mthds-agent runner setup`.

### Added

- **`--runner <type>` global option on `mthds-agent`** — select which runner (`api`, `pipelex`) to use for any command. Applies to all runner-aware commands. Falls back to the default runner from config when omitted.
- **Top-level `mthds-agent concept`** — structure a concept from JSON spec (previously only under `pipelex`/`api` groups).
- **Top-level `mthds-agent pipe`** — structure a pipe from JSON spec (previously only under `pipelex`/`api` groups).
- **Top-level `mthds-agent assemble`** — assemble a `.mthds` bundle from TOML parts (previously only under `pipelex`/`api` groups).
- **Top-level `mthds-agent inputs`** — generate example input JSON for a bundle, pipe, or method (previously only under `pipelex`/`api` groups).
- **Top-level `mthds-agent models`** — list available model presets and talent mappings (previously only under `pipelex`/`api` groups).
- **Unified `mthds-agent run` and `mthds-agent validate`** — now work with both API and pipelex runners. Pipelex runner uses passthrough for full CLI flag compatibility; API runner uses the Runner interface.

### Changed

- **Runner resolution** — all runner-aware commands now resolve the runner dynamically: `--runner` flag → default runner from config. No more hardcoded runner per command group.
- **`PipelexRunner` writes `mthds_contents` array to temp files** — new `writeMthdsContents()` helper writes the first element as `bundle.mthds` and additional elements as `extra_N.mthds`, with `-L tmp` for library resolution.

## [v0.1.3] - 2026-03-18

### Added

- **Release skill** — new `/release` Claude Code skill that guides through version bumping, changelog updates, branch management, checks, and commit in 8 interactive steps.

### Fixed

- **`--log-level` flag** — fixed empty string injection when `--log-level` has no value, and corrected argument ordering for log level passthrough.

## [v0.1.2] - 2026-03-04

### Added

- **`mthds publish`** — new interactive CLI command to publish methods to mthds.sh. Resolves methods from GitHub or local directory, displays a summary, lets the user select which methods to publish (multiselect), sends `method_publish` telemetry for public GitHub repos, and prints success. No files are written, no runner is installed.
- **`mthds share`** — new interactive CLI command to share methods on social media. Resolves methods, lets the user pick which ones to share and which platforms (X/Twitter, Reddit, LinkedIn), then opens browser tabs with pre-filled posts.
- **`mthds-agent publish`** — non-interactive agent CLI for publishing. Returns JSON with `published_methods` and `address`.
- **`mthds-agent share`** — non-interactive agent CLI for sharing. Returns JSON with `share_urls` for each platform. Supports `--platform <name>` (repeatable) to request specific platforms (x, reddit, linkedin). Defaults to all.
- **`trackPublish()` telemetry** — new `method_publish` PostHog event, same shape as `method_install`.
- **Social media share URLs** — `buildShareUrls()` generates pre-filled post URLs for X (Twitter Web Intent), Reddit (text post), and LinkedIn (feed share). Single-method posts include the full description; multi-method posts list names with truncated descriptions (15 words).
- **Multiselect retry UX** — when the user selects 0 items in a multiselect (methods or platforms), a yellow warning is shown and the prompt is re-presented. On a second empty selection, the command exits gracefully.

## [v0.1.1] - 2026-03-03

### Added

- **`mthds login`** — new command that opens the browser for Pipelex Gateway OAuth login (GitHub or Google) and saves the API key to `~/.pipelex/.env`. Installs pipelex automatically if needed.
- **`mthds-agent pipelex login`** — new agent CLI passthrough that forwards to `pipelex login --no-logo` for browser-based Gateway authentication. Unlike other pipelex passthroughs (which go to `pipelex-agent`), this targets the interactive `pipelex` binary since login requires browser interaction.
- **`pipelex` binary in auto-install registry** — the passthrough layer can now auto-install `pipelex` (not just `pipelex-agent`) when `--auto-install` is set.

## [v0.1.0] - 2026-03-02

### Breaking Changes

- **Method names: strict snake_case** — the `name` field now enforces snake_case only (pattern `[a-z][a-z0-9_]{1,24}`). Hyphens are no longer allowed — names like `my-method` must become `my_method`.
- **`methodNameToDir()` removed** — method name is now used directly as the directory name with no conversion. The resolver expects the directory name to match the `name` field exactly.

### Changed

- **Pipelex runner: health uses `pipelex doctor -g`** — replaced `pipelex --version` (which could hang on fresh installs) with `pipelex doctor -g`, with a 10s timeout.
- **GitHub resolver uses async `gh api` calls** — replaced `execFileSync` with `execFileAsync` for `gh api` to stop blocking the event loop (which froze spinners during install).
- **Telemetry: `version` renamed to `package_version`** — avoids PostHog's reserved `version` property mapping that hid the method version under "App version".

### Added

- **`mthds run bundle`** — new subcommand to run a `.mthds` bundle file directly via the pipelex runner (passthrough to `pipelex run bundle`).
- **`mthds validate bundle`** — new subcommand to validate a `.mthds` bundle file directly via the pipelex runner (passthrough to `pipelex validate bundle`).
- **`mthds-agent run method|pipe|bundle`** — new `run` command group for the agent CLI. All three subcommands are pipelex-only passthroughs.
- **`mthds-agent validate bundle`** — new subcommand for the agent CLI to validate bundles via pipelex.

## [v0.0.15] - 2026-03-01

### Added

- **Method validation during install** — `mthds install` now validates each method's pipes using `pipelex validate method <url> --pipe <pipe_code>` before installing. If `main_pipe` is set, only that pipe is validated; otherwise all exported pipes are validated individually. If any pipe fails, install is aborted.
- **Runner health check before install** — verifies the configured runner before proceeding. If no runner is available, validation is skipped with a warning.
- **Immediate spinner on install** — spinner starts right after `mthds install` banner, before address parsing, so there's no blank pause while resolving methods from GitHub.
- **`--runner <type>` option on install** — pass `--runner pipelex` or `--runner api` to override the configured runner.
- **Manifest validation: exports required** — `[exports]` section must define at least one domain with pipes; manifests with no exports now fail validation.
- **Manifest validation: main_pipe in exports** — if `main_pipe` is set, it must be listed in one of the `[exports]` domains.
- **`collectAllExportedPipes()` helper** — recursively walks the hierarchical `ExportNode` tree to collect all pipe names from exports.
- **`method_url` and `pipe_code` on `ValidateRequest`** — runner interface now accepts a GitHub URL or local path for validation, with optional pipe targeting.
- **`mthds validate method` accepts URLs** — `<target>` can now be a GitHub URL, local path, or method name.

### Changed

- **Pipelex runner: validate uses `pipelex validate method <url>`** — replaced the broken `pipelex validate --bundle <tmpfile>` with the correct CLI command.
- **Pipelex runner: validation streams output** — validation uses `execStreaming` so pipelex progress is visible in real-time.
- **"Install pipelex?" prompt only when not installed** — no longer asks to install pipelex if it's already available.

## [v0.0.14] - 2026-02-27

### Changed

- **`mthds-agent pipelex run`** — Added `bundle` as a recognized subcommand alongside `pipe` and `method`.

## [v0.0.13] - 2026-02-27

### Added

- **`mthds-agent runner setup pipelex`** — Non-interactive command to install the Pipelex runtime binary. Returns structured JSON. Does not initialize configuration — use `mthds-agent pipelex init` for that.
- **`mthds-agent runner setup api`** — Non-interactive command to set up the API runner with `--api-key` and optional `--api-url`.
- **`mthds-agent pipelex init`** — Passthrough to `pipelex-agent init` for non-interactive Pipelex configuration (backends, gateway terms, telemetry).
- **`--no-logo` global option** — Suppress the ASCII logo on the `mthds` CLI. Applies to all commands.
- **Agent CLI docs in CLI.md** — Added `mthds-agent` section documenting `runner setup pipelex`, `runner setup api`, and `pipelex init`.

### Changed

- **New ASCII logo** — Updated the `mthds` CLI banner with a new block-style logo.
- **`mthds-agent package` `-C` option** — Moved `-C, --package-dir` from the parent `package` command to each subcommand (`init`, `list`, `validate`) for correct option parsing.

### Removed

- **`mthds run bundle`** — Reverted the `run bundle` subcommand. `mthds run pipe` accepts both pipe codes and `.mthds` bundle files again (auto-detected). `PipelexRunner.execute()` reverted to `run <target>` form.

## [v0.0.12] - 2026-02-26

### Added

- **Binary recovery metadata** — shared `BINARY_RECOVERY` registry (`binaries.ts`) with install commands and URLs for `pipelex-agent` and `plxt`
- **Enriched error output** — missing-binary errors now include recovery hints (install command, documentation URL) in structured JSON output
- **`--auto-install` flag** — passthrough commands (`pipelex-agent`, `plxt`) automatically install missing binaries when this flag is set
- **`mthds-agent doctor`** — health-check command that reports binary dependencies (installed, version, path), configuration state, and actionable issues with severity levels
- **`mthds-agent package init`** — initialize a METHODS.toml manifest with name, display name, and main pipe validation; supports `--display-name` flag
- **`mthds-agent package list`** — list all methods in a package directory with structured JSON output
- **`mthds-agent package validate`** — validate METHODS.toml with actionable error hints and consistent manifest shape (authors/exports always present)

### Fixed

- **Duplicate doctor diagnostic** — when `runner=pipelex` and `pipelex-agent` is missing, doctor now emits a single error instead of both a warning and an error
- **Windows Python compatibility** — `installPlxtSync()` uses `python` on Windows instead of hardcoded `python3` which doesn't exist on that platform
- **Shared install helper** — extracted `runPipelexInstallSync()` to deduplicate pipelex installation logic between interactive and sync paths
- **Portable pip invocation** — use `python3 -m pip` instead of bare `pip` for plxt installation
- **Package validate error handling** — `readFileSync` moved inside try block for proper error reporting when METHODS.toml is missing
- **Test isolation** — added `beforeEach` mock reset in `check.test.ts` to prevent cross-block state leakage

## [v0.0.11] - 2026-02-25

### Fixed

- **Pipelex installation URL** — updated install scripts from `pipelex.com` to `pipelex-website.vercel.app`
- **Pipelex install verification** — installation now verifies that `pipelex` is actually available in PATH after running the install script, instead of silently reporting success
- **Pipelex install error visibility** — changed `stdio` from `"ignore"` to `"pipe"` so install script errors are captured and reported
- **Runner setup resilience** — `mthds runner setup pipelex` now re-checks availability after installation and exits with a clear error if pipelex is still not reachable

## [v0.0.10] - 2026-02-25

### Fixed

- Quick start doc

## [v0.0.9] - 2026-02-25

### Changed

- **Mask API key in `config list` / `config get`** — API key now shows only the first 5 characters followed by stars instead of the full value.
- **`maskApiKey` moved to shared utils** — extracted from `setup.ts` to `cli/commands/utils.ts` so it can be reused across commands.
- **Banner updated** — reflects actual CLI commands (`run method|pipe`, `validate method|pipe`, `runner setup|set-default|status`); removed stale examples; added link to CLI.md.

### Removed

- **`package add`, `package lock`, `package install`, `package update`** — removed unimplemented dependency management commands and their source files. Only `package init`, `package list`, and `package validate` remain.

### Docs

- **CLI.md** — removed `package add/lock/install/update` sections; updated Package section intro.

## [v0.0.8] - 2026-02-24

### Breaking Changes

- **CLI restructure: `method` / `pipe` subcommands** — `mthds run`, `mthds validate`, and all `mthds build` subcommands (`runner`, `inputs`, `output`) now require an explicit `method` or `pipe` keyword. For example: `mthds run method my-method` or `mthds run pipe scoring.compute`. The old `mthds run <target>` form is no longer supported.
- **`[dependencies]` removed from METHODS.toml** — the `dependencies` field has been removed from the Zod schema and TypeScript types. A `[dependencies]` section in METHODS.toml now causes a validation error.
- **`.plx` → `.mthds`** — all file extensions, variable names, and user-facing strings now use `.mthds` instead of `.plx`. Bundle detection (`target.endsWith(...)`) updated across `run`, `build`, and `validate` commands.
- **`plx_content` → `mthds_content`** — all request/response interfaces and runner implementations renamed.
- **`validatePlx` → `validateBundle`** — function renamed.

### Added

- **Runner passthrough** — `run` and all `build` subcommands now pass arguments directly to the `pipelex` CLI when using the pipelex runner. No temp files, no file roundtrips. Pipelex-specific flags (e.g. `--dry-run`, `--mock-inputs`, `--output-dir`) are forwarded transparently.
- **`mthds setup runner api`** — interactive setup for the API runner. Prompts for API URL (pre-filled with current value) and API key (masked input). Saves to `~/.mthds/credentials`.
- **`Runners` enum** — added `Runners` const object and `RUNNER_NAMES` array in `types.ts`. All runner type string literals replaced with `Runners.API` / `Runners.PIPELEX` across the codebase.
- **`buildPassthrough()`** — new method on `PipelexRunner` that forwards `build <subcommand> <args>` to pipelex.
- **`runPassthrough()`** — new method on `PipelexRunner` that forwards `run <args>` to pipelex.
- **`.allowUnknownOption()` + `.allowExcessArguments(true)`** — on `run` and all `build` subcommands so runner-specific flags pass through Commander.js without error.
- **`name` field in manifest** — optional method identifier (2-25 lowercase chars, regex `^[a-z][a-z0-9_-]{1,24}$`).
- **`main_pipe` field in manifest** — optional default pipe code (must be snake_case).
- **Agent CLI restructure** — `mthds-agent run`, `validate`, and `build` commands mirror the same `method`/`pipe` subcommand structure with JSON output.
- **`validatePassthrough()`** — new method on `PipelexRunner` for forwarding validate commands to the pipelex CLI.

### Changed

- **`--pipe` now optional** — relaxed from `requiredOption` to `option` on `build inputs` and `build output`. Validated at handler level only for the API runner.
- **`mthds setup runner`** — now accepts both `api` and `pipelex` (previously rejected `api` as unknown).
- **API key input** — `setup runner api` uses `p.password()` with masked input. Existing key shown as first 5 chars + stars.
- **CLI descriptions** — updated help text to use `.mthds` everywhere, `<target>` descriptions changed from ".plx bundle file" to "Bundle file path".
- **Banner** — updated examples to use `.mthds` extension and "Validate a bundle" instead of "Validate PLX content".

### Docs

- **CLI.md** — fully rewritten: all `.plx` → `.mthds`, added "Runner Passthrough" section, documented `setup runner api`, updated all examples, `--pipe` marked optional where applicable.
- **README.md** — quick start updated to use `mthds setup runner api`, all `.plx` → `.mthds`, API runner section updated.

## [v0.0.7] - 2026-02-23

### Fixed

- **Install path** — methods now install to `methods/<slug>/` instead of `methods/<org>/<repo>/<slug>/`
- **Path traversal guard** — added trailing separator to `startsWith` check to prevent sibling directory prefix bypass
- **Cross-platform basename** — use `basename()` from `node:path` instead of `split("/").pop()` in local resolver
- **Reserved prefix validation** — `startsWith()` instead of exact match, so `native-utils` is correctly rejected
- **`.env.local` parser** — now handles quoted values (`"1"`, `'1'`), whitespace, and comments
- **Telemetry enable UX** — shows either success or warning about env override, never both

### Changed

- **Runner prompt** — now says "Do you want to install the pipelex runner?" with link to GitHub repo
- **Skills prompt** — only shown when user says yes to the runner prompt, not based on whether pipelex is already installed
- **Public-repo-only telemetry** — CLI checks GitHub API `private` field; no telemetry sent for private repos or `--dir` installs
- **`ResolvedRepo.isPublic`** — new flag set by GitHub resolver

## [v0.0.6] - 2026-02-23

### Breaking Changes

- Telemetry event renamed from `method_installed` to `install`
- `trackMethodInstall` renamed to `trackInstall` with enriched payload
- Supabase types rewritten: `methods` table → `packages` table, `Method` → `Package`
- `fetchMethodBySlug` replaced by `fetchPackageByAddressAndSlug` (queries by `address` + `slug`)
- Install path changed from `<dir>/<repo>/<slug>/` to `<dir>/<org>/<repo>/<slug>/` to avoid collisions

### Added

- **`--method <slug>` option** — install a single method from a multi-method repository
- **Enriched telemetry** — `install` event now includes full manifest data: description, display_name, authors, license, mthds_version, exports, dependencies, and raw METHODS.toml
- **Public-repo-only telemetry** — telemetry is only sent for public GitHub repositories; local installs and private repos send nothing
- **Repository visibility check** — `ResolvedRepo.isPublic` flag, set by querying the GitHub API
- **METHODS.toml-based package resolution** — packages are resolved from GitHub repos or local directories, validated against the spec, and all `.mthds` files are installed
- `src/resolver/` module with:
  - `types.ts` — Core types (`MethodsManifest`, `ResolvedPackage`, `ParsedAddress`, etc.)
  - `address.ts` — Address parser (`org/repo[/subpath]`), strips `github.com/` prefix with warning
  - `validate.ts` — TOML manifest validator (reports all errors at once)
  - `github.ts` — GitHub resolver with layered auth (GITHUB_TOKEN env, `gh` CLI, unauthenticated)
  - `local.ts` — Local directory resolver
  - `index.ts` — Barrel re-exports
- `smol-toml` dependency for TOML parsing
- `--dir <path>` option for installing from local directories
- Parallel `.mthds` file downloads from GitHub (batches of 5)
- Package summary displayed before installation (address, version, description, file count)

### Changed

- `mthds install` rewritten to resolve → display summary → agent selection → install flow
- Claude Code agent handler now writes `METHODS.toml` + all `.mthds` files preserving directory structure
- CLI banner updated with new `install <address>` usage and examples
- Pipelex skills prompt now says "For a better experience using the pipelex runner, install the skills"
- Install path uses `org/repo` as directory name instead of just `repo`

## [v0.0.5] - 2026-02-19

- Add SDK usage documentation to README
- Add Runners section explaining how methods are executed
- Update pipelex installer to use https://pipelex.com/install.sh (mac/linux) and install.ps1 (windows)
- Remove uv dependency for pipelex installation
- Auto-publish to npm and create GitHub release on merge to main
- Fix repository URL for npm provenance
- Update project description

## [v0.0.4] - 2026-02-19

- Fix Readme
- Fix deploy scripts

## [v0.0.3] - 2026-02-12

- Add runner management CLI
- Change repo

## [v0.0.2] - 2026-02-11

- Fix PostHog telemetry
- Add Pipelex install skills when installing methods

## [v0.0.1] - 2026-02-11

- Initial commit!
