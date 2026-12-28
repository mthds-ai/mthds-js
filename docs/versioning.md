# Versioning

This package copies three version numbers that are cut elsewhere, and publishes one of its own. Which is which is the thing to get right before touching any of them.

| Number | Declared at | Cut by |
|---|---|---|
| **MTHDS standard version** — `MTHDS_STANDARD_VERSION` | `src/package/manifest/schema.ts` | `mthds/docs/spec/versioning.md` § "The Standard Version" |
| **MTHDS Protocol version** — `MTHDS_PROTOCOL_VERSION` | `src/protocol/models.ts` | `mthds/docs/spec/versioning.md` § "The Protocol Version" |
| **MTHDS core error registry version** — `MTHDS_ERROR_REGISTRY_TARGET_VERSION` | `src/problems/registry-target.ts`, beside the vendored registry `scripts/registry/mthds-error-registry.json` (test-guarded) | `mthds/docs/spec/error-registry.md` |
| This package's own release — `version` | `package.json`, mirrored by `MTHDS_JS_VERSION` in `src/version.ts` (test-guarded) | this repo's `/release` skill |

The first three are **copies of a cut made in the standard's repo**, not numbers this repo decides. They move only when the specification moves them, and they move independently of each other: a release of the standard that leaves the HTTP runner contract alone leaves the protocol version exactly where it was. The registry version moves by vendoring the registry it names, which [errors.md → "The vendored registry"](./errors.md#the-vendored-registry) walks through. Neither has anything to do with `package.json`'s `version`, which is this npm package's own release number.

Each is declared in exactly one place, so following a cut is a single edit. Do not re-declare any of these constants, and do not derive one from another.

## What the standard version governs here

The standard version is the version of the specification itself — its language, its native concept set, and its manifest, lock and crate formats. In this package it does two things:

- **It is what a manifest's `mthds_version` is evaluated against.** `satisfiesMthdsStandardVersion` (`src/package/manifest/schema.ts`) returns a three-way verdict: satisfied, unsatisfied, or malformed.
- **It is the floor `mthds package init` writes** into a new package's `METHODS.toml` (`>=<standard version>`), in both the CLI and the agent CLI.

It also names the native concept set the standard pins at that version, which this package does not model. The set `14.0.0` selects is still the one pinned at `10.0.0`, since no version since `10.0.0` changed a native definition. That set adds `native.Audio`, a recording or generated speech carried as a file, `native.Transcript` and `native.TranscriptSegment` to the set pinned at `9.0.0`. A bundle declaring its own concept under one of those three codes is refused, since native codes are reserved, which is why the standard moved a major. This package meets the three only through the input-form and output-form descriptors: an `Audio` is an `audio` node, which the inputs template fills with its URL as it does an image or a document, and a `Transcript` or `TranscriptSegment` an `object` node. In the set pinned at `9.0.0`, which `10.0.0` keeps, `native.Text`, `native.Html` and `native.JSON` may hold their value in storage: the inline value (`text`, `inner_html`, `json_obj`) is no longer required, each of the three gains the optional `url`, `size`, `mime_type` and `preview`, and a compliant value carries exactly one of its inline value and `url`. The only place this package writes such a content is the inputs template (`src/protocol/inputs_template.ts`), whose `{"text": …}` placeholder is the inline form a caller fills in, still compliant under that rule; the shapes of a run's outputs reach it through the runner's own artifacts, never through a model here.

The two rules `11.0.0` added bound what a bundle may say: a contract fact's `pattern` is bounded by its source and its written-out size, and a PipeExtract's `page_views_dpi` is at least `1`. This package validates no bundle, so it enforces neither; the runner it sends a method to does. What `11.1.0` added is the `intent` word `webpage`, which `src/protocol/intent_hints.ts` lists with the document-valued sites it applies to. What `11.2.0` added is a pipe's `action` and its own `hints`, whose four keys and their words `src/protocol/intent_hints.ts` lists, and `file_formats` on a file-valued concept, field or input slot, which the descriptors' file nodes carry and whose token table is `src/protocol/file_formats.ts`; the rules that refuse a misplaced, widening or contradictory list, and the checks of a file against its formats, are the runner's.

What `12.0.0` changed is how a PipeCompose construct handles an optional input. A field whose `from` path starts at an absent input gets nothing, so it takes its default or holds no value, where the specification did not say what such a path gives. A bundle is refused when such a path reads an optional input into a required field or carries `list_to_dict_keyed_by`, and the templates of a construct's fields follow the rules of every other template: a reference to an optional input is guarded, and the `$`, `@` and `@?` shorthands are expanded. The rules that refuse a bundle are why the standard moved a major, and all of it is the runner's to apply, since this package neither validates a bundle nor runs one. What reaches this package is the core error registry: the `site` of `method.optional_unhandled` gains `construct_field`, so its type in `ProblemParamsByCode` (`src/problems/registry.generated.ts`) has one more value, and the code's next-step sentences name every remedy.

