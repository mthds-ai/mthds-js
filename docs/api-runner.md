# Using a runner API — hosted or self-hosted

`mthds-js` runs methods either with the **`pipelex` runner** (a Python CLI on your machine, the default) or with an **HTTP runner** — an MTHDS-compliant API server. This page is about the HTTP runner: how to point the CLI and SDK at one.

The `pipelex` runner can reach the hosted API too, by another route: pipelex executes a run on this machine or on the hosted Pipelex API, as its own `[run] execution` setting or a `--hosted`/`--local` flag says, with its own key (`PIPELEX_API_KEY` in `~/.pipelex/.env`, which `mthds login` saves). That route is pipelex's, and `CLI.md` describes it under "Where the pipelex runner executes a run"; this page is about the HTTP runner.

There are two common targets, and the same `MthdsApiClient` and `mthds` CLI drive both:

- **Self-hosted** — a bare [`pipelex-api`](https://docs.pipelex.com/latest/api-server/) runner you boot yourself (source-available under the Elastic License 2.0, stateless). It listens on port 8081, so the default base URL, `http://localhost:8081`, reaches one running on this machine.
- **Pipelex Hosted API** — the managed runner at `https://api.pipelex.com`. Authenticated, with durable runs. It is never the default: set the base URL to reach it.

The MTHDS Protocol surface is identical on both. The only things that change are the **base URL** and whether you need a key.

```mermaid
flowchart LR
    subgraph mthds[mthds-js]
      cli[mthds CLI]
      sdk[MthdsApiClient]
    end
    mthds -->|"{base}/v1/*"| hosted["Pipelex Hosted API<br/>api.pipelex.com<br/>auth · durable runs"]
    mthds -->|"{base}/v1/*"| self["Self-hosted pipelex-api<br/>localhost:8081<br/>source-available · stateless"]
```

## One base URL

There is a single configuration pair. The base URL is the **host only — no version prefix**; the SDK composes every endpoint as `{base}/v1/{endpoint}`.

| Config key | Env var | Default |
|---|---|---|
| `base-url` | `MTHDS_BASE_URL` | `http://localhost:8081` |
| `api-key` | `MTHDS_API_KEY` | (empty) |

The default base URL serves a keyless client only. A key belongs to the runner that issued it, so a client with an API key and no base URL set (no `baseUrl`, no `MTHDS_BASE_URL`, no `base-url` in the config file) is refused at construction with `client.not_configured` naming `base_url`, and nothing is sent: set the base URL of the runner the key belongs to, such as `https://api.pipelex.com`, or `http://localhost:8081` for a local runner that takes a key. In the SDK that is `baseUrl` or `MTHDS_BASE_URL`; for the `mthds` and `mthds-agent` CLIs it is `MTHDS_BASE_URL` or `mthds config set base-url`.

So `execute` hits `<base>/v1/execute`, `validate` hits `<base>/v1/validate`, and so on. `/health` is the exception — it is origin-level, resolving to `<scheme>://<host>/health`, not under `/v1`.

Environment variables take precedence over the config file. The `MthdsApiClient` constructor reads `MTHDS_BASE_URL` / `MTHDS_API_KEY` as fallbacks, and an explicit `baseUrl` / `apiKey` overrides them — the constructor doesn't read the config file itself; the CLI loads the file and passes the resolved values in. Configuration is stored in `~/.mthds/config` and shared with `mthds-python`.

The key is a secret, and nothing either CLI prints shows it whole: `config set`, `config get` and `config list` of `mthds` and `mthds-agent`, `mthds runner status` and both `runner setup api` commands show it masked by `maskSecret` (`src/config/secrets.ts`), never more than a quarter of its characters, such as `plx_sk_a1b2c…9f3e` for a Pipelex key, and `…` alone for a key shorter than sixteen characters. `mthds-agent` sets `"masked": true` beside a masked value. A base URL holding an `@`, which may be credentials and which the client refuses, has everything before its last `@` replaced by `…` (`maskUrlCredentials`) wherever a CLI, `mthds-agent doctor` included, or the client's refusal shows or quotes it: credentials only ever stand before an `@`, so the rule hides them however the URL is written, and needs no parsing that could disagree with the URL parser. No command prints the raw key: read it where it is set. The rule is in [CLI.md → "Secrets are never shown whole"](../CLI.md#secrets-are-never-shown-whole).

> The base URL must be host-only — `http`/`https`, no path, query, fragment, or credentials. A path-prefixed value such as `…/v1` would compose into a malformed `/v1/v1/…` endpoint, so the client rejects it up front.

## Hosted vs. self-hosted at a glance

| | Pipelex Hosted API | Self-hosted bare runner |
|---|---|---|
| Base URL | `https://api.pipelex.com` | your host, e.g. `http://localhost:8081` (the default) |
| API key | required | optional (anonymous is fine) |
| Protocol surface (`execute` / `start` / `validate` / `models` / `version`) | ✅ | ✅ |
| Blocking `POST /v1/execute` | declined (`501` `runtime.unsupported`, capability `synchronous execution`) | ✅ — bounded by your reverse proxy |
| How `mthds run pipe` / `run bundle` run | `POST /v1/start`, then followed through `/v1/runs/{id}/status` and `/results` | blocking `POST /v1/execute` |
| Durable poll-by-id (`/v1/runs/*`) | ✅ — the CLI follows its own runs; the full lifecycle is in [`@pipelex/sdk`](./run-lifecycle.md) | ❌ stateless — those routes `404` |
| Client-supplied `pipeline_run_id` | rejected (`422`) | accepted (passed via `extra`) |

## Setup

### Hosted

```bash
mthds config set runner api          # switch from the local pipelex runner to the HTTP runner
mthds config set base-url https://api.pipelex.com
mthds config set api-key YOUR_KEY
```

Or run `mthds runner setup api` for an interactive prompt (base URL + masked key).

This `api-key` is the HTTP runner's own. It is not the `PIPELEX_API_KEY` that `mthds login` and `pipelex login` save to `~/.pipelex/.env` for the `pipelex` runner's hosted runs: each route reads only its own key, and setting one does not set the other.

### Self-hosted

Boot a bare runner, then point at it — no key needed. The `base-url` line also overrides a base URL saved earlier, such as the hosted one above; with nothing saved, a runner on this machine's port 8081 is already the default:

```bash
mthds config set runner api
mthds config set base-url http://localhost:8081
```

See the [`pipelex-api` documentation](https://docs.pipelex.com/latest/api-server/) for how to run the server, and its [configuration page](https://docs.pipelex.com/latest/api-server/configuration/) for its settings.

## How runs behave against each

**Running and waiting.** `mthds run pipe` and `mthds run bundle` run a method and wait for its result through `MthdsApiClient.runAndWait`, which reads the runner's `GET /v1/version` handshake first and chooses the route by what it names (see [run-lifecycle.md](./run-lifecycle.md#runandwait--run-and-wait-on-any-runner)):

- *Hosted* (the handshake's `implementation` is `pipelex-hosted`): the hosted API declines the blocking `POST /v1/execute` with a `501` `runtime.unsupported` naming `synchronous execution`, and its gateway would cut a blocking call at about 30 seconds anyway. The CLI starts the run with `POST /v1/start`, prints `Run <id> started.` as soon as the start is acknowledged, so a user who interrupts the wait can find the run, reads `GET /v1/runs/{id}/status` every two seconds, or as long as a `Retry-After` asks, until the run ends, then reads `GET /v1/runs/{id}/results`. The blocking execute is never tried there.
- *Self-hosted, or any other runner:* the blocking `POST /v1/execute`, as before. The runner holds the connection as long as it needs, but your own reverse proxy (nginx, ALB, Cloud Run, …) typically imposes an idle timeout (~60s); raise it for long runs. When the runner declines the blocking route with a `501` `runtime.unsupported` naming `synchronous execution`, which it answers before any run exists, that one call falls back to start-and-follow; that fallback serves a hosted API whose `GET /v1/version` gave no usable answer, since a runner naming `pipelex-hosted` is started and followed from the first call. An open runner on direct orchestration declines `POST /v1/start` the other way, with a `501` naming `asynchronous execution`, and that refusal is reported as it is.

A followed run that ends without a result (`FAILED`, `CANCELLED`, `TERMINATED` or `TIMED_OUT`) exits non-zero with the run's own problem, the `run_error` the results route's `409 run.failed` nests, its `Run:` line naming the run (`RunFailedError`). A read of the run that fails with a fault that may pass (no answer, a `429` rate limit, though not a used-up quota such as `account.quota_exhausted`, whose `retry` is `no`, a `502`, `503` or `504`, any problem whose `retry` is `yes`, or a signed link that could not be downloaded) is read again at the pace its `Retry-After` asks for, up to 30 seconds, for up to two minutes of failures in a row. The wait exits non-zero with `client.follow_failed` naming the run, the original error as its cause, after 20 minutes, the blocking execute's own ceiling, after those two minutes, and on a refusal that will not pass; its message says whether the run had ended and points at `GET /v1/runs/{id}/results` or `/status` rather than at running the method again. A completed run whose results hold no working memory exits the same way, saying so.

The async `start` primitive on its own, which returns the run's id without waiting, is `client.start` in the SDK and `mthds-agent run start` on the agent CLI.

**Durable poll-by-id.** Following a run by its `pipeline_run_id` is a hosted-API feature. `mthds-js` follows only the runs `runAndWait` starts, through the status and results routes; the durable lifecycle as a surface of its own (reading any run by id, its progress, artifact selection, resuming a wait) is provided by [`@pipelex/sdk`](./run-lifecycle.md). A bare runner is stateless and has no run store, so its `/v1/runs/*` routes `404`. For fire-and-forget completion against a bare runner, `pipelex-api` offers HMAC-signed webhooks via its `callback_urls` extension arg (passed through `extra`).

**Output shape.** Both paths return the shape `execute` returns, so `mthds run` prints the same `pipe_output` either way. The blocking path returns the runner's native `pipe_output`. On the followed path the results route's `working_memory` becomes `pipe_output.working_memory`, beside the run's id, and every other artifact of the results (`main_stuff`, `graph_spec`, `tokens_usages`, `result_line` and the I/O artifacts) rides the result's top level, which `--output` writes whole. A working memory the results read handed back by reference, because inline it would have passed the gateway's size limit, is downloaded from its signed link with no credential; any other artifact handed back that way stays under `artifact_links`.

## Sending a method's tree

A method is more than its `.mthds` text: its custom Python (`funcs/*.py`, `structures/*.py`), its templates, its images and its manifest travel with it. The MTHDS standard calls that set of files the method's tree and defines which files belong to it (see [method-tree.md](./method-tree.md)); a runner receives the tree as the `files` map of `POST /v1/execute`, `POST /v1/start` and `POST /v1/validate`, and of the Pipelex API extension `POST /v1/pipe-io`, each key a tree path and each value a file entry (a text, a `{ base64 }` object or a `{ sha256, size }` hash).

**What a command line sends.** `mthds run bundle`, `mthds run pipe`, `mthds validate pipe`, `mthds build inputs pipe`, `mthds-agent validate bundle`, `mthds-agent validate pipe`, `mthds-agent inputs bundle`, `mthds-agent inputs pipe` and `mthds-agent run start` resolve their target into one tree with `resolveMethodTarget` in `src/runners/method-target.ts`:

- A directory is listed from its root, which Manifest Discovery finds.
- A `.mthds` file under a `METHODS.toml` is sent in that manifest's tree, the file being the bundle the command named.
- A `.mthds` file with no manifest above it is a one-file tree, so nothing beside it travels. Name its directory, or add a `METHODS.toml`, to send the files beside it.
- Inline `--content` is a one-file tree of its own, under the tree path `bundle.mthds`.

A request carries one tree, so on the API runner a library directory (`-L`) cannot add a second one. A library directory inside the tree's root adds nothing, the tree already holding its files. When a `.mthds` file is named alone, the outermost library directory holding it becomes its root, whatever order the `-L` flags come in, so `mthds run bundle child.mthds -L ./method/` sends the whole directory with `child.mthds` as the bundle to run, as the pipelex runner loads the directory beside the file; every other library directory must then lie inside that root. Any other library directory is refused with a message saying how to make one tree of the files. Library directories do not apply to `--content`, a one-file tree of its own, so a global `-L` neither joins nor refuses it. `mthds-agent run start` and the inputs commands take `-L` as `run bundle` does. The pipe that runs is `--pipe` when given, else the named bundle's `main_pipe`; a named bundle that declares no `main_pipe` is refused without `--pipe` ("Could not determine pipe code"), since the runner would otherwise start where the tree's manifest says, which is not the bundle that was named. The inputs commands ask `POST /v1/pipe-io` for `--pipe` when given, else for the named bundle's `main_pipe` qualified with that bundle's own domain (`entryPipeRef`), so a tree where two domains declare the same pipe code is never ambiguous; a directory, or a named bundle declaring no `main_pipe`, leaves the pipe to the runner, which takes the method's entry pipe and whose answer names it, since a template runs nothing.

**Secret files stay on the machine.** Before a command sends a method, it reads every file of the tree and leaves out each one that looks like a secret (`screenMethodTree` in `src/runners/tree-screening.ts`). The rule, in `src/runners/secret-files.ts`, finds a file by its name, such as a `.key` file that is no Keynote deck, a `.p12` or `.kdbx` store, `id_rsa` or `credentials.json`, or by a well-known key format in its content, such as a private key block, an AWS access key id or a GitHub token. It is a tripwire for the well-known shapes, not a promise that a method holds no secret. It covers every command listed above, and `mthds install` when it validates a method on the API runner; the install itself still writes the whole tree on this machine.

- The tree sent is the listing of the files kept, with the digest of that listing, so neither the `files` map, nor the digest and the blobs posted to `POST /v1/blobs/missing`, nor an upload knows of a file left out. Each file is checked against the hash it was listed with when it is screened and again when it is sent, so a file changed in between is refused.
- The command names each file left out, with the reason and never the matched text. `mthds` prints a warning on stderr before it sends. `mthds-agent` writes a warning on stderr once the command has succeeded, with the files in `withheld_files` (`[{path, reason}]`) when the error stream is JSON; when the command fails, the files are in `withheld_files` of the problem itself, or in its "Files not sent" section in Markdown, so the problem stays the one document on stderr.
- Nothing stands in for a file left out, so a step that reads it finds it missing, and a validation can report it so.
- Every run and validation reads the method's bundles and its root `METHODS.toml`, so a method without one of them would be another method. When one of them looks like a secret, nothing is sent and the command fails with a `client.argument_invalid` whose reason is `secret_in_method`, naming the file. Inline `--content` is a bundle, and is refused the same way.
- The pipelex runner reads the method where it is on this machine, so nothing is screened for it.

`MthdsApiClient` screens nothing: a program that hands it a `tree` or a `files` map chooses what it sends.

**How the client sends it.** `MthdsApiClient` takes the method either as `tree`, a `MethodTreeSource` such as the `MethodTree` the lister returns, or as a ready `files` map, never both, and never an empty one: a tree holds at least one file, so an empty `files` map or tree is refused before anything is sent, with one message whatever the call (`assertOneMethodSource` and `EMPTY_METHOD_TREE_MESSAGE` in `mthds/protocol`). `tree` and `bundleMain` are client-side options, so like the protocol's own fields they are refused inside `extra`. A `files` map is posted as given. A tree is sent by the rule of the standard's "Sending files by hash" section:

- The client asks the runner's `GET /v1/version` handshake and keeps the answer for `HANDSHAKE_TTL_MS` (five minutes), so a long-lived client sees a runner's redeploy. The handshake says whether the runner keeps a blob store (`blob_store`), and the hosted runner announces its tree limits under `limits.method_tree`, which the CLI hands to the lister so that a folder handed over by mistake is refused while it is listed, before anything is read or hashed (`methodTreeLimits()`).
- A refusal can show the kept handshake to be stale: `POST /v1/blobs/missing` answering `404` (the runner no longer keeps a blob store), or a run, a validation or a pipe I/O read refusing the tree as past one of the runner's limits (its limits changed). The standard asks only for a problem naming the limit, so the client recognizes the refusals that carry one: a `422` `method.package_invalid` whose parameters give the `limit` it reached, as the runner sends it, a `422` whose `code` is `method_tree_too_large` from the hosted platform, which also carries `limit: {name, value, reached}`, and a `422` whose `error_type` is `MethodTreeTooLarge` from an earlier pipelex-api, which the platform relays when the runner behind it refuses the tree. The client then drops the kept handshake, asks again, prepares the tree as the fresh answer says and sends once more. It retries once; a second refusal reaches the caller. A caller's own `files` map is never resent, since the client did not choose its form.
- The whole tree travels inline when the runner keeps no blob store, or when its inline map weighs `INLINE_TREE_MAX_BYTES` (256 KiB) or less and no more than the runner's announced `max_inline_bytes`. The weight is what the request spends: the map serialized as JSON with no whitespace, in UTF-8, so a binary file counts as its Base64 text, about a third more than its bytes. A runner with no blob store that announces `max_inline_bytes` has a tree past it refused here, naming the limit, rather than sent to be refused: first by the files' own sizes, before anything is read, then by the encoded map.
- Otherwise every file travels by hash. The client posts the tree's digest and its distinct blobs to `POST /v1/blobs/missing`, uploads each blob the answer names to the target the runner gave for it, at most four at a time, and then sends the map of hash entries. A tree is never split between the two forms, so a run of an unchanged large method uploads nothing. A file is read at most once per request: the bytes read to weigh the inline map are the bytes an upload sends.
- An answer of `POST /v1/blobs/missing` that is not shaped as the protocol says (no `missing` list, or an entry without a well-formed `sha256`, `size` or upload target) raises `MalformedBlobsAnswerError`, a `ProblemError` of `client.response_unreadable` that names the entry's index and, when it has a well-formed one, its blob, and never quotes the upload URL. Nothing is uploaded.
- An upload sends exactly the method and headers the runner gave. It never carries the client's `Authorization` header, and it carries the client's `User-Agent` only when the target shares the runner's origin. A `412` answer means the store already holds the bytes, which counts as uploaded. The first failed upload stops the rest: no further upload starts, those in flight are aborted, and the failure raises `BlobUploadError`, which names the blob, the status and the target's host, never its URL, since an upload URL can carry a signature. It is a `PipelineRequestError` that carries no problem yet, since the store may lie outside the runtime and the registry has no code for it.
- When the runner refuses a by-hash request with a `422` `request.blobs_missing`, because a blob expired between the check and the run, the client asks `/v1/blobs/missing` for the blobs its `missing_blobs` parameter lists, uploads them, and sends the request once more. A second refusal reaches the caller as an `ApiResponseError` carrying that problem, and so does a refusal naming a blob the request did not carry, which only a runner at fault sends and which the client does not answer. A `/v1/blobs/missing` answer naming a blob the tree does not hold is refused before anything is uploaded, as a `PipelineRequestError` carrying no problem yet.

`prepareMethodFiles(tree)`, `findMissingBlobs(request)` and `uploadBlob(blob, bytes)` expose the same steps to a caller that drives them itself.

**On the pipelex runner.** The pipelex runner keeps no blob store, so it hands pipelex the tree as a directory. A tree the lister read from this machine is handed over where it is, its root, without being copied; a `files` map, or any other tree, is read in full, checked as a runner receiving it checks it (`readFileEntryObject` in `src/method-tree/file-entries.ts`), and written into a `method/` directory of its own inside a temporary directory, a text entry as UTF-8 and a Base64 entry decoded, while the inputs, the working memory and the results of the run are written beside that directory, never inside it, so no artifact lands on a file of the method. A named bundle (`bundleMain`, which must be a `.mthds` file of the tree) runs with `pipelex run bundle <bundle> -L <directory>`. With none named, `pipelex run bundle <directory>` is handed the directory itself, and pipelex chooses the pipe to start at by the protocol's rule: the manifest's `main_pipe`, or, in a method with no manifest, the one `main_pipe` its bundles declare, refusing a method with no single pipe to start at. `pipelex validate bundle <directory>` is handed the directory too and validates every bundle of it, so it needs no pipe to start at. The check refuses, before anything is written, every map a receiver refuses: a key that is not a tree path, a name the membership rule never admits, such as a dot segment or a run's `inputs.json`, which pipelex would otherwise find in the directory and read as the run's inputs, colliding keys and a malformed entry. A hash entry in a caller's `files` map is refused there too, since no blob store resolves it. Its own `-L` directories are passed to pipelex as they are. When pipelex executes the run on the hosted Pipelex API instead (`[run] execution = "hosted"`), what travels is pipelex's own choice.

**Custom Python.** A `.py` file is only executed on a sandbox-hosted deployment; a runner with no sandbox refuses a method that needs one with `CustomCodeRequiresSandbox`.

## Minimum server version

The SDK composes every endpoint under `/v1`, so a self-hosted runner must mount its API at `/v1` (the MTHDS Protocol cutover). Older images mounted `/api/v1` and answer `404` on every call — including the `/v1/version` handshake. Upgrade your runner image before (or together with) this SDK version.

## SDK

```typescript
import { MthdsApiClient } from "mthds";

// Hosted
const hosted = new MthdsApiClient({
  baseUrl: "https://api.pipelex.com",
  apiKey: "your-api-key",
});

// Self-hosted (bare runner)
const selfHosted = new MthdsApiClient({
  baseUrl: "http://localhost:8081",
  // apiKey optional for an anonymous bare runner
});
```

With no options, the constructor reads `MTHDS_BASE_URL` and `MTHDS_API_KEY` from the environment, falling back to `DEFAULT_API_BASE_URL`, `http://localhost:8081`, for a keyless client; a client with a key and no base URL is refused (see [One base URL](#one-base-url)).

## See also

- [run-lifecycle.md](./run-lifecycle.md) — `execute` vs. `start`, and durable poll-by-id.
- [pipe-io.md](./pipe-io.md) — `pipeIo()`: a method's pipe I/O contracts, input form and output form in one call, with no dry run.
- [architecture.md](./architecture.md) — the SDK's protocol/runner split and the `MthdsApiClient` surface.
- [errors.md](./errors.md) — the problem document, the classes carrying it (`ApiResponseError`, `ApiTransportError`, `RunStillRunningError`) and how every answer is read.
- [`pipelex-api`](https://docs.pipelex.com/latest/api-server/) — the runner's documentation and its own [OpenAPI contract](https://docs.pipelex.com/latest/api-server/openapi/pipelex-api.openapi.yaml); its source is the [`api/` member of the pipelex repository](https://github.com/Pipelex/pipelex/tree/main/api). The MTHDS Protocol spec (`mthds-protocol.openapi.yaml`) lives in the standard repo.
