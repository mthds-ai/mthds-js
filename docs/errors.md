# Errors — problems coded from the core registry

Every failure this package reports is one **problem document**: the MTHDS Protocol's error document (mthds `docs/spec/protocol.md`, "Errors"), whose `code` is a code of the MTHDS core error registry or of a registered extension prefix. A runtime's answer is read as the problem it carries, a failure the client detects itself is built as the problem of a client code, and `mthds-agent` writes the same document on its error stream. A caller branches on `code`, and on `domain`, `retry` and `next_step.kind` when it handles several codes alike, never on a message, an HTTP status or an exit code.

The registry is vendored from the standard and generated into a typed module (see [The vendored registry](#the-vendored-registry)), so every code, its parameters and its templates are known at compile time.

## Entry points

The problem module (`src/problems/`) imports nothing but itself and the protocol's base error, and no Node built-in, which `.dependency-cruiser.cjs` enforces, so every entry point can export it:

| Export | `mthds` | `mthds/errors` | `mthds/protocol` |
|---|---|---|---|
| `PipelineRequestError`, `ProblemError` and the problem module (types, registry, readers, builders, renderers) | yes | yes | yes |
| `ApiResponseError`, `RunStillRunningError`, `RunFailedError`, `ApiTransportError`, `BlobUploadError`, `MalformedBlobsAnswerError` | yes | yes | no (runner layer) |

`mthds/errors` carries the whole taxonomy and nothing that reaches `node:fs`, so a module bundled for a browser imports from it. For why the entry point exists, see [architecture.md → "Why `mthds/errors` exists"](./architecture.md#why-mthdserrors-exists).

> An **invalid method is not an error.** `POST /v1/validate` and `POST /v1/pipe-io` answer an invalid method with a produced verdict, a `200` whose `is_valid` is `false` and whose `errors` list its faults as items. Exceptions are reserved for *no-verdict* conditions. See [architecture.md → "`/validate` is a 200-diagnostic surface"](./architecture.md#validate-is-a-200-diagnostic-surface).

## The problem document

| Member | Meaning |
|---|---|
| `type`, `title` | The code's URI (`https://mthds.ai/errors/<code>` for a core code, the prefix's base URL for an extension code) and its short label. |
| `status` | The HTTP status of the answer the problem came on. A problem the client builds for a client code has none, and neither does the JSON a CLI writes. |
| `detail` | This occurrence in one sentence, the registry's template filled with `params`. |
| `code` | The code a program branches on, such as `input.missing` or `client.unreachable`. |
| `domain` | Who must act: `input` (the caller), `method` (the method's author), `account` (the account's owner), `operator` (whoever runs the runtime) or `runtime` (nobody beforehand). |
| `retry` | Whether repeating can succeed: `no`, `yes` (after `retry_after` seconds when given) or `outcome_unknown`, the operation may already have taken effect, so a client never repeats it by itself. |
| `next_step` | `{ kind, detail }`: what to do, as one kind of a closed list (`retry`, `wait`, `read_run`, `change_input`, `change_method`, `fix_configuration`, `upgrade`, `report` and the others of the protocol's table) and a sentence. |
| `params` | The code's parameters, present whenever the code declares any; an operator-only parameter is never sent, so `params` can be `{}`. |
| `location`, `errors`, `pipeline_run_id` | Where the fault happened, the items of a problem with several faults, and the run when one exists. |
| any other member | The implementation's own, kept at the top level as received, such as a runtime's `request_id` or a CLI's `message`. |

The types are `Problem`, `ProblemItem`, `ProblemLocation`, `NextStep`, `SuggestedFix` and the `FixOp` variants, exported from every entry point. `ProblemParamsByCode` types each core code's parameters, and `ERROR_CODES` holds every core code as a constant (`ERROR_CODES.CLIENT_UNREACHABLE` is `"client.unreachable"`).

### Reading a value this reader does not know

A reader widens `domain`, `retry`, `next_step.kind` and a fix's `safety` to any string, so a newer runtime's value never makes a problem unreadable. The readers in `src/problems/reading.ts` turn each into a value of the closed list:

| Reader | A value it does not know reads as |
|---|---|
| `problemDomain(problem)` | the domain every known code of the code's family shares, else `runtime` |
| `problemRetry(problem)` | `no`: an unknown verdict never invites a repeat |
| `problemStepKind(problem)` | the step kind every known code of the family shares, else `report` |
| `itemDomain(item)` | an item has no domain: its code's, else the family's, else `runtime` |
| `fixSafety(fix)` | `unsafe` |
| `isApplicableFix(fix)` | `false` when any operation is of a kind the protocol does not list (`UnknownFixOp`) |

A code the registry does not declare is read as received: its own `detail` and `next_step` are the ones to show.

## The classes

```mermaid
flowchart TD
    Err["Error — JS built-in"]
    PRE["PipelineRequestError<br/>protocol base"]
    PE["ProblemError<br/>carries problem"]
    ARE["ApiResponseError<br/>an answer that is not the result"]
    RSR["RunStillRunningError<br/>202 on execute"]
    RFE["RunFailedError<br/>a followed run ended without a result"]
    ATE["ApiTransportError<br/>no answer"]
    MBA["MalformedBlobsAnswerError<br/>a /blobs/missing answer not shaped as the protocol says"]
    BUE["BlobUploadError<br/>an upload of a blob failed"]
    Err --> PRE
    PRE --> PE
    PE --> ARE
    ARE --> RSR
    PE --> RFE
    PE --> ATE
    PE --> MBA
    PRE --> BUE
```

Every error the client and the runners raise is a `ProblemError`, so `catch (err) { if (err instanceof ProblemError) … }` reaches the problem of any of them, but for the failures of sending a tree by hash that the registry has no code for yet: a `BlobUploadError`, and a `POST /v1/blobs/missing` answer naming a blob the tree being sent does not hold, which only a runner at fault answers and which nothing is uploaded after. Each is a `PipelineRequestError`, which a catch-all on that class reaches too. A `422` `request.blobs_missing` naming a blob the request did not carry is no such failure: the client does not answer it, so it reaches the caller as an `ApiResponseError` carrying that problem.

### `ProblemError`

Carries `problem`, as received or as the client built it. Its `message` is the problem's `message` member when it has one, the caller's own sentence for a refusal it built, else its `detail`, followed by the next step's sentence (`problemErrorMessage`), so that a message read alone still says what to do. Its getters read the problem: `code`, `domain`, `retry` and `nextStep` (read into the closed lists as above), `retryAfter` and `requestId`. `problemError(code, params, { message, cause, reader })` builds one for a core code, and `argumentInvalid(argument, reason, message)` the refusal of an argument before any request left.

### `ApiResponseError`

The runtime answered, and the answer is not the route's result. Beside `problem` it keeps the answer's facts: `apiUrl`, `route` (`POST /v1/execute`), `status` (the answer's, whatever the problem says), `statusText` and `responseBody`. Its `requestId` falls back to the answer's `X-Request-ID` header when the problem names no `request_id`, and `reportedProblem(err)` gives the problem with that request id added, which is what both CLIs print. Its message opens with the route and the status, then gives the problem's sentence, and ends with its next step, as every client error's message does. When the body is no problem document, `answerExcerpt` holds the start of the body, its whitespace collapsed, every URL in it cut before its query and its fragment and stripped of its userinfo, since a presigned query is the permission to write, and cut at `BODY_EXCERPT_LENGTH` characters with an ellipsis; the message quotes it on its own line (`The server answered: …`), and the next step takes the last line (`Next step: …`). An answer of `POST /v1/blobs/missing` is never quoted, whatever its status, since it names upload targets by presigned URLs, and `responseBody`, which keeps the body whole, holds those URLs too, so treat it as a secret. The runtime's raw text appears in the excerpt only: no member of a problem the client builds ever holds it.

### `RunStillRunningError`

A blocking `execute` the runtime accepted asynchronously, a `202` with the run's id, read as `client.follow_failed`: the run keeps going and this client does not follow it. It adds `runId`, `retryAfterSeconds` (the `Retry-After` header) and `location` (the `Location` header). Read the run by its id with the durable run API of [`@pipelex/sdk`](./run-lifecycle.md) rather than start it again.

### `RunFailedError`

A run `runAndWait` started and followed ended without a result: its status became `FAILED`, `CANCELLED`, `TERMINATED` or `TIMED_OUT`, and the results route answered `409 run.failed` (see [run-lifecycle.md](./run-lifecycle.md#runandwait--run-and-wait-on-any-runner)). Its problem is the run's own, the `run_error` that answer nests, with the run named as its `pipeline_run_id` member, so the reader learns why the run failed and which run it was; when the answer nests no problem document, it is the `run.failed` problem as received, its `pipeline_run_id` filled the same way. It adds `runId` and `runStatus`, the status the run ended with. The run has ended, so nothing is to be repeated by itself.

Every other failure once `runAndWait` has started a run is a plain `ProblemError` of `client.follow_failed` naming the run, with the original error as its `cause`: a wait past its time limit, reads that kept failing for two minutes, a refusal of a read that will not pass, and a completed run whose output could not be read or whose working memory was not found. Its message says whether the run had ended and where to read it, and never repeats the failed read's next step.

### `MalformedBlobsAnswerError`

A runner's success answer to `POST /v1/blobs/missing` is not shaped as the protocol says: its body is not JSON, it has no `missing` list, or an entry of that list is not a missing blob (a `sha256` of 64 lowercase hexadecimal digits, a non-negative integer `size`, and an `upload` object with a method, a URL and string headers). It is a `ProblemError` of `client.response_unreadable` naming the answer's status, as any success that is not its route's result is. Nothing was uploaded and no request carrying the tree was sent. Raised by `MthdsApiClient` (`src/runners/api/client.ts`) when it sends a tree by hash, and by its `findMissingBlobs`. It adds `index`, the position of the faulty entry in `missing` (`undefined` when the answer as a whole is malformed), and `sha256`, the faulty entry's SHA-256 when it carries a well-formed one. Its message names the entry and what is wrong with it, never its upload URL.

### `BlobUploadError`

Uploading a blob of a method's tree failed: `POST /v1/blobs/missing` named the blob as missing and gave a target to upload it to, and the target answered neither a success nor a `412` (which means the store already holds the bytes), or could not be reached. No request carrying the tree was sent. Raised by `MthdsApiClient` when it sends a tree by hash, and by its `uploadBlob`. It is a `PipelineRequestError` that carries no problem yet, since its target may be a store outside the runtime, which the registry has no code for. It adds `sha256`, the blob's SHA-256; `status`, the status the target answered, `undefined` when it could not be reached; and `host`, the host of the upload target. An upload target is a signed URL, which grants whoever holds it the right to write, so neither the message, a member nor a `cause` carries it: only its host is kept, with no credentials, path, query or fragment. The first failed upload of a tree stops the others: none starts after it, those in flight are aborted, and the first failure is the one raised.

### `ApiTransportError`

No answer came back. It adds `apiUrl` and `networkCode`, the transport's own code such as `ECONNREFUSED` when it gives one; `cause` is what fetch threw.

## How the client reads an answer

`MthdsApiClient` reads every answer of every route (`execute`, `start`, `validate`, `models`, `version`, `pipeIo`, `health`, and the run status and results routes `runAndWait` follows) by the same rules, which the shared reading cases pin (`tests/fixtures/problem-reading-cases.json`, a byte-for-byte copy of the Python client's file, run by `tests/unit/problems/reading-cases.test.ts`):

| The answer | Reads as |
|---|---|
| A body that is a problem document: JSON, nested no deeper than `MAX_BODY_NESTING`, valid against the protocol's schema (a mistyped core member, such as a `status` of `"422"`, makes it no problem) | The problem as received, its extra members kept. A missing `status` is filled from the answer when the answer's is an HTTP status, from 100 to 599, and a missing `retry_after` from `Retry-After` beside a `retry` of `yes`. |
| A server error (`5xx`) whose body is no problem document, on a route that creates a run (`execute`, `start`) | `client.outcome_unknown`: something in front of the runtime may have answered, such as a gateway's `504` after its own time limit or a proxy's `502`, and the run may have started behind it. |
| Any other non-`2xx` body that is no problem document, on a status exactly one core code is raised with and that code needs no fact only the runtime knows | That code with the answer's status, such as `request.method_not_allowed` for a bare `405` and `runtime.unavailable` (with `retry_after` from the header) for an empty `503`. On a route that creates a run (`execute`, `start`), a code whose `retry` is `yes` is not inferred, since an answer that is no problem never invites a repeat of a run. |
| Any other non-`2xx` body that is no problem document, such as a proxy's HTML page or a bare `404` | `client.response_unreadable` with `{ status }`. |
| A redirect (`3xx`) on a route that creates a run | `client.response_unreadable` with its status: the client never follows it, since following it would send the request a second time. A redirect on any other route is followed. |
| A `2xx` whose body is not the route's result | `client.response_unreadable` with that status, except on a route that creates a run (`execute`, `start`), where the runtime accepted the request and the run may exist: `client.outcome_unknown`, naming the run in its parameters and as the problem's `pipeline_run_id` whenever the body names one as a non-empty string. A `start` whose `pipeline_run_id` is empty is no result either, since it names no run to read. |
| A `202` on `execute` | `client.follow_failed` with the run's id (`RunStillRunningError`), in its parameters and as the problem's `pipeline_run_id`, since the run exists, or `client.outcome_unknown` when the answer names no run, its `pipeline_run_id` missing or not a non-empty string, the error then quoting the start of that body (`answerExcerpt`), which is no problem document. |

A failure to get an answer:

| The failure | Reads as |
|---|---|
| The connection could not be set up (a name lookup, a refused connection, the connect time limit, a refused certificate) | `client.unreachable` with `{ base_url }`. |
| The client's time limit on a call that creates nothing | `client.timeout` with `{ seconds }`. |
| The connection lost, or the time limit, after a request that creates a run left | `client.outcome_unknown`: the run may have started, so read the run history before starting it again. |
| The connection lost on a call that creates nothing | `client.unreachable`. |

Two refusals of a request carrying a method's tree are answered by the client itself before they reach the caller, each once (see [api-runner.md](./api-runner.md#sending-a-methods-tree)). A `422` `request.blobs_missing` lists in its `missing_blobs` parameter the blobs the runner's store no longer holds: the client uploads them and sends the request once more, and a second refusal reaches the caller as an `ApiResponseError` carrying that problem. A `422` refusing a tree the client prepared as past one of the runner's limits, a `method.package_invalid` problem naming the `limit` it reached (or the hosted platform's `method_tree_too_large` code, or pipelex-api's `MethodTreeTooLarge` error type), makes the client ask the handshake again and send the tree once more as the fresh limits say.

`src/runners/api/transport.ts` decides whether a failure proves the request never left; only such a failure counts as one that created nothing.

A body read as a problem is decoded by `parseJsonBody`: JSON nested no deeper than `MAX_BODY_NESTING`, with no `NaN` or `Infinity` and no number too large for a double, such as `1e999`, which would otherwise read as `Infinity`; a body breaking any of them is no problem document. A route's result is read as `JSON.parse` reads it, as `res.json()` did, so a number too large for a double reads as `Infinity` and no nesting is refused: a successful run, which may have been paid for, is never read as a failure for the shape of its output. A `Retry-After` header is read as delta-seconds written in ASCII digits or as an HTTP date (`retryAfterSeconds`), in exactly the forms RFC 9110 has a recipient accept (`parseHttpDate`): the IMF-fixdate `Sun, 06 Nov 1994 08:49:37 GMT`, the obsolete RFC 850 form `Sunday, 06-Nov-94 08:49:37 GMT`, whose two-digit year reads as the year ending in those digits from 49 years before now to 50 years after, and the asctime form `Sun Nov  6 08:49:37 1994`. Day and month names are case-sensitive, the zone is the literal `GMT`, the day name is not checked against the date, a date that does not exist, such as the 31st of February or the hour 24, is unreadable, and a second of 60 counts as the next minute, unless it carries the date past the year 9999. Any other value, a number too large to hold exactly included, gives no delay, and reading it never throws.

## The codes the client raises itself

| Code | When |
|---|---|
| `client.not_configured` `{ setting }` | The base URL is not host-only, the API key holds a character the `Authorization` header cannot carry as written, anything but visible ASCII, such as a line break or a space at its end, a NUL or a letter past ASCII (`api_key`, refused when the client is constructed, the key never quoted), an API key is set with no base URL set (`base_url`, refused when the client is constructed rather than send the key to the default base URL), or no runner is configured for a command. |
| `client.argument_invalid` `{ argument, reason }` | An argument refused before any request left: `files` and `tree` together, an empty tree, a tree past the inline limit a runner with no blob store announces, a command line naming a method that is not one tree, an argument passed through `extra` that the client reserves, method files that are not an array of file entries, a body that does not serialize as JSON, a CLI option's value. |
| `client.file_unreadable`, `client.write_failed`, `client.target_exists` | A local file the CLIs cannot read, cannot write, or would overwrite. A `reason` the system gave is its error code in lower case, such as `enoent`, `eacces`, `enametoolong` or `eloop`, so a path refused for another cause than its absence never reads as missing (`fileErrorReason`, over `systemErrorCode`, the one reader of a system error's code). An install that fails is `client.write_failed` only when the system names the path it refused, never naming the install location `local` or `global` as a path: a method whose name or file would land outside its install directory is `method.package_invalid` (reason `invalid_method_name` or `invalid_tree_path`), its owner's to fix, and any other failure, such as one of the install's telemetry, `runtime.unexpected` (`installFailureProblem`). |
| `client.tool_missing`, `client.tool_outdated` | A program a CLI runs (`pipelex`, `pipelex-agent`, `plxt`, `uv`, `codex`) is missing or older than the CLI needs. An install `mthds-agent` attempts (`install`, `runner setup pipelex`, `--auto-install`) without `uv` is `client.tool_missing` naming `uv`, and one `uv` ran and failed is `client.tool_missing` naming the program the CLI runs, such as `plxt`, never the package `uv` installs it from, such as `pipelex-tools` (`toolInstallProblem`). |
| `method.not_found`, `method.fetch_failed` `{ method_ref }` | `mthds-agent install`, `publish` and `share` found no method at the address or directory given (`method.not_found`), or could not read it from GitHub, which was unreachable, rate limited, refusing with a `403` or failing with a `5xx` (`method.fetch_failed`, worth a retry). Through the `gh` CLI, GitHub's status is read where `gh` names it, as `HTTP 404`, never as a bare number a quoted path or SHA may hold. A token GitHub refuses, from `GITHUB_TOKEN` or the `gh` CLI, is `client.not_configured` naming `GITHUB_TOKEN`, and a local directory the system refuses to read is `client.file_unreadable`. |
| `security.input_path_refused` `{ rule }` | A file a bundle names lands outside the bundle's root, or a tree path the pipelex runner would write a method's file to escapes the method's directory. |
| `runtime.unsupported` `{ capability }` | The runner cannot do what was asked, such as `check_model` on the API runner. |
| `runtime.unexpected` | A failure no other code describes. |

`PipelexRunner` raises a `ProblemError` too. A program it runs that is not on the PATH is `client.tool_missing`; a failure `pipelex-agent` printed as a problem on stderr is that problem, relayed; a `pipelex run` the person interrupted is `client.aborted`; a health check `pipelex doctor` did not answer in time is `client.timeout`, one where it found issues `runtime.misconfigured`, whose message quotes what doctor printed and which names no component to its caller, that parameter being operator-only and named only in the operator's own step, and one where doctor printed more than the check reads (`HEALTH_MAX_BUFFER_BYTES`, far past a full report), which `execFile` kills as it kills one out of time, `runtime.unexpected` saying so; a working memory written by a pipelex too old for the standard is `client.tool_outdated` naming its version; any other failure is `runtime.unexpected`, its message holding what the program printed, since the bare `pipelex` prints human text, never a problem.

A problem the client builds carries the step of its own caller for an `input` or `runtime` problem (the caller acts, or waits and retries), and someone else's for a `method`, `account` or `operator` one, unless the builder names the reader.

## How to classify an error in client code

Import from `mthds/errors` in a module that may end up in a browser bundle, then branch on the code:

```typescript
import { ProblemError, ERROR_CODES } from "mthds/errors";

export function toUserMessage(err: unknown): string {
  if (!(err instanceof ProblemError)) return "Unexpected error.";
  switch (err.code) {
    case ERROR_CODES.CLIENT_UNREACHABLE:
      return "Cannot reach the runtime. Check that it is running.";
    case ERROR_CODES.CLIENT_OUTCOME_UNKNOWN:
      return "The run may have started: look at the run history before starting it again.";
    default:
      // `input` is the caller's to fix; anything else is not, so give support the request id.
      return err.domain === "input" || err.requestId === undefined
        ? `${err.problem.detail} ${err.nextStep.detail}`
        : `${err.problem.detail} (request id ${err.requestId})`;
  }
}
```

`instanceof` fails across a Next.js Server Action boundary, which serializes the error. Return `err.problem`, a plain JSON document, and classify it by its `code` on the other side.

## Which failures `??` tolerates

A pipe whose output is declared `??` turns its own failure into an absence that carries the problem, and the run goes on, for the codes the registry calls tolerable (mthds `docs/spec/error-registry.md`, "Tolerable Codes"). A runtime asks from the code alone, never from its domain, its retry verdict or its status:

```typescript
import { isTolerableCode } from "mthds/errors";

isTolerableCode("model.content_refused"); // true
isTolerableCode("run.cancelled"); // false
isTolerableCode(code, EXTENSION_ENTRIES); // a code of an extension registry too
```

- **The registry that declares the code decides.** This package vendors the core registry only, so the owner of an extension prefix passes its own entries, keyed by code, as the second argument. They are read for a code the core does not declare, and never change a core code's answer.
- **A code that says nothing is not tolerable**, and neither is one no registry declares. A registry document leaves `tolerable` out of an entry that is not, while every entry of `CORE_REGISTRY` states it, `true` or `false`. `isTolerableCode` takes extension entries of either form.

A batch goes on past an item that failed with a tolerable code, unless the code says that what the items draw on is spent, such as a quota (mthds `docs/spec/error-registry.md`, "Codes That Stop a Batch"). It then starts no other item, and gives each one left a gap of the kind `not_attempted`. A runtime asks the same way, with the same extension entries:

```typescript
import { isBatchStoppingCode } from "mthds/errors";

isBatchStoppingCode("provider.quota_exhausted"); // true
isBatchStoppingCode("provider.rate_limited"); // false: it may end while the batch runs
isBatchStoppingCode(code, EXTENSION_ENTRIES);
```

An entry's `stops_batch` follows the rules of `tolerable`: left out of a registry document's entry it is `false` for, stated by every entry of `CORE_REGISTRY`. Only a tolerable code can stop a batch, so `isBatchStoppingCode` answers `false` for an extension entry that states `stops_batch` and not `tolerable`.

The absence a tolerated failure leads to is typed in `mthds/protocol`: see [architecture.md → "An absent value is an absence document"](./architecture.md#an-absent-value-is-an-absence-document).

## Items and suggested fixes

A problem with several faults, a run route refusing an invalid method for one, lists them in `errors`, and an invalid verdict of `validate` or `pipe-io` lists its faults the same way. Each item carries its own `code`, its `detail`, its `params`, where it happened (`location`) and, when the runner can derive one deterministic correction, a `suggested_fix`:

```json
{
  "code": "model.unknown",
  "detail": "The model 'gpt-5.1' is not in the model deck.",
  "params": { "model": "gpt-5.1", "model_type": "llm", "suggestions": ["gpt-5"] },
  "location": { "pipe": "summarize", "field": "model", "file": "demo.mthds" },
  "suggested_fix": {
    "fix_code": "rename-model",
    "description": "Replace model 'gpt-5.1' of pipe 'summarize' with 'gpt-5', its one close match in the model deck",
    "safety": "unsafe",
    "ops": [
      { "kind": "remap_value", "table_path": ["pipe", "summarize"], "key": "model", "mapping": { "gpt-5.1": "gpt-5" } }
    ]
  }
}
```

A `SuggestedFix` is read by a person or an agent, who reads its `description`, and by a program applying it, which reads its `ops`, semantic patches over the `.mthds` document addressed by TOML table path, and applies it only when `isApplicableFix(fix)` holds, without asking only when `fixSafety(fix)` is `safe`. `fix_code` names the rule that produced the fix, and `file`, when present, is the only file the operations may touch.

## What the CLIs print

**`mthds`** prints a failure as plain lines (`renderProblemLines`, through `formatCliError` in `src/cli/commands/error-output.ts`), on `run`, `validate`, `build` and the validation step of `install`, and prints an invalid verdict's items the same way (`formatItemLines`). For an `ApiResponseError`, the route and the status come before the next step, followed by what the server said (`answerExcerpt`) when the body is no problem document, so that a gateway's `{"detail":"Invalid authentication token"}` read as `client.response_unreadable` still reaches the person:

```text
The method does not validate: The method does not validate.
POST /v1/execute failed (422 Unprocessable Entity).
Next step: Fix each fault the problem's errors list, then validate the method again.
Code: method.invalid (domain method, retry no)
Request id: req_9f2c1ab3
- model.unknown: The model 'gpt-5.1' is not in the model deck. (pipe 'summarize', field 'model', file 'demo.mthds')
  Suggested fix (unsafe, rename-model): Replace model 'gpt-5.1' of pipe 'summarize' with 'gpt-5', its one close match in the model deck
```

**`mthds-agent`** writes every failure on stderr as one problem and exits `1` (`src/agent/output.ts`), as the CLI I/O contract asks (mthds `docs/spec/cli-io-contract.md`, "Error Propagation"). Every command accepts `--error-format markdown|json`, on the command or before it, and when it is given more than once the last one written wins, as for any option, whichever command runs and whenever it fails; without it the error stream takes `--format` when that names `json`, and is Markdown otherwise:

- **Markdown**, the default, for the agent reading it: the title, the detail, the command's own sentence, the next step, the code with its domain and retry verdict, the request id and the run when the problem names them, every item with its suggested fix, then sections for the extras below.
- **JSON** (`--error-format json`), for a program: the problem document without `status`, with the command's own sentence in `message` and these extras beside the core members: `server_answer` (on a failure read from an answer of the runtime, the `route` that answered, its `status` and, when the body is no problem document, its `excerpt`, as `answerExcerpt` cuts it), `recovery` (how to install a missing tool), `is_valid: false` (on an invalid verdict, beside its `errors`), `skipped_methods` (the methods the resolver refused, on every failure raised once a repository was read), `registrations` (what mthds.sh answered for each method of a failed publish) and `withheld_files` (the secret files left out of the method sent, each `{path, reason}`, see [api-runner.md](./api-runner.md#sending-a-methods-tree)). An extra never replaces a member the runtime's problem holds under the same name: the problem's member is kept, and the extra is written in neither form, the Markdown form rendering no section for it, so both forms carry the same extras.

On the pipelex runner, a command forwarded to `pipelex-agent` has its failure written by `pipelex-agent` itself (`src/agent/commands/pipelex-passthrough.ts`): `pipelex-agent` accepts `--error-format` after a command only, so `mthds-agent` moves the option there wherever it was given, by the same last-one-wins rule, and drops it for `inputs`, which takes none and whose failures `pipelex-agent` always writes as JSON. `plxt fmt` and `plxt lint` never forward it to `plxt`, which takes no such option, wherever it stands before `--`, nor any other option the program declares (`--runner`, `--log-level`, `--auto-install`, `-L`/`--library-dir`), in any form the command line's parser reads it in, while everything from `--` on is forwarded as written, a `--` written between `plxt` and its command being given back after the command (`src/agent/commands/plxt.ts`). A runner's problem is relayed whole, its code and items included, and an invalid verdict of `validate` or `inputs` is the `method.invalid` problem holding the verdict's items. With the Markdown format, `validate` on the API runner prints the runner's own rendering of the invalid verdict when it sends one. A warning a command writes on stderr takes the error stream's form (`agentWarning`).

The Codex hook (`mthds-agent codex hook`) runs `pipelex-agent validate bundle --format json --error-format json` and reads its stderr as a problem: a failure of the environment (domain `account`, `operator` or `runtime`, or one of the client codes of the machine's set-up, `client.not_configured`, `client.tool_missing` and `client.tool_outdated`) is passed to the agent as context, any other blocks the edit with each item and its suggested fix. A problem whose domain the hook does not know reads as the codes of its family the hook knows: it warns only when every one of them would. A problem of a family it knows nothing of, such as an extension code like `pipelex.validation.foo` or a core family newer than the vendored registry, blocks the edit: the protocol reads it as `runtime` for display, as every other reader of this CLI does, but a gate fails closed rather than pass a fault of the file off as the environment's. It also reads the envelope a `pipelex-agent` that predates problem documents writes (`error_domain`, `validation_errors`), until this CLI's pipelex floor writes problems.

## The vendored registry

The registry's JSON snapshot is vendored byte for byte at `scripts/registry/mthds-error-registry.json`, with where it came from in `scripts/registry/mthds-error-registry.source.json` (the mthds commit, the version and the snapshot's SHA-256). `scripts/gen-error-registry.mjs` generates `src/problems/registry.generated.ts` from it: the version, the base URL, the extension prefixes and families, a constant per code, the typed parameters of every code, and every entry's title, domain, retry verdict, status, templates, steps, `tolerable` and `stops_batch`. It refuses a `stops_batch` of `true` on a code that is not tolerable, and a template holding a lone `{` or `}`, or naming a parameter its code does not declare, and `renderTemplate` throws on a lone brace too, and on a placeholder naming a parameter the occurrence does not give, since a template names only parameters every occurrence of its code gives. Never edit either by hand.

To move to another registry:

1. Vendor it, which regenerates the module: `make vendor-error-registry REF=<tag or commit>` reads it from the mthds checkout beside this repository (`MTHDS=<checkout>` names another), and `make vendor-error-registry RELEASE=<version>` downloads the asset of a standard's release.
2. Move `MTHDS_ERROR_REGISTRY_TARGET_VERSION` in `src/problems/registry-target.ts` to its version.
3. Run `npx vitest run tests/unit/problems/` and `make local-test` from a checkout that has `../mthds` beside it. `tests/unit/problems/registry.test.ts` checks the snapshot against its source record, the version against the target, the module against the generator (`node scripts/gen-error-registry.mjs --check`), every entry against the protocol's closed lists, and, when `../mthds` holds the recorded commit, the snapshot against the registry at that commit. CI has no `../mthds` checkout and skips that last check, so `make local-test`, which runs it, is the only run that makes it; without the checkout it skips the check and says why.

`make error-registry` regenerates the module alone, after a change to the generator.

## See also

- [architecture.md](./architecture.md) — the `protocol/ ⊥ runners/` split, the entry-point table and the rationale for `mthds/errors`.
- [api-runner.md](./api-runner.md) — pointing the client at a hosted or a self-hosted runner.
- [run-lifecycle.md](./run-lifecycle.md) — `execute` and `start`, and reading a run by its id after `client.follow_failed` or `client.outcome_unknown`.
