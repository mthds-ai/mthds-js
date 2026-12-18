# Default readings

A method's **default readings** say what each of its steps, inputs and values reads as where its intent hints are silent: each step's stage, task, focus and stakes, each method input's role, each value's standing, and the subject's thread. The MTHDS standard defines them, rule by rule, on its "Default Readings" page (`docs/spec/default-readings.md` in the standard), and this package implements the rules the standard pinned at version `13.0.0` (`DEFAULT_READINGS_STANDARD_VERSION`). Every reading carries its source: **stated**, by a hint the method writes, or **derived**, by a named rule of the standard.

The readings are presentation, never validity: no reading makes a method valid or invalid, and a consumer that presents none stays correct. A consumer that presents one presents this one, so a drawing of a method, a view of its runs and a documentation page read it alike.

## The function

```ts
import { defaultReadings } from "mthds/readings";

const readings = defaultReadings({
  bundles: [{ name: "bundle.mthds", content: tomlText }],
  manifest: methodsTomlText, // optional: the method's METHODS.toml
  mainPipe: "legal.review_nda", // optional
});
```

`defaultReadings` takes the `.mthds` texts of a method's bundles, each a string or `{ name, content }`, optionally the text of its `METHODS.toml` and the pipe to read as the main pipe, plus options as a second argument (see "The caps on a walk" below). It reads the method as written, never a structure built from it such as a graph, so it needs no runner and no network. It is pure: `mthds/readings` imports no Node built-in, and the top-level `mthds` barrel re-exports it.

The main pipe is the one `mainPipe` names; else, when the method has a `manifest`, the one the manifest names, resolved as a runner resolves it (see "The main pipe a manifest names" below); else, with no manifest, the `main_pipe` of the one bundle declaring one, a bare pipe code naming the pipe of that bundle's own domain. As a run that names no pipe is refused, several bundles declaring a `main_pipe`, even one naming the same pipe, give no main pipe and an `ambiguous-main-pipe` error, and a `main_pipe` that its bundle's domain does not define, or that is not a bare pipe code, such as `domain.code`, gives no main pipe and an `unresolved-pipe-ref` error. `mainPipe: null` names no main pipe at all, neither the manifest's nor the bundles'. With no main pipe, the readings' `mainPipe` is `null`, `sites` and `inputs` are empty, and every pipe reads as the main pipe of a method of its own under `pipes`. The function never throws on a method it cannot fully read: what it skips is reported in `diagnostics`, each with a `severity`, a `code`, a `message` and, where it applies, the site `path`.

| Code | What it reports |
|---|---|
| `toml-parse-error` | A bundle that is not TOML, which is skipped. The message is the parser's one-line summary with the line and column it points at, never the bundle's text, which may hold a prompt |
| `invalid-bundle-shape`, `missing-domain` | A bundle whose pipe section is not a table, or that names no domain, which is skipped whole: none of its concepts, pipes or `main_pipe` is read |
| `invalid-concept-entry`, `invalid-concept-ref` | A concept or a concept reference that cannot be read, which reads as no concept |
| `unknown-pipe-type` | A pipe that states no type and is no contract-only signature, which is skipped |
| `duplicate-concept`, `duplicate-pipe` | A second declaration of one code, the first being kept |
| `invalid-step` | A sequence's step or a parallel's branch that cannot be read, which has no site; the steps or branches after it keep the numbers their written positions give them |
| `invalid-batch-step` | A step or a branch stating only one of `batch_over` and `batch_as`, read as a step that does not batch |
| `missing-main-pipe`, `no-entry-pipe` | No main pipe to read from: none named and none declared, `mainPipe: null`, a manifest declaring no `main_pipe`, or no bundle read |
| `ambiguous-main-pipe` | A bare main pipe code that no bundle declares as its `main_pipe` and that several domains hold a pipe of; or, an error, a manifest's `main_pipe` that bundles of several domains exporting it define, or, with no manifest, several bundles declaring a `main_pipe`, so there is no main pipe |
| `unresolved-pipe-ref` | A pipe reference that names no pipe, which has no site; or, an error, a manifest's `main_pipe` that no bundle of its exporting domains defines, a bundle's `main_pipe` that its domain does not define, a bundle's `main_pipe` that is not a bare pipe code, or a `mainPipe` the caller names that names no pipe, so there is no main pipe |
| `main-pipe-not-exported` | A manifest's `main_pipe` that no `[exports.<domain>] pipes` lists, so there is no main pipe |
| `invalid-manifest` | A manifest that is not TOML, whose `[package]` is not a table or whose `main_pipe` is not a string, so there is no main pipe; the message gives the line and column, never the manifest's text |
| `unresolved-dependency` | A pipe of a dependency (`alias->domain.code`), which is not read: its site reads nothing and makes a value of no known concept |
| `cyclic-pipe-ref` | A pipe that already runs at a site above, whose tree ends there |
| `binding-path-unresolved` | A binding path the declared structures cannot walk, whose result has no concept |
| `readings-truncated` | A walk reached the cap on sites or on depth and stopped; the message says which cap and how many sites of the main pipe's tree were kept, names the pipes the main pipe runs that the walk did not reach before it stopped, which have no reading, the first ten of them and the count of the rest, and `path` names the first site left out when the cap cut that tree |

