# mthds

CLI and SDK for **methods** — reusable workflows for AI coding agents.

The MTHDS open standard is defined at [mthds.ai](https://mthds.ai/latest/). Browse and discover public methods on the hub at [mthds.sh](https://mthds.sh).

## What is a method?

A method is a packaged workflow that an AI agent (like Claude Code) can use. Methods are stored in a registry and installed locally via their unique name.

## Quick Start

1. Browse methods on the hub at [mthds.sh](https://mthds.sh)

2. Install a method:
```bash
mthds install org/repo --method my-method
```

3. Install a runner to execute methods. [Pipelex](https://github.com/Pipelex/pipelex) is the reference runner (Python):
```bash
mthds runner setup pipelex
```
This installs pipelex and runs `pipelex init`, which first asks where your runs should execute. Its default answer, taken by pressing Enter, is the hosted Pipelex API, for which it gets a Pipelex API key through your browser; answer `2` (this machine) to run methods locally with your own provider keys instead.

4. Run a method:
```bash
mthds run method my-method
```

For the full CLI reference, see [CLI.md](./CLI.md).

### Install a method

```bash
npx mthds install org/repo-name
```

To install a single method from a multi-method repository:

```bash
npx mthds install org/repo-name --method my-method
```

The CLI will:

1. Fetch the `methods/` folder from the GitHub repository
2. Validate each method's `METHODS.toml` manifest
3. If `--method <name>` is provided, install only that method (errors if name not found)
4. Ask where to install — **local** (current project) or **global** (your machine)
5. Optionally install a [runner](#runners)
6. Copy each method's whole tree to `.mthds/methods/<name>/`: its `METHODS.toml`, its `.mthds` files and every other file the MTHDS standard counts as part of the method, such as its Python, templates and images, each with its exact bytes. Hidden files and folders, `__pycache__`, `node_modules`, virtual environments, nested repositories and packages, a run's inputs file named `inputs.json` or `inputs.toml`, and whatever a `.gitignore` or the manifest's `exclude` ignores stay behind. The tree is validated whole before it is installed, and a reinstall replaces the method's directory.

You can also install from a local directory:

```bash
npx mthds install --local /path/to/repo
```

### Install locations

| Location | Path |
|----------|------|
| Local | `<cwd>/.mthds/methods/<name>/` |
| Global | `~/.mthds/methods/<name>/` |

## Publishing a method

To make your methods installable via `npx mthds install`, you need a **public GitHub repository** with the right structure. Push it, then run `mthds publish org/repo-name`: mthds.sh reads each method from the repository's default branch and lists it, and the command shows each method's page or the reason it was refused. See [docs/publishing.md](docs/publishing.md).

### Repository structure

```
org/repo-name (or user-name/repo-name)
└── methods/
    ├── my-method/
    │   ├── METHODS.toml
    │   ├── main.mthds
    │   └── helpers/
    │       └── utils.mthds
    └── another-method/
        ├── METHODS.toml
        └── pipeline.mthds
```

### Rules

1. The repository must be **public** on GitHub. You can use `org/repo-name`, `user-name/repo-name`, or the full URL `https://github.com/org/repo-name`
2. The repository must contain a `methods/` folder at its root
3. Inside `methods/`, each subfolder is a **method package**
4. Each method package folder must contain a `METHODS.toml` file that follows the [manifest specification](https://mthds.ai/latest/packages/manifest/)
5. Each method package folder should contain one or more `.mthds` files (the actual method definitions), and may hold any other file its pipes use, such as Python, templates and images, which are installed with it
6. A method package folder holding a symbolic link is skipped, since a method's tree cannot hold one

### METHODS.toml

The `METHODS.toml` manifest is validated during installation. A minimal valid manifest:

```toml
[package]
name = "your_method"
address = "github.com/your-org/your-repo"
version = "1.0.0"
description = "A short description of what this method does"
```

Optional fields: `display_name`, `authors`, `license`, `mthds_version`, `main_pipe`, `exclude`, `categories`, `result_line`, `examples`.

See the full specification at [mthds.ai/latest/packages/manifest](https://mthds.ai/latest/packages/manifest/).

### Validation

The CLI validates everything during install:

- `METHODS.toml` must parse as valid TOML
- `[package]` section with `name`, `address`, `version` (semver), and `description` are required
- `address` must include a hostname with a dot (e.g. `github.com/...`)
- `[exports]` is optional, and is checked when present; a `main_pipe` must be listed in the `pipes` of one of its domains
- `mthds_version`, if present, must be a valid version constraint *and* must be satisfied by the MTHDS standard version this CLI implements — a method declaring itself incompatible is refused rather than installed. See [docs/versioning.md](docs/versioning.md)
- `categories`, if present, must be an array of lowercase slugs matching `^[a-z0-9]+(-[a-z0-9]+)*$`, such as `["legal", "customer-support"]`. The standard lists no values, so a repeated entry or a value the CLI does not know is never refused, and an empty array declares no category
- `result_line` (a template wording a finished run of the main pipe in one line) and a non-empty `examples` (files of the tree holding example inputs) each require `main_pipe`, and `result_line` must not be empty or blank. Whether the template parses and whether each example file exists and holds valid inputs is the runtime's to judge
- Invalid methods are skipped with detailed error messages; valid ones proceed to install

## Runners

To execute a method, you need a **runner**. A runner is the engine that takes a method definition and actually runs it.

### Available runners

| Runner | Description |
|--------|-------------|
| **[Pipelex](https://github.com/Pipelex/pipelex)** | A Python-based runner you install on your machine. It runs methods on this machine with your own provider keys, or on the hosted Pipelex API with a Pipelex API key, as pipelex is set up. Install it with `npx mthds runner setup pipelex`. |
| **Pipelex API** (remote) | An API server that runs methods remotely. You can self-host it using [`pipelex-api`](https://docs.pipelex.com/latest/api-server/), the source-available API server released with Pipelex. The Pipelex Hosted API lives at `https://api.pipelex.com`. |

These are the only runners that exist today. Feel free to create your own runner in a different language!

### Install the pipelex runner

```bash
npx mthds runner setup pipelex
```

This installs pipelex and runs `pipelex init`, whose answer to "Where should your runs execute?" becomes pipelex's `[run] execution` setting: `local` runs methods on this machine with your own provider keys, and `hosted`, the default answer, runs them on the hosted Pipelex API. A single `pipelex run` can go the other way with `--hosted` or `--local`.

Hosted runs through pipelex use the Pipelex API key in `PIPELEX_API_KEY`, which `mthds login` (or `pipelex login`) gets through the browser and saves to `~/.pipelex/.env`. They need pipelex 0.79.0 or later, and they send only a method's `.mthds` files, so a method whose pipes call custom Python cannot run that way. See [CLI.md](./CLI.md#where-the-pipelex-runner-executes-a-run).

### Configure the API runner

The pipelex runner is the default; to call the Pipelex Hosted API or a self-hosted API directly instead, set up the API runner interactively:

```bash
mthds runner setup api
```

This prompts for the API base URL and an API key (masked input), and saves them to `~/.mthds/config`.

The two runners keep their keys apart. The API runner reads its `api-key` (`MTHDS_API_KEY`) from `~/.mthds/config`, and the pipelex runner's hosted runs read `PIPELEX_API_KEY` from pipelex's `~/.pipelex/.env`, which `mthds login` writes. Setting one does not set the other.

There is ONE base URL — the host only, with no version prefix. The SDK composes every endpoint as `{base}/v1/{endpoint}`:

- **`base-url`** — Self-hosted: `http://localhost:8081` (the default: a bare [`pipelex-api`](https://docs.pipelex.com/latest/api-server/) runner on this machine, on its default port). Pipelex Hosted API: `https://api.pipelex.com`. The default serves a keyless client only: with an API key set and no base URL set, the client refuses (`client.not_configured`, `base_url`) rather than send the key to the default, so set the base URL of the runner the key belongs to: `baseUrl` or `MTHDS_BASE_URL` for `MthdsApiClient`, `MTHDS_BASE_URL` or `mthds config set base-url` for the `mthds` and `mthds-agent` CLIs.

You can also set values directly:

```bash
mthds config set api-key YOUR_KEY
# Self-hosted bare runner (the default):
mthds config set base-url http://localhost:8081
# Pipelex Hosted API:
mthds config set base-url https://api.pipelex.com
```

Configuration is stored in `~/.mthds/config` and shared between mthds-js and mthds-python.

You can also use environment variables (`MTHDS_API_KEY`, `MTHDS_BASE_URL`) which take precedence over the config file.

See the [SDK Usage](#sdk-usage) section below to connect to a Pipelex API instance programmatically.

## SDK Usage

Install the package:

```bash
npm install mthds
```

### Basic example

```typescript
import { MthdsApiClient } from "mthds";

const client = new MthdsApiClient({
  baseUrl: "https://api.pipelex.com",
  apiKey: "your-api-key",
});

const result = await client.runAndWait(
  { pipe_code: "my-pipeline", inputs: { topic: "quantum computing" } },
  { onStarted: (runId) => console.log(`Run ${runId} started.`) },
);

console.log(result.pipe_output);
```

`runAndWait` works on any runner: the Pipelex Hosted API declines the blocking `execute`, so there it starts the run with `POST /v1/start` and follows it through `GET /v1/runs/{id}/status` and `/results`, and on any other runner it calls the blocking `execute`. See [docs/run-lifecycle.md](docs/run-lifecycle.md#runandwait--run-and-wait-on-any-runner).

The base URL is the host only — every endpoint composes as `{baseUrl}/v1/{endpoint}` (e.g. `https://api.pipelex.com/v1/execute`); `/health` resolves to the origin root.

### Self-Hosted API

Point the client at your own [`pipelex-api`](https://docs.pipelex.com/latest/api-server/) instance — the same `MTHDSProtocol` surface, same paths:

```typescript
const client = new MthdsApiClient({
  baseUrl: "http://localhost:8081",
  apiKey: "your-api-key",
});
```

Use `runAndWait`, `execute` (blocking) or `start` (completion delivery is implementation-defined — see your runner's API documentation). Beyond the runs `runAndWait` follows itself, the durable run-lifecycle (reading any run by id, its progress, resuming a wait) is not part of this client — it lives in the Pipelex runtime SDK (`@pipelex/sdk`).

> Note: `runAndWait` returns the shape `execute` returns on both paths: on the hosted path, the results' `working_memory` is `pipe_output.working_memory` and the other artifacts (`main_stuff`, `graph_spec`, …) ride the result's top level.

### Identifying your application

Every request carries a `User-Agent` header (`mthds-js/<version> node/<version> (<os>; <arch>)`) so the hosted API can attribute traffic to the program that sent it; none is set in a browser. Put your own program's name in front of it with `appInfo`:

```typescript
const client = new MthdsApiClient({
  baseUrl: "https://api.pipelex.com",
  apiKey: "your-api-key",
  appInfo: { name: "acme-invoicer", version: "1.4.0", url: "https://acme.example" },
});
// User-Agent: acme-invoicer/1.4.0 (+https://acme.example) mthds-js/<version> node/<version> (<os>; <arch>)
```

`name` and `version` must be RFC 9110 tokens; an invalid value throws a `TypeError` at construction. See [docs/client-identification.md](docs/client-identification.md).

### Environment variables

Instead of passing options to the constructor, you can set environment variables:

| Variable | Description |
|----------|-------------|
| `MTHDS_BASE_URL` | API base URL — host only, no version prefix (default `http://localhost:8081`, for a keyless client only: a key with no base URL is refused) |
| `MTHDS_API_KEY` | API authentication token |

```typescript
// Reads MTHDS_BASE_URL and MTHDS_API_KEY from the environment
const client = new MthdsApiClient();
```

### Methods

The client implements the MTHDS Protocol plus the Pipelex API's pipe I/O extension, and `runAndWait`, which follows the runs it starts on the hosted API. (The durable run-lifecycle as a surface of its own — read any run by id — lives in `@pipelex/sdk`, not here.)

| Method | Route | Description |
|--------|-------|-------------|
| `execute(options)` | `POST /v1/execute` | Execute a method and wait for the result — returns a `RunResultExecute` (throws `RunStillRunningError` on the protocol's optional 202 degrade) |
| `start(options)` | `POST /v1/start` | Start a method asynchronously — returns a `RunResultStart` with the authoritative `pipeline_run_id` |
| `runAndWait(options, wait?)` | `POST /v1/start` + `GET /v1/runs/{id}/status` and `/results` on the Pipelex Hosted API, `POST /v1/execute` elsewhere | Run a method and wait for its result on any runner — returns a `RunResultExecute`; a run that ends without a result throws `RunFailedError` with the run's own problem, a wait that gives up throws `client.follow_failed` naming the run |
| `validate(source, allowSignatures?, render?)` | `POST /v1/validate` | Parse, validate, and dry-run a method's tree, given as `{ files }` or `{ tree }` — returns the protocol's `ValidationResult` discriminated on `is_valid`; an invalid method is a produced verdict (`is_valid: false` with its faults in `errors`, each a problem item naming its file by tree path in `location.file`), not a throw. Only a no-verdict non-2xx (malformed request, auth, server fault) throws `ApiResponseError` |
| `models(category?)` | `GET /v1/models` | The model deck the runner routes to |
| `pipeIo(request)` | `POST /v1/pipe-io` | A method's pipe I/O contracts, input form and output form in one call, with no dry run (a Pipelex API extension) — returns a `PipeIOResponse` discriminated on `is_valid`. The method is its tree, given as `{ tree }` or `{ files }` and sent as `validate` sends it, a `method_ref` address or a hosted `method_id`; a refused pipe selection is a `422` whose problem's code is one of `PIPE_SELECTION_CODES`, or a `method.*` code when the manifest's own `main_pipe` gives no single pipe. See [docs/pipe-io.md](docs/pipe-io.md) |
| `version()` | `GET /v1/version` | Protocol + implementation versions (the feature-detection handshake) |
| `findMissingBlobs(request)` | `POST /v1/blobs/missing` | Which blobs of a tree the runner's blob store lacks, each with its upload target — the step before sending a tree by hash, which `execute`, `start`, `validate` and `pipeIo` take themselves when given a `tree` |
| `uploadBlob(blob, bytes)` | the target the runner gave | Upload one missing blob with exactly the headers the runner named; throws `BlobUploadError`, which never carries the target's URL |

`findMissingBlobs` raises `MalformedBlobsAnswerError`, a `ProblemError` of `client.response_unreadable` naming the faulty entry, when the runner's answer is not shaped as the protocol says. The client keeps the runner's handshake for `HANDSHAKE_TTL_MS`, and asks it again sooner when a refusal shows it to be stale.

### Errors

Every failure is a `ProblemError` carrying `problem`, the MTHDS Protocol's error document coded from the core error registry, which this package vendors and types. Branch on `err.problem.code`, and on `domain`, `retry` and `next_step.kind` when several codes are handled alike:

```typescript
import { ProblemError } from "mthds/errors";

try {
  await client.execute({ pipe_code: "summarize", inputs });
} catch (err) {
  if (!(err instanceof ProblemError)) throw err;
  if (err.code === "client.outcome_unknown") {
    // The run may have started: look at the run history before starting it again.
  } else if (err.retry === "yes") {
    // Repeat after err.retryAfter seconds, when given.
  } else {
    console.error(err.message); // the problem's sentence, then its next step
  }
}
```

An answer of the runtime is read as the problem it carries (`ApiResponseError`), or, when its body is none, as the one core code of its status or `client.response_unreadable`; a `202` on `execute` is `client.follow_failed` (`RunStillRunningError`); a run `runAndWait` followed that ended without a result is `RunFailedError`, carrying the run's own problem; no answer at all is `client.unreachable`, `client.timeout` or, after a request that creates a run left, `client.outcome_unknown` (`ApiTransportError`). See [docs/errors.md](docs/errors.md).

### Run options

| Option | Type | Description |
|--------|------|-------------|
| `pipe_code` | `string` | Pipe code to execute |
| `files` | `MethodFiles` | The method's tree, as a map from tree path to file entry: a text, `{ base64 }` or `{ sha256, size }` |
| `tree` | `MethodTreeSource` | The method's tree to send, such as the `MethodTree` that `listMethodTree` returns; the client sends it inline or by hash, as the runner allows. Exclusive with `files` |
| `inputs` | `Record<string, string \| string[] \| object>` | Method input variables |
| `output_name` | `string` | Name of the output to return |
| `output_multiplicity` | `boolean \| number` | Expected output multiplicity |
| `dynamic_output_concept_ref` | `string` | Dynamic output concept reference |
| `extra` | `Record<string, unknown>` | Server-specific extension args, forwarded verbatim into the request body (e.g. a stored-method id) |

Either `pipe_code` or the method's tree (`files` or `tree`) must be provided (or a server-specific extension arg via `extra`). A tree holds at least one file, so an empty `files` map or tree is refused, and `extra` may carry neither a protocol field nor the client-side `tree` and `bundleMain`. A tree of 256 KiB or less, measured as the JSON of its inline map, travels inline; a larger one travels by hash when the runner keeps a blob store, uploading only the blobs it lacks (see [docs/api-runner.md](docs/api-runner.md#sending-a-methods-tree)). Anything beyond the protocol's basic args is server-specific and rides the generic `extra` option, merged into the request body — the server you call defines and handles its own extension args (a client-supplied run id, where a server supports one, is such an extension; the request side never names it).

## Usage statistics

The `mthds` and `mthds-agent` CLIs send anonymous usage statistics, shared with every Pipelex and MTHDS tool: one event per command, saying which command ran, how it ended and how long it took, with the CLI's version, the operating system family and whether it ran in CI. They never send your methods, prompts, inputs, outputs, file names, pipe names or command arguments. The first `mthds` command that sends statistics prints a notice once; `mthds-agent` never prints it. Details are in [docs/usage-statistics.md](docs/usage-statistics.md) and at [docs.pipelex.com/latest/setup/usage-statistics](https://docs.pipelex.com/latest/setup/usage-statistics/).

To turn them off, use any of these:

```bash
mthds telemetry disable       # for this machine, for every Pipelex and MTHDS tool
export DO_NOT_TRACK=1         # the universal opt-out
export PIPELEX_USAGE_STATS=0  # every Pipelex and MTHDS tool, for one shell
```

`mthds telemetry status` says whether they are on and what keeps them off, `mthds telemetry enable` turns them back on, and `mthds telemetry reset-id` replaces the anonymous identifier. A `DISABLE_TELEMETRY=1` written to `~/.mthds/config` by an earlier version still holds.

Installing or publishing a method from a public GitHub repository also sends one event per method, carrying the package's manifest fields one by one (for a publish from a local directory, only the address, name and version mthds.sh read from GitHub), to rank methods on mthds.sh; `DO_NOT_TRACK`, `DISABLE_TELEMETRY` and `mthds telemetry disable` turn those off too. Publishing itself never depends on them.

## Development

```bash
make install    # install dependencies
make check      # typecheck + build
make test       # run the test suite
make all        # clean + check + test
make dev        # watch mode
make run        # build and run the CLI
make pack       # create tarball for local npx testing
```

## License

MIT