What `13.0.0` changed reaches this package in four places. A manifest's `main_pipe` is listed in the `pipes` of a domain under `[exports]`, which both manifest readers check ([manifest.md](./manifest.md)). A pipe's output contract states its `presence`, with `tolerant` for the new output marker `??`, and an absent value is written as an absence document, both typed in `src/protocol/`. Each code of the error registry says whether `??` tolerates it, which `isTolerableCode` answers. The default readings are those `src/readings/` implements. The rest, the multiplicity rules of batches, sequences and conditions and what a run does when a pipe declared `??` fails, is the runner's to apply.

What `14.0.0` changed is lists with gaps, `X?[]`, and it reaches this package in five places. An input's or an output's contract, and the `list` node of its form descriptor, state `optional_items`. An absence may be of the kind `not_attempted`, and `ListWithGaps` types a list whose missing items are absence documents, all in `src/protocol/`. Each code of the error registry says whether it stops a batch, which `isBatchStoppingCode` answers. The default readings read `X?[]` as they read `X[]`, their rules being unchanged. The inputs template writes the slot's signature with its `?[]`. The rest, where `X?[]` may be declared and what a batch does with an item that failed, is the runner's to apply. The change is a major because a batch keeps the place of an item without a result, so a method capped below `14`, such as `^13.0.0`, is refused until its author has checked it against that rule and opened the constraint.

### `mthds_version` is a constraint, not a stamp

A manifest's `mthds_version` declares which versions of the standard the package is compatible with, so it is checked by *evaluation* and never by equality — a package constraining `>=1.0.0` is satisfied by an implementation of `14.0.0`. (A library crate's `mthds_version` is the other thing: a stamp of the exact version the crate was normalized against. This package does not produce crates.)

**The shape check and the satisfaction check live in different places, deliberately:**

- `parser.ts` — the METHODS.toml *parser* — checks only that `mthds_version` is a well-formed constraint. A manifest targeting a standard version this implementation does not implement is still a manifest, and reading and editing it keeps working.
- `validate.ts` — the *validator* — checks the shape and then evaluates it. An unsatisfied constraint is an error there. Refusing to install a package that says it is incompatible with us is the point.

**Today that split does not reach as far as the commands.** `validate.ts` is called from the GitHub and local resolvers (`src/installer/resolver/github.ts`, `local.ts`), and those resolvers are shared by every command that reads a repository — `mthds install`, but also `mthds publish`, `mthds-agent publish` and `mthds-agent share`. A method whose `mthds_version` this implementation does not satisfy therefore lands in `resolved.skipped` for all of them, so it cannot be *published* either, not merely not installed. That is a wider refusal than the split above intends: publishing a package that targets a different standard version is a legitimate thing to do, and the resolver cannot currently tell "this manifest is malformed" from "this manifest is fine but addressed to another version of the standard". Separating those two verdicts at the resolver boundary is tracked as its own piece of work; until it lands, read the rule as *the parser is lenient, and every resolver-backed command is strict*.

**A refusal is reported, never silent.** Because the refusal is wider than the split intends, the one thing that must not happen is a caller left unaware of it — an agent that publishes half a repository and is told it published a repository will not go looking. So the skip list is read at both places it reaches a caller:

- `--method <name>` looks in `resolved.skipped` before reporting a name as unknown, and gives the reason the resolver produced. A method that exists, is spelled correctly and carries a valid manifest is never called "not found"; the available-methods list stays a correction for an actual typo.
- Every `mthds-agent` envelope emitted once a repository has been read carries `skipped_methods`, an array of `{ name, errors }` — the success envelopes of `install`, `publish` and `share`, and every failure raised after the read, whether or not it is about the refusals. "No valid methods to publish" is the case where the reason matters most, but the install flow failing on the filesystem is the case where a caller is already handling an error and would otherwise retry against a repository whose refusals it never saw. The field is empty rather than absent when nothing was refused, and reports the whole repository's skip list even under `--method`, because a skip is a property of the repository rather than of the selection.

An envelope raised **before or during** the read carries no `skipped_methods` at all — an argument error checked up front, and the read itself failing — because there is no skip list yet, and that absence is the signal a consumer reads. Keeping the two apart is why a pure argument check belongs with the other argument checks at the top of a command rather than after the resolve — `mthds-agent share` validates `--platform` up front for that reason, and rejects a misspelled platform without fetching anything.

`success: true` still means the command did what it could, not that the repository was whole; `skipped_methods` is the field that answers the second question, and a machine consumer has to read it. `src/installer/resolver/skipped.ts` holds both helpers, and states the rule, so the call sites cannot drift apart.

The interactive CLI already printed its skip report and keeps it; the share text still counts only the methods actually published, which is accurate — a refused method was never published, so counting it would overstate.

## The constraint grammar