### The caps on a walk

A method that reuses a pipe has a site for each place the pipe runs, so a few lines can name a tree that doubles at every level: a sequence running the next pipe twice, nested a dozen deep, has tens of thousands of sites. The walks of one call therefore add at most `READINGS_MAX_SITES` sites, `2000`, which no real method approaches; a caller may set another positive integer as `maxSites`:

```ts
import { defaultReadings, READINGS_MAX_SITES } from "mthds/readings";

const readings = defaultReadings(method, { maxSites: 5 * READINGS_MAX_SITES });
```

The cap counts every site the call adds: those of the walk from the main pipe first, then one for each pipe the main pipe never runs, which reads as the root of a method of its own. Such a pipe's site is read alone, without walking the tree below it, since a controller's own readings never depend on the sites below it and every pipe below it is read in turn. Past the cap nothing more is walked and the readings are never cut silently: a `readings-truncated` warning says how many sites were kept. When the cap cuts the main pipe's tree, `sites` holds the sites the walk met first, in the order it met them, each read from what the walk saw, and the pipes the main pipe never runs are left out of `pipes`; when it cuts only the later reads, the main pipe's tree is whole and the pipes not read by then are left out of `pipes`.

Which pipes the main pipe never runs is decided on the pipes of the method, never on the sites a capped walk reached: a pipe the main pipe runs is one that a chain of pipe references leads to from it, a reference being a sequence step's or a parallel branch's `pipe`, a condition outcome's pipe, `default_outcome` included, or the pipe a batch batches, `branch_pipe_code` or the `pipe` of a step or a branch carrying `batch_over`. An outcome mapped to `fail` or `continue`, a reference that names no pipe and a dependency's pipe lead nowhere. Those pipes are found in one pass, linear in the pipes and their references, and with no cap reached they are exactly the pipes with a site. A pipe the main pipe runs that the walk did not reach before a cap stopped it has no site and no reading, rather than reading as a method of its own, and the `readings-truncated` warning names it. Such a pipe is not always below the cap: a walk stopped by the cap on depth stops whole, so a step after the one that went too deep, even one level below the main pipe, is not reached either.

A chain of nested pipes is bounded too: no site sits more than `READINGS_MAX_DEPTH`, `200`, levels below the main pipe, where a runner nests a few dozen at most, so a chain a thousand deep cannot exhaust the call stack. Past that depth the walk from the main pipe stops as it does at the cap on sites, with a `readings-truncated` warning naming the depth: the pipes the main pipe runs that the walk did not reach before it stopped have no reading, and the pipes it never runs are each still read as their own.

Every pass over the walk is linear in its sites, links and values, each value, link and batch taken once, so a reading at either cap takes milliseconds.

## What it returns

`MethodReadings` holds:

- `standardVersion`: the standard version whose rules gave the readings.
- `mainPipe`: the main pipe as `domain.code`.
- `sites`: each site of the tree of pipes the main pipe runs, by site path, with its `stage`, `task`, `focus` and `stakes`, its `pipe` (`null` for a binding step and for a batch written on a step or a branch), its `pipeType` (`BindingStep` for a binding step, `PipeSignature` for a contract-only pipe), its `parent`, the values it `reads` and `writes` by address, and `onThread`. A batch site also carries `asOneStep`, the batch read as one step.
- `pipes`: each pipe by `domain.code`, with the sites it runs at and, for each key, the reading all its sites share, value and source alike, or `null` where they differ. A pipe the main pipe never runs has no site and reads as the root of a method whose main pipe it is.
- `inputs`: each method input, in the order the main pipe declares them, with its `role`.
- `values`: each value by address, with its `concept`, its `kind`, the sites that make it, its `standing` and `onThread`.
- `thread`: each value on the subject's thread, with the rule that puts it there.
- `diagnostics`.

Every reading is `{ value, source }`, the source being `{ from: "stated", pipe }` for a pipe's own hint or a slot's role, `{ from: "stated", concept }` for a role the input's concept declares, or `{ from: "derived", rule }`, plus `input` for `role.read-alike`, naming the input whose role it takes. A stage, task or stakes reading may have the value `null`: the rule that applies gives no word.

### Site paths

A site is one place in the tree of pipes the main pipe runs, and its path names it the way a run names its invocations. The root segment is the main pipe's `domain.code`; below it come `step_<n>` for a sequence's step, binding steps counted and a step carrying a dotted `batch_over` taking one number; `branch_<n>` for a parallel's branch; `outcome_<key>` for a condition's outcome group, every outcome that runs one pipe, named by its first key in the order the method declares them, percent-encoded with upper-case hexadecimal digits (`encodeOutcomeKey`); `default` for the group only `default_outcome` runs; and `item` for the site at which a batch runs the pipe it batches. A run's invocation path maps onto its site by reading each `item_<n>` segment as `item` (`siteOfInvocation`).

### The declared order of outcomes

The first key of an outcome group is the first one the method writes, in whichever way TOML lets it be written: an inline `outcomes` table, a `[pipe.<code>.outcomes]` section, a section per outcome such as `[pipe.<code>.outcomes.9]`, or dotted keys such as `outcomes.9 = "…"`, with any name bare, quoted or spelled with escapes. A parsed table alone does not say it: a JavaScript object lists a key that reads as an array index, such as `9` or `"10"`, before every other key and in numeric order, wherever the method wrote it. `outcomeOrderReader` gives the declared order back, for a consumer that parses the bundle itself and names its own nodes after the sites:

```ts
import { outcomeOrderReader } from "mthds/readings";

const orderOf = outcomeOrderReader(bundleText);
const keys = orderOf("route_grade", Object.keys(table.pipe.route_grade.outcomes));
```

`outcomeOrderReader(content: string): OutcomeOrderReader` takes one bundle's text and returns a function `(pipeCode: string, keys: readonly string[]) => string[]`, which puts a pipe's outcome keys, given as JavaScript lists them, in declared order. Keys none of which reads as an index come back as given, since JavaScript moved none of them; otherwise a key the pipe's `outcomes` table does not hold comes last. It reads the order through the TOML parser rather than by searching the text for a table: it parses the text a second time with every key that reads as an index renamed, so that the parsed table lists its keys as written. The text is parsed again at most once per reader, and only when a pipe's keys hold one JavaScript may have moved, so make one reader per bundle and ask it for every condition. It never throws and reports nothing: the keys of a text that is not TOML come back in the order given.

### Value addresses

Every value has one address, built from the site path of the site that makes or holds it:

| Value | Address |
|---|---|
| A method input | `input:<name>` |
| An operator's output, a binding step's result | `<site path>:<name>`, the name being the step's `result`, else the output concept's code in snake case |
| The list a batch gathers, the value a parallel combines | `<batch or parallel site path>:<name>` |
| The output of a condition whose outcome groups run different pipes | `<condition site path>:<name>`, one value whichever group runs |
| A batch item | `<batch site path>:item:<item name>` |
| A condition's alias | `<condition site path>:alias:<alias name>` |
| The list a dotted `batch_over` binds | `<batch site path>:<private name>` |

A stored name never holds a `:`, so the `item:` and `alias:` forms cannot meet a name a step stores, even when a batch's item and its gathered list, or a condition's alias and its result, share one name. The private name is `_bound_` followed by the path with its dots made underscores, such as `_bound_report_items`, then `_2`, `_3` and so on when an earlier step of the same sequence took that name (`privateBindingName`); no name an author writes starts with `_`. A value's `kind` says which of these it is: `method-input`, `output`, `binding-result`, `bound-list`, `batch-item`, `gathered-list`, `combined-value` or `alias`.

## The rules

The rule tables are exported as `STAGE_RULES`, `TASK_RULES`, `FOCUS_RULES`, `STAKES_RULES`, `ROLE_RULES`, `STANDING_RULES` and `THREAD_RULES`, grouped in `READING_RULES`, each rule with the word it gives and when it applies, in the order the standard tries them. The rule ids are the standard's:

- **Stage**: `stage.binding-step`, `stage.compose`, `stage.condition-on-verdict`, `stage.condition`, `stage.group`, `stage.verdict-output`, `stage.doc-gen`, `stage.speech-gen`, `stage.search`, `stage.judge`, `stage.reads-reference`, `stage.intake`, `stage.writes-main-output`, `stage.writes-toward-deliverable`, `stage.ai-analysis`, `stage.other`.
- **Task**: `task.pipe-type`, `task.verdict-output`, `task.choice-output`, `task.reads-image`, `task.prose-output`, `task.rating-output`, `task.summary-output`, `task.text-output`, `task.document-to-structure`, `task.none`.
- **Focus**: `focus.support`, `focus.judgment`, `focus.standard`, derived from the site's stage, stated or derived.
- **Stakes**: `stakes.unstated`; stakes are never derived.
- **Role**: `role.first-file-input`, `role.other-file-input`, `role.non-file-input`, `role.first-input`, `role.other-input`, `role.read-alike`.
- **Standing**: `standing.method-input`, `standing.main-output`, `standing.taken`, `standing.working-native`, `standing.finding-field`, `standing.file`, `standing.other`.
- **Thread**: `thread.subject-input`, `thread.derived`.