`mthds_version` uses the constraint grammar defined in `mthds/docs/spec/manifest-format.md` § "Version Constraint Syntax". (The grammar also governs `[dependencies].version`, but this implementation has no dependencies to apply it to: `validate.ts` rejects a `[dependencies]` section outright — "Dependencies have been removed from the MTHDS standard" — and `dependency-resolver.ts` / `vcs-resolver.ts` are retained but reached by nothing outside their own tests. So `mthds_version` is the only live consumer here.) It is **not** npm's range syntax, and the three differences are exactly the ones npm's `semver` cannot read:

| MTHDS | npm | Handling |
|---|---|---|
| `,` separates AND-ed clauses | a space does | split, evaluate each clause, AND the verdicts |
| `==1.0.0` is exact match | spelled `=1.0.0` | rewrite the operator |
| `!=1.0.0` excludes a version | no negation at all | strip and invert the clause's verdict |

Everything else — `^`, `~`, `>=`, `<=`, `>`, `<`, a bare exact version, `*`, and the partial and wildcard forms `1`, `1.0`, `1.*`, `1.0.*` — npm reads natively and is delegated to it.

`src/package/semver.ts` is where that lives. `parseConstraint` returns a `VersionConstraint`, not a `semver.Range`: `!=` has no `Range` to compile into. Treat the result as opaque and evaluate it with `versionSatisfies`, `selectMinimumVersion`, or `selectMinimumVersionForMultipleConstraints`.

**The AND-ed clauses are recombined into one `semver.Range`, not evaluated one range at a time**, and that is load-bearing rather than tidy. npm's prerelease rule is a property of a whole comparator set: a prerelease satisfies a range only when some comparator *in that same range* names its `major.minor.patch`. Give each clause its own range and `">=1.0.0-beta.1, <2.0.0"` rejects `1.0.0-beta.1`, because the upper bound gets an eligibility check of its own and the lower bound's explicit opt-in is nowhere in it — while the equivalent npm form `">=1.0.0-beta.1 <2.0.0"` accepts it. Joining the included clauses with a space keeps them in one comparator set and makes the two forms agree. The `!=` clauses stay separate by necessity, so a prerelease can still slip past an exclusion (`"!=2.1.0"` does not exclude `2.1.0-rc.1`); the specification does not say what exclusion should mean for a prerelease, so this is left as npm reads it.

A constraint is also **bounded** — a length and a clause ceiling in `semver.ts` — because a manifest is fetched from an arbitrary repository and every clause retains a compiled range. Any constraint the specification can express is far below both limits.

`isValidVersionConstraint` (`schema.ts`) is the regex gate on the same grammar, and **the two acceptors are deliberately not identical**. The regex is looser in one direction: it admits a prerelease suffix on a partial version (`>=1.0-beta`, `1-alpha`), which npm's `Range` will not read. It is stricter in another: it rejects forms `parseConstraint` would accept from npm, such as the space-separated range `">=1.0.0 <2.0.0"` and a leading `v`. Callers gate on the regex first and then handle `parseConstraint`'s failure as the `malformed` verdict, so the gap is reported rather than thrown; `validate.ts` is the worked example.

## Following a cut

When the standard's repo cuts a new version:

1. Read `mthds/docs/spec/versioning.md` to learn which of the two numbers moved, and the standard's changelog to learn what the new version requires of an implementation.
2. Port what it requires first. A standard-version move is a claim that this implementation obeys the standard at that version, so the constant follows the port and never leads it, and it moves through every cut in turn rather than skipping one whose port is not done.
3. Edit the constant — one line, one file, per number.
4. Run the suite, after updating the pin. `tests/unit/package/manifest/standard-version.test.ts` pins `MTHDS_STANDARD_VERSION` to a literal, so a value moving without a cut fails there, and holds a table of manifest constraints the current number does and does not satisfy, rewritten with each cut so that it states which constraints the new number stops satisfying. The `mthds_version` tests in `tests/unit/package/manifest/validate.test.ts` are written relative to `MTHDS_STANDARD_VERSION` instead, so they follow the constant rather than breaking on it — except the pre-cut cases, which are literals on purpose: they ask what became of the manifests already published against `1.0.0`, and that population does not move when the constant does.
5. Record it in `CHANGELOG.md`. A standard-version bump is user-visible: it changes what `mthds package init` writes and which manifests the installer accepts, so the entry says which constraints the new number stops satisfying.

**A prerelease cut is not a one-line edit.** Under npm's rule a prerelease satisfies nothing that does not name it, so setting the constant to, say, `2.1.0-rc.1` makes *every* ordinary constraint unsatisfied — `>=1.0.0` and even `*` — and every method on every repository is refused. The suite fails loudly when you try it (the wildcard case is the one to read), so this cannot ship by accident, but the fix is a decision about what a prerelease standard version should mean to a manifest, not a second edit. Take it up before following such a cut.