A word a hint states overrides the derived reading only when it is in its key's vocabulary (`src/protocol/intent_hints.ts`): an unknown word or key states nothing. A field's `part` and `intent` are read as the standard's effective hints, its own merged over those of the concept its `concept_ref` or `item_concept_ref` names, keeping only a word that applies to the field.

### Points worth knowing

- **A concept's fields** include a native's pinned fields, which a concept refining that native inherits. They carry no hints, so no rule reads a `part` or an `intent` from them, and they never make a concept a structure of the method's own.
- **A field written with `choices` and no `type`** is an enumeration field, of no value class: `verdict` applies to it, while `title`, `summary`, `metric` and every `intent` word do not.
- **An input's role is stated** when its slot states one or its concept declares one along its refinement chain, the slot's own winning; the source then names the pipe or the concept.
- **Inputs read alike** are file-valued inputs only: two text inputs read by one step keep the roles their positions give them.
- **A package-qualified concept** (`alias->domain.Concept`) names a dependency's concept, which is not read: it is kept as written and reads as a concept the method knows nothing of, so a slot typed by it keeps its stated role.
- **A bare main pipe code** handed to `defaultReadings` as `mainPipe` names the pipe of that code in the domain whose bundle declares it as its `main_pipe`, else in the one domain holding a pipe of that code. A manifest's `main_pipe` is resolved through its exports instead, as below.
- **A parallel** combines its branches into the `output` it declares, under the step's `result`.
- **A batch written on a step or a branch** reads the list it batches over, and its `item` site reads the batch items. For the read-alike rule, though, a batch site over a plain `batch_over` reads nothing: the items count through the sites that read them.

## The main pipe a manifest names

```ts
import { defaultReadings, resolveManifestMainPipe } from "mthds/readings";

const readings = defaultReadings({ bundles, manifest: methodsTomlText });
const { mainPipe, diagnostics } = resolveManifestMainPipe(methodsTomlText, bundles);
```

A method with a `METHODS.toml` starts where its manifest says, as a runner reads it, so `defaultReadings` given the manifest's text as `manifest` reads from that pipe, or from none where a run would be refused. `resolveManifestMainPipe(manifestToml: string, bundles: readonly MthdsBundleText[]): ManifestMainPipe` gives the same answer without the readings, as `{ mainPipe: string | null, diagnostics: ReadingsDiagnostic[] }`:

- The `main_pipe` under `[package]` is a pipe code. Among the domains whose `[exports.<domain>] pipes` list it, a nested table such as `[exports.legal.contracts]` naming the dotted domain `legal.contracts`, the one domain whose bundles define it gives `mainPipe: "domain.code"`. Two domains may both define `summarize`; when only `alpha` exports it, the main pipe is `alpha.summarize`.
- A signature in one bundle and its definition in another bundle of the same domain are one main pipe, as a run takes them. `defaultReadings` reads it from the definition, whatever order the bundles come in, and from the first signature when no bundle holds a definition. Two definitions in one domain, which a run refuses as duplicates when it loads the method, still name one main pipe: the first is read, with a `duplicate-pipe` warning.
- Where a runner refuses the method, `mainPipe` is `null` and an error says why: `main-pipe-not-exported` when no domain exports the code, a manifest with no exports or a qualified `main_pipe` included; `unresolved-pipe-ref` when no bundle of an exporting domain defines it, even if another domain does; `ambiguous-main-pipe` when several exporting domains define it; `invalid-manifest` when the manifest cannot be read. The readings then have no main pipe, rather than one a run would never start from.
- A manifest that declares no `main_pipe` gives `mainPipe: null` with a `missing-main-pipe` warning: the method has no pipe to start at, and its bundles' own `main_pipe` does not apply.

Without a manifest, leave `manifest` out, so the `main_pipe` a bundle declares applies. A `mainPipe` the caller names wins over the manifest's. Like `defaultReadings`, the helper imports no Node built-in.

## The command

```bash
mthds readings [path] [--main-pipe <ref>]
```

`mthds readings` prints the readings of a method directory, or of one `.mthds` file, as the JSON `MethodReadings` above, for the conformance suite and any tool reading a method. It lists the method tree as `mthds files` does (see [method-tree.md](./method-tree.md)), reads every `.mthds` file in it, the file handed over first, and reads from the main pipe named by `--main-pipe`, else, when the tree has a `METHODS.toml`, by the manifest as a runner reads it, a manifest declaring none or one a runner refuses giving no main pipe, else by the bundles. A tree the standard refuses fails with exit code 1 and the refusal's message. See `CLI.md`.
