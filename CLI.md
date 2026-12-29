# MTHDS CLI Reference (JavaScript)

Command-line interface for the [mthds.ai](https://mthds.ai/latest/) open standard. Install methods, execute pipelines, and manage configuration.

## Installation

```bash
# Global install
npm install -g mthds

# Run without installing
npx mthds

# For development
npm install
npm run build
```

After installation the `mthds` command is available on your PATH.

## Quick Start

```bash
# Get a Pipelex API key for runs on the hosted Pipelex API (opens a browser)
mthds login

# Install a method from the hub
mthds install org/repo

# Run a pipeline
mthds run pipe my_pipe_code

# Set up the API runner (interactive)
mthds runner setup api

# Set up the pipelex runner (installs pipelex, then runs pipelex init)
mthds runner setup pipelex
```

## Global Options

| Option | Description |
|---|---|
| `--runner <type>` | Runner to use for the command (`api` or `pipelex`). Applies to `run`, `validate`, and `build` subcommands. |
| `-L, --library-dir <dir>` | Additional library directory (can be repeated). Applies to `run`, `validate`, and `build` subcommands. |
| `--no-logo` | Suppress the ASCII logo |
| `--version` | Print the CLI version |
| `--help` | Show help for any command; a path naming a command that does not exist fails with `unknown command` instead |

When `--runner` is omitted, the CLI uses the runner configured via `mthds config set runner <name>` (default: `pipelex`).

## Runner Passthrough

When using the **pipelex** runner, `run method`, `validate` and `build` act as thin wrappers: they forward their arguments to the `pipelex` CLI, so pipelex's own flags reach it (for `run method`: `--dry-run`, `--mock-inputs`, `--output-dir` and `--hosted`/`--local`, for instance).

`run pipe` and `run bundle` do not forward their arguments. They build their own `pipelex run` command from the target, `--pipe`, `--inputs` and `-L`, and add the pipelex flags they declare: `--dry-run`, `--mock-inputs`, `--hosted` and `--local`. They refuse any other flag as an unknown option, on either runner, rather than drop it and run anyway.

The `--runner` flag is consumed by mthds and not forwarded. The `-L/--library-dir` flags are forwarded to pipelex. With the API runner, `run pipe`, `run bundle`, `validate pipe` and `build inputs pipe` send the method's tree, as the next section describes.

### What the API runner sends

A method is the tree of files under its root, so its Python, templates, images and manifest travel with its bundles. With the API runner, `run pipe`, `run bundle`, `validate pipe` and `build inputs pipe` send that tree, as the MTHDS standard's lister defines it:

- a directory sends the tree it belongs to, rooted at the nearest `METHODS.toml` at or above it, else at the directory itself;
- a `.mthds` file under a `METHODS.toml` sends that manifest's tree, and the file is the bundle that runs;
- a `.mthds` file with no manifest above it travels alone, with nothing beside it: name its directory, or add a `METHODS.toml`, to send the files beside it;
- the files the standard leaves out stay behind: hidden files and folders, `__pycache__`, `node_modules`, virtual environments, nested repositories and packages, a run's inputs file named `inputs.json` or `inputs.toml` at any depth, and whatever a `.gitignore` of the tree or the manifest's `exclude` ignores;
- a file that looks like a secret stays behind too, and a warning on stderr names it with the reason: a file named like one, such as `signing.key`, `id_rsa` or `credentials.json`, or a file holding a well-known key format, such as a private key block or an AWS access key id. A step that reads it finds it missing. A bundle or the root `METHODS.toml` holding a key is refused instead, and nothing is sent, since the method cannot be sent without it.

A request carries one tree, so `-L` cannot add a second one. A library directory inside the tree's root adds nothing. For a `.mthds` file named alone, the outermost library directory holding it becomes the root of its tree, whatever order the `-L` flags come in, so `mthds run bundle ./method/child.mthds -L ./method/` sends the whole directory and runs `child.mthds`, and every other library directory must lie inside that root. Any other library directory is refused with a message saying how to make one tree of the files, or to pass `--runner pipelex`.

A tree of 256 KiB or less travels inside the request. A larger one travels by hash when the runner keeps a blob store, as the hosted Pipelex API does: the runner names the files it does not already hold, the CLI uploads only those, and a run of an unchanged method uploads nothing. The hosted API's limits on a tree are checked while it is listed, so a folder handed over by mistake is refused before it is read. [docs/api-runner.md](docs/api-runner.md#sending-a-methods-tree) has the details.

### Where the pipelex runner executes a run

The pipelex runner hands each run to the `pipelex` CLI on this machine, and pipelex executes it where its `[run] execution` setting says: `local`, its default, runs the method on this machine with your own provider keys, and `hosted` runs it on the hosted Pipelex API with the Pipelex API key in `PIPELEX_API_KEY`, the key [`mthds login`](#login) saves. `pipelex init` writes the setting from its answer to "Where should your runs execute?", whose default is the hosted API. A single `pipelex run` can go the other way with `--hosted` or `--local`, and `mthds run method`, `run pipe` and `run bundle` pass either flag on to it. pipelex refuses `--dry-run` and `--mock-inputs` on a hosted run, so on a machine set to `hosted`, a dry run needs `--local` as well.

A hosted run sends the method's `.mthds` files only, so a method whose pipes call custom Python (`funcs/*.py`) cannot run that way, and it reads only `PIPELEX_API_KEY`, never the API runner's `api-key`.

Hosted runs, the `[run] execution` setting, `--hosted`/`--local` and `pipelex login` need pipelex 0.79.0 or later. `mthds` accepts an older pipelex and does not upgrade it: upgrade it with `uv tool install --upgrade "pipelex>=0.89.0"`. `mthds-agent` requires pipelex 0.89.0 or later, the first release that validates every bundle of a method's folder: with an older one, a command it hands to pipelex is refused with the upgrade command to run, or upgrades pipelex first under `--auto-install`.

---

## Login

Get a Pipelex API key through the browser, for runs on the hosted Pipelex API. Forwards to `pipelex login`.

### `mthds login`

```bash
mthds login
```

Runs `pipelex login`, which opens the Pipelex Studio in your browser. Once you are signed in, the Studio creates a Pipelex API key (it starts with `plx_sk_`) and hands it back to the command, which checks it against the hosted API and saves it as `PIPELEX_API_KEY` in pipelex's home `.env` file: `~/.pipelex/.env`, or the `.env` in `PIPELEX_HOME` when that is set. The key is never printed. `PIPELEX_APP_URL` points the command at another deployment of the Pipelex Studio, and `PIPELEX_BASE_URL` at another hosted API.

The key serves pipelex's own hosted runs: a `pipelex run` or `pipelex-agent run` that executes on the hosted API, with `--hosted` or under `[run] execution = "hosted"`, including those made through the pipelex runner (see [Where the pipelex runner executes a run](#where-the-pipelex-runner-executes-a-run)). The API runner does not read it: it uses its own `api-key` (`MTHDS_API_KEY`) from `~/.mthds/config`, set with `mthds runner setup api` or `mthds config set api-key`. Setting one key does not set the other.

If pipelex is not installed, the command installs it first. The command needs pipelex 0.79.0 or later, the first release with `pipelex login`, and it does not upgrade a pipelex that is already installed: with an older one, `pipelex` refuses `login` as an unknown command and `mthds login` fails. Upgrade it with `uv tool install --upgrade "pipelex>=0.79.0"`.

`mthds login` takes no options. On a machine with no browser, run pipelex's own paste form, `pipelex login --paste`, and paste a key created in the Pipelex Studio.

**Examples:**

```bash
# Get a Pipelex API key through the browser
mthds login

# On a machine with no browser, paste a key created in the Pipelex Studio
pipelex login --paste
```

---

## Run

Execute a pipeline via a runner.

### `mthds run method`

Run an installed method by name. Only supported with the pipelex runner, which forwards every argument to `pipelex run method`: the options are that command's own, and `pipelex run method --help` lists them all.

```bash
mthds run method <name> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `name` | string | yes | -- | Name of the installed method; `pipelex run method` also takes a method address (`github.com/<owner>/<repo>[/<name>][@<tag>]`) or a GitHub URL |
| `--pipe <code>` | string | no | -- | Pipe code (overrides method's main_pipe) |
| `-i, --inputs <file>` | string | no | -- | Path to JSON inputs file |
| `-o, --output-dir <dir>` | string | no | -- | Base directory for the run's outputs (working memory, main stuff, graphs) |
| `--no-pretty-print` | flag | no | -- | Skip pretty printing the output |
| `--dry-run` | flag | no | -- | Run without inference calls, on this machine only |
| `--mock-inputs` | flag | no | -- | Generate mock data for missing required inputs (requires `--dry-run`) |
| `--hosted` / `--local` | flag | no | pipelex's `[run] execution` | Run on the hosted Pipelex API, with the key in `PIPELEX_API_KEY`, or on this machine |

`mthds run method --help` also lists `-o, --output <file>` and `--no-output`, which `pipelex run method` does not have: `-o` reaches it as its `--output-dir`, and `--output` or `--no-output` is refused as an unknown option.

### `mthds run pipe`

Run a pipe by code or bundle file.

```bash
mthds run pipe <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `target` | string | yes | -- | Pipe code or `.mthds` bundle file |
| `--pipe <code>` | string | no | -- | Pipe code (when target is a bundle) |
| `-i, --inputs <file>` | string | no | -- | Path to JSON inputs file |
| `-o, --output <file>` | string | no | -- | Path to save output JSON |
| `--no-output` | flag | no | -- | Skip saving output to file |
| `--no-pretty-print` | flag | no | -- | Skip pretty printing the output |
| `--dry-run` | flag | no | -- | Run without inference calls; pipelex runner only |
| `--mock-inputs` | flag | no | -- | Generate mock data for missing required inputs (requires `--dry-run`); pipelex runner only |
| `--hosted` / `--local` | flag | no | pipelex's `[run] execution` | Have pipelex run it on the hosted Pipelex API or on this machine; pipelex runner only |

`run pipe` refuses any other flag as an unknown option. With the API runner, the run carries a bundle file's method tree (see [What the API runner sends](#what-the-api-runner-sends)) and has no dry run: `--dry-run`, `--mock-inputs`, `--hosted` and `--local` are refused before anything is sent, and `mthds validate bundle` checks a bundle without running it. How the run is sent depends on what the runner's `GET /v1/version` names (see [Running on the API runner](#running-on-the-api-runner)). With the pipelex runner, the run is a `pipelex run` that executes where pipelex is set to execute it, unless `--hosted` or `--local` says otherwise (see [Where the pipelex runner executes a run](#where-the-pipelex-runner-executes-a-run)). The pipelex runner refuses a pipe code that is not a pipe reference of the standard's grammar, a snake_case code (`[a-z][a-z0-9_]*`) optionally behind a domain path (`legal.contracts.answer`) and a package alias (`alias->domain.pipe_code`), before it starts pipelex, and hands `pipelex run pipe` the code last, behind `--`, so that a code starting with a dash is never read as one of pipelex's options.

### Running on the API runner

`run pipe` and `run bundle` run the method and wait for its result on the API runner too, whichever runner answers at the configured base URL:

- **The Pipelex Hosted API** (its `GET /v1/version` names `pipelex-hosted`) declines the blocking `POST /v1/execute`, so the run is started with `POST /v1/start` and the CLI prints `Run <id> started.` as soon as the start is acknowledged: a run whose wait you interrupt with Ctrl-C (exit status 130) or end with SIGTERM (exit status 143) keeps going on the hosted API, and that id finds it. The CLI then reads `GET /v1/runs/<id>/status` every two seconds, or as long as the API asks, shows the status while it waits, and once the run ends reads its results from `GET /v1/runs/<id>/results`.
- **Any other runner**, such as a self-hosted `pipelex-api`, runs it with the blocking `POST /v1/execute`, as before; Ctrl-C and SIGTERM end that wait the same way, with 130 and 143. A runner that declines that route with a `501` `runtime.unsupported` naming `synchronous execution`, as the hosted API does when its `GET /v1/version` gave no usable answer, gets the run started and followed instead. A runner that declines `POST /v1/start` with a `501` naming `asynchronous execution`, such as an open runner on direct orchestration, has that refusal reported as it is.

A successful run prints the same output either way, and `-o` writes the same `pipe_output` beside the run's id, the followed path adding the other artifacts of the results (`main_stuff`, `graph_spec` and the like) at the top level. A run that ends without a result (failed, cancelled, terminated or timed out) prints the run's own problem, its `Run:` line naming the run, and exits 1. A read of the run that fails for a while, from a rate limit, an outage or no answer, is read again at the pace the API asks for. The wait gives up after 20 minutes, after two minutes of reads that keep failing, or on a refusal that will not pass, and exits 1 with `client.follow_failed` naming the run: its message says whether the run had ended, and where to read it, rather than inviting you to run the method again. A completed run whose output cannot be read exits the same way. Either way the spinner stops with `Stopped waiting for run <id>.` rather than `Run failed.`, since the run may still be going or may have completed. See [docs/api-runner.md](docs/api-runner.md#how-runs-behave-against-each).

### `mthds run bundle`

Run a `.mthds` bundle file or a method directory directly. Like `run pipe`, it refuses any flag not listed below, and the API runner refuses its pipelex runner flags before anything is sent.

A `.mthds` file runs its own `main_pipe` unless `--pipe` names another. A file that declares no `main_pipe` is refused without `--pipe` ("Could not determine pipe code"), before anything starts, since the runner would otherwise start where the tree's manifest says rather than in the file that was named. A directory runs where the protocol says: its manifest's `main_pipe`, or, in a method with no manifest, the one `main_pipe` its bundles declare. A method whose manifest declares no `main_pipe` is refused without `--pipe`, whatever its bundles declare. On the pipelex runner, the root of the tree is handed to pipelex where it is, without being copied.

```bash
mthds run bundle <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `target` | string | yes | -- | `.mthds` bundle file or method directory |
| `--pipe <code>` | string | no | -- | Pipe code to run within the bundle |
| `-i, --inputs <file>` | string | no | -- | Path to JSON inputs file |
| `-o, --output <file>` | string | no | -- | Path to save output JSON |
| `--no-output` | flag | no | -- | Skip saving output to file |
| `--no-pretty-print` | flag | no | -- | Skip pretty printing the output |
| `--dry-run` | flag | no | -- | Run without inference calls; pipelex runner only |
| `--mock-inputs` | flag | no | -- | Generate mock data for missing required inputs (requires `--dry-run`); pipelex runner only |
| `--hosted` / `--local` | flag | no | pipelex's `[run] execution` | Have pipelex run it on the hosted Pipelex API or on this machine; pipelex runner only |

**Examples:**

```bash
# Run an installed method
mthds run method my-method
mthds run method my-method -L methods/

# Run by pipe code
mthds run pipe my_pipe_code

# Run a .mthds bundle file
mthds run pipe ./bundle.mthds --pipe my_pipe

# Run a bundle directly
mthds run bundle ./bundle.mthds --pipe my_pipe

# Dry-run a bundle on this machine, with mock data for the missing inputs
mthds run bundle ./bundle.mthds --dry-run --mock-inputs --local

# Run with inputs and save output
mthds run pipe my_pipe_code --inputs inputs.json --output result.json

# Run an installed method on the hosted Pipelex API, whatever pipelex's default
mthds run method my-method --inputs inputs.json --hosted
```

---

## Validate

Validate a method or bundle via a runner.

### `mthds validate method`

Validate a method by name, GitHub URL, or local path. With the pipelex runner, all arguments are forwarded to `pipelex validate method`.

```bash
mthds validate method <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `target` | string | yes | -- | Method name, GitHub URL, or local path |
| `--pipe <code>` | string | no | -- | Pipe code to validate (overrides method's main_pipe) |

### `mthds validate pipe`

Validate a pipe by code or bundle file.

```bash
mthds validate pipe <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `target` | string | yes | -- | `.mthds` bundle file or pipe code |
| `--pipe <code>` | string | no | -- | Pipe code that must exist in the bundle |
| `--bundle <file>` | string | no | -- | Bundle file path (alternative to positional) |

With the API runner, the bundle file's method tree is sent (see [What the API runner sends](#what-the-api-runner-sends)), and `--pipe` is ignored, since the runner validates every pipe of what it receives.

### `mthds validate bundle`

Validate a `.mthds` bundle file directly. Only supported with the pipelex runner.

```bash
mthds validate bundle <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `target` | string | yes | -- | `.mthds` bundle file |
| `--pipe <code>` | string | no | -- | Pipe code to validate within the bundle |

**Examples:**

```bash
# Validate a method from GitHub
mthds validate method https://github.com/Pipelex/methods/methods/cv-analyzer/

# Validate an installed method by name
mthds validate method my-method
mthds validate method my-method -L methods/

# Validate a local method directory
mthds validate method ./methods/my-method

# Validate a bundle file
mthds validate pipe ./bundle.mthds

# Validate a specific pipe within a bundle
mthds validate pipe ./bundle.mthds --pipe my_pipe

# Validate a bundle directly
mthds validate bundle ./bundle.mthds
mthds validate bundle ./bundle.mthds --pipe my_pipe
```

---

## Files

### `mthds files`

List the method tree of a directory or of a `.mthds` file: the files that travel with the method, each with its size, and the tree digest, read from the file system alone, before anything travels. The tree follows the standard's membership rule: a file belongs unless a segment of its path starts with a dot, it lies in a `__pycache__`, `node_modules`, Python virtual environment, nested repository or nested package, it is a run's inputs file, named exactly `inputs.json` or `inputs.toml` at any depth, or a `.gitignore` file of the tree or the manifest's `[package] exclude` ignores it. A directory or a `.mthds` file is rooted at the nearest `METHODS.toml` at or above it; with none, a directory is its own root and a `.mthds` file named alone is a tree of that one file. See [docs/method-tree.md](docs/method-tree.md).

```bash
mthds files [path] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `path` | string | no | `.` | Method directory or `.mthds` file |
| `--format <format>` | string | no | `text` | `text`, or `json` for an object with `root` (`null` for a lone file with no manifest), `entry`, `files` (each `path`, `size`, `sha256`), `file_count`, `total_size` and `digest` |

A tree the standard refuses, such as one holding a symbolic link, two paths differing only in case, or a `.gitignore` file that is not UTF-8, fails with exit code 1 and a message naming what to change.

**Examples:**

```bash
# What the method in this directory carries
mthds files

# The tree a bundle belongs to, as JSON
mthds files ./methods/my-method/main.mthds --format json
```

### `mthds readings`

Print a method's default readings as JSON, as the MTHDS standard defines them: each step's stage, task, focus and stakes, each method input's role, each value's standing and the subject's thread, every reading with its source, stated by a hint or derived by a named rule. The method is read as written, from the `.mthds` files of its method tree, which is listed as `mthds files` lists it; nothing runs. See [docs/readings.md](docs/readings.md) for the JSON's shape.

```bash
mthds readings [path] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `path` | string | no | `.` | Method directory or `.mthds` file, read first when named |
| `--main-pipe <ref>` | string | no | the manifest's `[package] main_pipe`, resolved through its exports as a run resolves it, else, with no manifest, the one `main_pipe` the bundles declare, none when several bundles declare one | The pipe to read as the main pipe |

A tree the standard refuses fails with exit code 1 and a message naming what to change. A method the readings cannot fully read is still read, and what was skipped is listed in the JSON's `diagnostics`. A manifest that declares no `main_pipe`, or names one a run would refuse (not exported, or defined by no exporting domain or by several of them), gives no main pipe, with a diagnostic, as do, with no manifest, several bundles declaring a `main_pipe` or one whose domain does not define it, and a method whose walk passes the cap on sites or on depth is read up to the cap, with a `readings-truncated` diagnostic naming the pipes the main pipe runs that the walk did not reach before it stopped, which have no reading.

**Examples:**

```bash
# The readings of the method in this directory
mthds readings

# The readings of one bundle, from another pipe
mthds readings ./methods/my-method/main.mthds --main-pipe legal.review_clause
```

---

## Build

The `build` group has one command, `build inputs`, and delegates it to a runner. With the pipelex runner, it passes its arguments through to the `pipelex build` CLI directly.

A pipe's output representation is generated by the `pipelex` CLI itself, with `pipelex build output`, and `mthds` has no command for it. For the typed structures of a method's concepts, use `pipelex codegen types`; its agent-facing equivalent is [`mthds-agent codegen types`](#mthds-agent-codegen-typescheck), which forwards to `pipelex-agent codegen types` with the pipelex runner.

### `mthds build inputs method|pipe`

Generate an example inputs template for a pipe.

```bash
mthds build inputs method <name> [OPTIONS]
mthds build inputs pipe <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `name` / `target` | string | yes | -- | Method name, or a bundle file or method directory |
| `--pipe <ref>` | string | no | the bundle's `main_pipe`, or the method's entry pipe | Qualified pipe ref (`domain.pipe_code`) to generate inputs for |
| `--format <format>` | string | no | `json` | Template format: `json` or `toml` (`pipe` only) |
| `--explicit` | flag | no | -- | Keep the `{concept, content}` envelope on every input (`pipe` only) |

With the API runner, `build inputs pipe` reads the pipe's input form from `POST /v1/pipe-io` and projects the template locally, and `build inputs method` is not available. It sends the method's tree, as [What the API runner sends](#what-the-api-runner-sends) describes, `-L` included. Without `--pipe`, a bundle file asks for its own `main_pipe`, qualified with its own domain, so a tree where two domains declare the same pipe code is never ambiguous; a directory, or a bundle declaring no `main_pipe`, leaves the pipe to the runner, which takes the manifest's `main_pipe`, or, in a method with no manifest, the one `main_pipe` its bundles declare. The template shows one example element for a list, so repeat it as many times as a fixed `Concept[N]` input declares before running. With the pipelex runner, both forward to `pipelex`.

**Examples:**

```bash
mthds build inputs method my-method
mthds build inputs pipe ./bundle.mthds --pipe my_domain.my_pipe --format toml
```

---

## Config

Manage configuration stored in `~/.mthds/config`.

Configuration values are resolved in this order: **environment variables > config file > defaults**.

### Valid Configuration Keys

| Key | Environment Variable | Default | Description |
|---|---|---|---|
| `runner` | `MTHDS_RUNNER` | `pipelex` | Default runner (`api` or `pipelex`) |
| `base-url` | `MTHDS_BASE_URL` | `http://localhost:8081` | API base URL — host only, no version prefix; endpoints compose as `{base}/v1/{endpoint}`. With an `api-key` set and no base URL set, the API runner refuses to run (`client.not_configured`, `base_url`) rather than send the key to the default |
| `api-key` | `MTHDS_API_KEY` | (empty) | The API runner's authentication key. The pipelex runner never reads it: pipelex's hosted runs use `PIPELEX_API_KEY`, which [`mthds login`](#login) saves |
| `telemetry` | `DISABLE_TELEMETRY`, `PIPELEX_USAGE_STATS`, `DO_NOT_TRACK` | `0` | Whether [usage statistics](#telemetry) are on. It reads and writes the machine's shared choice in `~/.mthds/usage-stats/`, never `~/.mthds/config`. `config set telemetry false` (or `0`, `no`, `off`) turns statistics off for every tool, as `mthds telemetry disable` does, and `true` (or `1`, `yes`, `on`) turns them back on, as `mthds telemetry enable` does. `config get telemetry` answers in the `DISABLE_TELEMETRY` encoding, `1` meaning off: from `env` while a variable keeps them off, from `file` while the machine's choice or a legacy `DISABLE_TELEMETRY=1` in `~/.mthds/config` does |

### Secrets are never shown whole

Whatever these commands print lands in a terminal's scrollback, an agent's transcript or a log, so no command of `mthds` or `mthds-agent` shows the API key whole. `config set`, `config get` and `config list`, `runner status` and `runner setup` show it masked: never more than a quarter of its characters, taken as up to its first twelve and its last four around `…`. A Pipelex API key, `plx_sk_` followed by 64 hexadecimal characters and a checksum, shows as the prefix the Pipelex Studio lists it by and its last four characters, such as `plx_sk_a1b2c…9f3e`, so you can tell which key is configured. A key shorter than sixteen characters shows as `…` alone. A base URL never holds credentials, which the client refuses, but a value set in `MTHDS_BASE_URL` or by hand in `~/.mthds/config`, or refused by `config set`, may: a value holding an `@` is shown, and quoted in a refusal, with everything before its last `@` replaced by `…`, such as `…@example.com`. Credentials can only stand before an `@`, so this hides them however the value is written, with or without a scheme, slashes or surrounding spaces. `mthds-agent doctor` shows the configuration the same way, and reports the API key only as `configured` or `not set`.

No command prints the raw key. It is where you set it: in `MTHDS_API_KEY`, or as `MTHDS_API_KEY` in `~/.mthds/config`, a file only its owner can read.

### `mthds config set`

Set a config value.

```bash
mthds config set <key> <value>
```

| Argument | Type | Required | Description |
|---|---|---|---|
| `key` | string | yes | Config key (`runner`, `base-url`, `api-key`, `telemetry`) |
| `value` | string | yes | Value to set |

Validates the value before saving: `runner` must be `api` or `pipelex`; `base-url` must be a valid URL (host only — no version prefix); `telemetry` must be `true`, `false`, `1`, `0`, `yes`, `no`, `on` or `off`.

**Examples:**

```bash
mthds config set api-key sk-my-api-key
mthds config set runner pipelex
# Self-hosted bare runner:
mthds config set base-url http://localhost:8081
mthds config set telemetry false
```

### `mthds config get`

Get a config value.

```bash
mthds config get <key>
```

| Argument | Type | Required | Description |
|---|---|---|---|
| `key` | string | yes | Config key |

**Example:**

```bash
mthds config get runner
# runner = pipelex (default)
mthds config get api-key
# api-key = plx_sk_a1b2c…9f3e
```

The API key is shown masked (see [Secrets are never shown whole](#secrets-are-never-shown-whole)), and as `(not set)` when it has no value.

### `mthds config list`

List all config values.

```bash
mthds config list
```

Displays all configuration keys with their current values and sources (env, file, or default), the API key masked.

---

## Runner

Manage runners: setup, set default, and check status.

### `mthds runner setup`

Initialize a runner and optionally set it as the default.

```bash
mthds runner setup <name>
```

| Argument | Type | Required | Description |
|---|---|---|---|
| `name` | string | yes | Runner name (`api` or `pipelex`) |

**For `api`:** interactively prompts for the API base URL (host only, e.g. `http://localhost:8081` or `https://api.pipelex.com`) and API key (masked input), then saves them to `~/.mthds/config`. An empty base URL leaves `base-url` unset, so the default `http://localhost:8081` applies, which serves a keyless setup only: with an API key entered or already set and no base URL, the command saves nothing and exits 1, asking for the base URL of the runner the key belongs to. An `MTHDS_BASE_URL` in the shell does not count, since it is not saved. This key is the API runner's own: it does not reach the pipelex runner, whose hosted runs use `PIPELEX_API_KEY` (see [Login](#login)).

**For `pipelex`:** installs the pipelex CLI if not already present, then runs `pipelex init`, pipelex's interactive setup. When it sets up inference, `pipelex init` first asks where runs should execute, and its default answer, taken by pressing Enter, is the hosted Pipelex API: it then gets a Pipelex API key through the browser, unless one is already set, and configures no provider of your own. To run methods on this machine with your own provider keys, answer `2` (this machine) instead, and `pipelex init` goes on to the backends and their credentials. Either way, the answer becomes pipelex's `[run] execution` setting (see [Where the pipelex runner executes a run](#where-the-pipelex-runner-executes-a-run)).

Both options then offer to set the runner as the default.

**Examples:**

```bash
# Initialize the API runner (enter URL and key interactively)
mthds runner setup api

# Initialize the pipelex runner (install + pipelex init)
mthds runner setup pipelex
```

### `mthds runner set-default`

Change the default runner without running any initialization.

```bash
mthds runner set-default <name>
```

| Argument | Type | Required | Description |
|---|---|---|---|
| `name` | string | yes | Runner name (`api` or `pipelex`) |

**Examples:**

```bash
mthds runner set-default pipelex
mthds runner set-default api
```

### `mthds runner status`

Show the current runner configuration: default runner, API base URL, masked API key, and pipelex version.

```bash
mthds runner status
```

**Example output:**

```
Default runner: pipelex

  API runner
    Base URL: http://127.0.0.1:8081
    API key:  plx_sk_a1b2c…9f3e

  Pipelex runner
    Version: pipelex 0.18.0b4
```

---

## Telemetry

Manage the anonymous usage statistics that every Pipelex and MTHDS tool on the machine shares. The `mthds` and `mthds-agent` CLIs send one `command_completed` event per command, saying which command ran and how it ended; the first `mthds` command that sends one prints a notice once, and `mthds-agent` never prints it. What is sent, every switch, the shared state and the delivery are described in [docs/usage-statistics.md](docs/usage-statistics.md).

Statistics are off while any of these says so: `DO_NOT_TRACK` set to anything but empty, `0` or `false`; `PIPELEX_USAGE_STATS=0` (or `false`, `no`, `off`); `DISABLE_TELEMETRY=1` in the environment; the machine's choice made by `mthds telemetry disable` or another tool's disable command; a legacy `DISABLE_TELEMETRY=1` in `~/.mthds/config`; `[usage_stats] enabled = false` in the project's `.pipelex/pipelex.toml`; or a `PIPELEX_USAGE_STATS_ENDPOINT` that is not a loopback `http` origin. The group's own commands never send an event or print the notice.

`mthds install` and `mthds publish` also send `method_install` and `method_publish` events that rank methods on mthds.sh; those follow only `DO_NOT_TRACK`, `DISABLE_TELEMETRY` in the environment, the machine's choice, the legacy `DISABLE_TELEMETRY=1` in `~/.mthds/config` and the endpoint override, which sends them to a loopback `PIPELEX_USAGE_STATS_ENDPOINT` instead of PostHog and turns them off at any other value. Publishing never depends on them.

### `mthds telemetry status`

Says whether usage statistics are on and, when they are not, every switch keeping them off. It is read-only: it creates nothing and migrates nothing.

```bash
mthds telemetry status [--format text|json]
```

With `--format json`, it prints the status object alone on stdout:

```json
{
  "tool": "mthds",
  "enabled": false,
  "off_by": ["do_not_track"],
  "installation_id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "notice_version": 1,
  "internal": false,
  "ci": false,
  "container": false,
  "state_dir": "/home/me/.mthds/usage-stats"
}
```

`off_by` lists the switches' tokens in this order: `do_not_track`, `tool_variable`, `machine_choice`, `legacy_mthds_choice`, `project_setting`, `invalid_endpoint_override`. `installation_id` is `null` while no valid identifier exists.

### `mthds telemetry disable`

Turns usage statistics off on this machine, for every tool, and deletes every tool's queued events.

```bash
mthds telemetry disable
```

### `mthds telemetry enable`

Turns them back on for this machine, including over a legacy `DISABLE_TELEMETRY=1` in `~/.mthds/config`, which it takes out of the file so that no later write of the file brings it back. When a variable or the project setting still keeps them off, it names it instead of claiming success.

```bash
mthds telemetry enable
```

### `mthds telemetry reset-id`

Replaces the anonymous installation identifier, prints the new one, and deletes every tool's queued events, which were made under the old one.

```bash
mthds telemetry reset-id
```

---

## Install (JS-only)

Install method packages from the [mthds.sh](https://mthds.sh) hub or from a local directory. This command is **only available in mthds-js** and is not present in mthds-python.

### `mthds install`

```bash
mthds install [address] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `address` | string | no | -- | GitHub repo (`org/repo`, `org/repo/sub/path`, or full `https://github.com/...` URL) |
| `--local <path>` | string | no | -- | Install from a local directory |
| `--method <name>` | string | no | -- | Install only the specified method (by name) |

You must provide either `address` or `--local`, but not both.

The install flow is interactive:
1. Resolves methods from the address or local directory: each method's whole tree, as the MTHDS standard's lister defines it from the method's directory, so its Python, templates, images and other files come with its `METHODS.toml` and bundles, and the files the standard leaves out (hidden files and folders, `__pycache__`, `node_modules`, virtual environments, nested repositories and packages, a run's inputs file named `inputs.json` or `inputs.toml`, and whatever a `.gitignore` or the manifest's `exclude` ignores) stay behind. A method whose tree the standard refuses, such as one holding a symbolic link, is skipped with the reason.
2. Displays a summary of found methods, with each one's count of files and of bundles
3. Checks that the configured runner is healthy, then validates each method's whole tree with it (`pipelex validate bundle` on the pipelex runner, `POST /v1/validate` on the API runner, which is never sent the files that look like secrets: a warning on stderr names them, and they are still installed). If validation fails, the install is aborted. If the health check fails, the install goes on without validating and prints `Runner not available — skipping pipe validation: <the reason>`, such as an API key with no base URL set. On the pipelex runner, the health check currently always fails, because it runs `pipelex doctor -g` and `pipelex doctor` has no `-g` option, so methods are installed unvalidated.
4. Prompts for install location (local `.mthds/methods/` or global `~/.mthds/methods/`)
5. Writes each method's whole tree, every file with its exact bytes, into `<location>/<name>/`, replacing an earlier install of that method, so a file it no longer holds does not linger, and leaving the earlier install whole when the new one cannot be moved into place
6. Optionally installs the pipelex runner (only if not already installed)

**Examples:**

```bash
# Install from the hub
mthds install org/repo

# Install from a local directory
mthds install --local ./my-methods

# Install a specific method by name
mthds install org/repo --method my-method

# Install from a subpath within a repo
mthds install org/repo/methods/specific
```

---

## Publish

Publish method packages to [mthds.sh](https://mthds.sh) through the hub's registry route, one request per method. The hub reads each method from the default branch of a public GitHub repository and answers whether it listed it; the command reports that answer method by method. Publishing does not depend on telemetry: it works with `DO_NOT_TRACK` set. No files are written, no runner is installed. See [docs/publishing.md](docs/publishing.md) for the route and its answers.

### `mthds publish`

```bash
mthds publish [address] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `address` | string | no | -- | GitHub repo (`org/repo` or full URL); an address naming a subdirectory is refused |
| `--local <path>` | string | no | -- | Publish from a local directory, by the address each method's `METHODS.toml` declares |
| `--method <name>` | string | no | -- | Publish only the specified method (by name) |

You must provide either `address` or `--local`, but not both.

The publish flow is interactive:
1. Resolves methods from the address or local directory
2. Displays a summary of found methods (valid/skipped)
3. Refuses a private repository, since mthds.sh lists public ones only
4. If multiple methods: lets you select which ones to publish (multiselect)
5. With `--local`, checks each selected method's manifest address the same way before any request: it must be a GitHub address naming a repository's root, and GitHub must answer that the repository is public; a private repository, one GitHub does not show, or a failure to ask GitHub refuses the publish, so mthds.sh never learns the name of a repository that is not public
6. Asks mthds.sh to list each selected method, then shows each answer: the method's page when it was listed, the reason when it was refused; with `--local`, it points out when mthds.sh lists a different version than the local copy, which usually means the change is not pushed yet
7. Exits 0 when every selected method was listed, and 1 otherwise

`MTHDS_HUB_URL` replaces `https://mthds.sh`, for tests; it accepts only a loopback `http` origin.

**Examples:**

```bash
# Publish from the hub
mthds publish org/repo

# Publish from a local directory
mthds publish --local ./my-methods

# Publish a specific method
mthds publish org/repo --method my-method
```

---

## Share

Share method packages on social media. Opens browser tabs with pre-filled posts for X (Twitter), Reddit, and LinkedIn.

### `mthds share`

```bash
mthds share [address] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `address` | string | no | -- | GitHub repo (`org/repo` or full URL) |
| `--local <path>` | string | no | -- | Share from a local directory |
| `--method <name>` | string | no | -- | Share only the specified method (by name) |

You must provide either `address` or `--local`, but not both.

The share flow is interactive:
1. Resolves methods from the address or local directory
2. If multiple methods: lets you select which ones to share (multiselect)
3. Lets you select platforms to share on (X, Reddit, LinkedIn — multiselect)
4. Opens browser tabs with pre-filled posts

**Examples:**

```bash
# Share from the hub
mthds share org/repo

# Share from a local directory
mthds share --local ./my-methods

# Share a specific method
mthds share org/repo --method my-method
```

---

## Package

Manage MTHDS packages: manifests and validation. All package commands respect the `-C, --package-dir <path>` option to target a specific directory.

### `mthds package init`

Interactively create a `METHODS.toml` manifest.

```bash
mthds package init
```

Prompts for address, version, description, authors, and license, then writes `METHODS.toml` in the target directory. If a manifest already exists, asks for confirmation before overwriting.

**Example:**

```bash
mthds package init
mthds package init -C ./my-package
```

### `mthds package validate`

Validate the `METHODS.toml` manifest.

```bash
mthds package validate
```

Checks that the manifest has valid TOML syntax and passes all validation rules: required fields (`address`, `version`, `description`), valid semver version, valid address format, snake\_case pipe names, valid domain paths, no reserved domains in exports, a `main_pipe` listed in the `pipes` of a domain under `[exports]`, valid version constraints, `categories` entries that are lowercase slugs matching `^[a-z0-9]+(-[a-z0-9]+)*$`, a `result_line` that is not blank and, like a non-empty `examples`, comes with `main_pipe`, no unknown keys in `[package]`, and no unknown top-level sections. A repeated category and a category value the CLI does not know are not errors.

Exits with code 1 on failure.

**Examples:**

```bash
mthds package validate
mthds package validate -C ./my-package
```

### `mthds package list`

Display the contents of `METHODS.toml`.

```bash
mthds package list
```

Shows package metadata (address, version, description, display name, authors, license, MTHDS version, categories, result line, examples) and exported domains with their pipes.

**Example:**

```bash
mthds package list
```

---

## Agent CLI (`mthds-agent`)

Machine-oriented CLI for AI agents. Output goes to stdout on success and to stderr on failure, with no interactive prompts. Native commands print structured JSON; a command forwarded to `pipelex-agent` prints what `pipelex-agent` prints, which is Markdown by default for the commands that take `--format`, and JSON with `--format json`.

**Every failure is one problem on stderr, and the exit code is 1.** The problem is the MTHDS Protocol's error document, coded from the core error registry: its `code` (such as `client.argument_invalid` or `method.invalid`) is what a program branches on, and its `domain`, `retry` and `next_step` say who acts, whether to repeat and what to do. Every command accepts `--error-format markdown|json`, on the command or before it. Without it, the error stream follows `--format` when that is `json`, and is Markdown otherwise, the rendering an agent reads. On the pipelex runner, a command forwarded to `pipelex-agent` has its failure written by `pipelex-agent` itself, which accepts `--error-format` after a command only: `mthds-agent` moves the option there wherever it was given, and drops it for `inputs`, whose failures `pipelex-agent` always writes as JSON. `plxt fmt` and `plxt lint` never forward the option to `plxt`, which takes none, wherever it stands before `--`, nor any other option of `mthds-agent`'s own (`--runner`, `--log-level`, `--auto-install`, `-L`/`--library-dir`); everything from `--` on is forwarded as written, a `--` written between `plxt` and its command included, which is given back after the command. The JSON form is the problem without `status`, the command's own sentence in `message`, and, where they apply, `server_answer` (the route and the status of the runtime's answer, with the start of its body when that body is no problem document, every URL in it cut before its query), `recovery` (how to install a missing tool), `is_valid: false` (on an invalid verdict), `skipped_methods` and `registrations`. A refusal from the API runner is the runner's problem relayed whole, its items and suggested fixes included. See [docs/errors.md → "What the CLIs print"](docs/errors.md#what-the-clis-print).

A path naming a command `mthds-agent` does not register on the active runner, such as `mthds-agent concept`, fails on both runners as `client.argument_invalid` (`Unknown command: concept. …`), whether it is run or asked for its help, and nothing is forwarded to `pipelex-agent`.

### `mthds-agent runner setup pipelex`

Install the Pipelex runtime. Does **not** initialize configuration — use `mthds-agent init` for that.

```bash
mthds-agent runner setup pipelex
```

When pipelex is missing, or older than the version `mthds-agent` requires, installs or upgrades it with `uv tool install --upgrade "pipelex<constraint>"`, the constraint being that minimum version. Returns JSON indicating whether pipelex was already installed, upgraded or freshly installed.

**Example output:**

```json
{ "success": true, "already_installed": true, "message": "pipelex is already installed and up to date" }
```

### `mthds-agent runner setup api`

Set up the API runner (non-interactive).

```bash
mthds-agent runner setup api --api-key <key> [--base-url <url>]
```

| Option | Type | Required | Description |
|---|---|---|---|
| `--api-key <key>` | string | yes | API key for the Pipelex API |
| `--base-url <url>` | string | no | API base URL — host only, no version prefix. Optional: when omitted, the base URL saved in `~/.mthds/config` is kept. With none saved, the command refuses (`client.not_configured`, `base_url`) and saves nothing, since the key is never sent to the default `http://localhost:8081`; an `MTHDS_BASE_URL` in the shell does not count, as it is not saved |

The key is saved as the API runner's `api-key` in `~/.mthds/config`. The pipelex runner does not read it: its hosted runs use `PIPELEX_API_KEY` from pipelex's own `.env` (see [Login](#login)). Without `--base-url` and with no base URL saved in the config file (an `MTHDS_BASE_URL` in the shell does not count), the command refuses with `client.not_configured` naming `base_url` and saves nothing, since the API runner never sends a key to the default base URL; an invalid `--base-url` is refused as `config set base-url` refuses it, and nothing is saved either. The command answers once, as `{"success": true, "config": [...]}` with the `base-url` and `api-key` entries as `config list` shows them, the key masked.

**Examples:**

```bash
# Pipelex Hosted API
mthds-agent runner setup api --api-key sk-my-api-key --base-url https://api.pipelex.com

# Self-hosted bare runner on this machine (the default base URL)
mthds-agent runner setup api --api-key sk-my-api-key --base-url http://localhost:8081
```

### `mthds-agent config set|get|list`

Set, read and list the [configuration keys](#valid-configuration-keys), answering in JSON on stdout.

```bash
mthds-agent config set <key> <value>
mthds-agent config get <key>
mthds-agent config list
```

`config set` answers `{"success": true, "key": …, "value": …}`, `config get` answers `{"key": …, "value": …, "source": …}`, the source being `env`, `file` or `default`, and `config list` answers `{"config": [...]}`, one such entry per key. The API key is never answered whole (see [Secrets are never shown whole](#secrets-are-never-shown-whole)): its value is masked, and `"masked": true` beside a value says it is not the value set, so a program never takes it for a key it can send. An unset key is the empty string, with no `masked`. A base URL holding an `@` is answered with everything before its last `@` replaced by `…`, with `"masked": true` too.

**Example output** (`mthds-agent config get api-key`):

```json
{ "key": "api-key", "value": "plx_sk_a1b2c…9f3e", "masked": true, "source": "file" }
```

### `mthds-agent init`

Initialize Pipelex configuration (non-interactive). Forwards to `pipelex-agent init`.

```bash
mthds-agent init [OPTIONS]
```

All options are forwarded directly to `pipelex-agent init`:

| Option | Description |
|---|---|
| `--config, -c <json>` | Inline JSON string or path to a JSON file. Schema: `{"execution": "hosted" \| "local", "backends": list[str], "primary_backend": str}`. All fields optional. Telemetry is seeded from a template, not from `--config`. |
| `--global, -g` | Force the home configuration directory (`~/.pipelex/`, or `PIPELEX_HOME`). Without this flag, targets project-level `.pipelex/`. |
| `--format <fmt>` | Success output format: `markdown` (default) or `json` |
| `--error-format <fmt>` | Failure output format: `markdown` or `json` (defaults to `--format`) |

`execution` says where runs execute by default, and `init` writes it to pipelex's `[run] execution` setting (see [Where the pipelex runner executes a run](#where-the-pipelex-runner-executes-a-run)):

- `local`, the default when `execution` is omitted, runs methods on this machine with bring-your-own-keys backends. Name the backends to enable, such as `openai`, `anthropic`, `mistral`, `google` and `openrouter`, and give each one its key in the environment or in a `.env` file (`OPENAI_API_KEY` for `openai`, `ANTHROPIC_API_KEY` for `anthropic`, and so on). `init` does not write those keys. With one backend named, it routes to that backend every model the backend supports. With two or more, `primary_backend` names the one tried first and is required. With no `backends` at all, `init` keeps the template's backends and its routing profile, which routes among every backend it enables.
- `hosted` runs methods on the hosted Pipelex API, with the Pipelex API key in `PIPELEX_API_KEY`, and configures no backend: `backends` and `primary_backend` are refused beside it with an `ArgumentError`. `init` does not get the key, since an agent cannot sign in through a browser: the user runs `mthds login` or `pipelex login` in their own terminal, or sets `PIPELEX_API_KEY`. The JSON output's `api_key_set` says whether a key was found.

The JSON output reports the `execution` written, beside the `backends_enabled` of a local setup.

**Typical agent workflow:**

```bash
# Step 1: Install pipelex if needed
mthds-agent runner setup pipelex

# Step 2: Initialize configuration on one backend, here OpenAI, whose one key covers every default model
mthds-agent init --config '{"backends": ["openai"]}'

# Step 2 (global variant, several backends, OpenAI tried first):
mthds-agent init -g --config '{"backends": ["openai", "anthropic", "mistral"], "primary_backend": "openai"}'

# Step 2 (global variant, keeping the template's backends and routing profile):
mthds-agent init -g

# Step 2 (global variant, runs on the hosted Pipelex API; the user then runs `mthds login`):
mthds-agent init -g --config '{"execution": "hosted"}'
```

### `mthds-agent publish`

Publish methods to mthds.sh (non-interactive) through the hub's registry route, one request per method, reporting each method's answer. Publishing does not depend on telemetry. No files are written. See [docs/publishing.md](docs/publishing.md).

`published_methods` names only the methods mthds.sh listed, and `registrations` carries the route's answer for every method sent, with its `name`, `outcome` (`registered`, `updated`, `unchanged`, `refused` or `error`) and the rest of the answer whole. When mthds.sh listed none, the command fails with a problem whose message gives each answer and whose `registrations` carries them: `runtime.unavailable` when every answer is an error worth retrying, `client.unreachable` when mthds.sh could not be reached, the code every refusal reads as when they agree (`method.not_found`, naming the repository, or the method as `<owner>/<repo>/<method>` when the hub found the repository but not the method, and `method.package_invalid`), else `runtime.unexpected`. A private repository or an address naming a subdirectory is refused before any request.

With `--local`, nothing is registered: mthds.sh lists what a public GitHub repository holds. The command answers `success: true` with `published_methods` naming the selected methods, `registrations: []`, and a `message` saying so. `published_methods` alone therefore does not say that a method was listed: an empty `registrations` with that `message` is how a caller tells that nothing was registered.

```bash
mthds-agent publish [address] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `address` | string | no | -- | GitHub repo (`org/repo` or full URL) |
| `--local <path>` | string | no | -- | Publish from a local directory |
| `--method <name>` | string | no | -- | Publish only the specified method (by name) |

**Example output:**

```json
{
  "success": true,
  "published_methods": ["contract-analysis"],
  "address": "mthds-ai/contract-analysis",
  "skipped_methods": [],
  "registrations": [
    {
      "name": "contract-analysis",
      "outcome": "registered",
      "method": {
        "address": "mthds-ai/contract-analysis",
        "name": "contract-analysis",
        "version": "1.0.0",
        "commit_sha": "8d39d1dca38a4de613c20e85fbaa05dd75024835",
        "url": "https://mthds.sh/methods/mthds-ai/contract-analysis/contract-analysis"
      },
      "validation": "queued"
    }
  ]
}
```

**Examples:**

```bash
mthds-agent publish org/repo
mthds-agent publish --local ./my-methods
mthds-agent publish org/repo --method my-method
```

### `mthds-agent share`

Get social media share URLs for a method package (non-interactive). Returns pre-filled URLs for X (Twitter), Reddit, and LinkedIn. Use `--platform` to select specific platforms.

```bash
mthds-agent share [address] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `address` | string | no | -- | GitHub repo (`org/repo` or full URL) |
| `--local <path>` | string | no | -- | Share from a local directory |
| `--method <name>` | string | no | -- | Share only the specified method (by name) |
| `--platform <name>` | string | no | all | Platform to share on (`x`, `reddit`, `linkedin`). Can be repeated for multiple platforms. |

**Example output:**

```json
{
  "success": true,
  "methods": ["contract-analysis"],
  "address": "mthds-ai/contract-analysis",
  "share_urls": {
    "x": "https://twitter.com/intent/tweet?text=...",
    "reddit": "https://www.reddit.com/submit?type=TEXT&title=...&text=...",
    "linkedin": "https://www.linkedin.com/feed/?shareActive=true&text=..."
  }
}
```

**Examples:**

```bash
# Get all share URLs
mthds-agent share org/repo

# Get only X and LinkedIn URLs
mthds-agent share org/repo --platform x --platform linkedin

# Share a specific method on Reddit
mthds-agent share org/repo --method my-method --platform reddit

# Share from a local directory
mthds-agent share --local ./my-methods --platform x
```

### `mthds-agent run method|pipe|bundle`

Execute a pipeline via the pipelex runner. All three subcommands are passthroughs that forward every argument to `pipelex-agent run`, except `--runner`, which `mthds-agent` keeps for itself, so the options are `pipelex-agent run`'s own, and `pipelex-agent run bundle <target> --help` lists them all. On the API runner, `run method` answers `runtime.unsupported`, `run pipe` and `run bundle` do not exist, and `run start` submits a run, sending its target's method tree as `validate bundle` does below, and returns its id. `run start` takes `-L` as `validate bundle` does, before or after the subcommand, so `mthds-agent run start ./my_method/child.mthds -L ./my_method/` sends the whole directory and runs `child.mthds`. Given a directory and no `--inputs`, `run start` reads the directory's own `inputs.json` as the run's inputs, and that file never travels with the tree, since the standard keeps a run's inputs file out of every tree. Only a regular file is read that way: a symbolic link or anything else named `inputs.json` there is refused as `client.argument_invalid` naming its path, so a link can never carry data from outside the method's folder, and `--inputs <path>` reads any file as given.

```bash
mthds-agent run method <name> [OPTIONS]
mthds-agent run pipe <pipe_code> [OPTIONS]
mthds-agent run bundle <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `name` (`method`) | string | yes | -- | Installed method name, method address (`github.com/<owner>/<repo>[/<name>][@<tag>]`) or GitHub URL; on a hosted run, also a catalog id (`mt_…`) |
| `pipe_code` (`pipe`) | string | yes | -- | Pipe code to run |
| `target` (`bundle`) | string | yes | -- | `.mthds` bundle file or method directory |
| `--pipe <code>` | string | no | -- | Pipe code (overrides the method's or bundle's main_pipe; `method` and `bundle` only) |
| `-i, --inputs <file\|json>` | string | no | -- | Path to a JSON inputs file, or inline JSON |
| `-L, --library-dir <dir>` | path, repeatable | no | -- | Directory to search for `.mthds` files |
| `--dry-run` | flag | no | -- | Run without inference calls; on this machine only |
| `--mock-inputs` | flag | no | -- | Generate mock data for missing required inputs (requires `--dry-run`); on this machine only |
| `--with-memory` | flag | no | -- | Print the whole working memory beside the main output |
| `--graph` / `--no-graph` | flag | no | `--graph` | Write the execution graph next to the output |
| `--costs` / `--no-costs` | flag | no | `--costs` | Emit usage (cost) tracing events |
| `--format <fmt>` | string | no | `markdown` | Success output format: `markdown` or `json` |
| `--error-format <fmt>` | string | no | `--format` | Failure output format: `markdown` or `json` |
| `--hosted` / `--local` | flag | no | pipelex's `[run] execution`, else local | Run on the hosted Pipelex API, with the key in `PIPELEX_API_KEY`, or on this machine |
| `--base-url <url>` | string | no | `https://api.pipelex.com` | Origin of the hosted API a hosted run calls (overrides `PIPELEX_BASE_URL`); refused on a local run |

`pipelex-agent run` also takes `--runner local|hosted`, but that option cannot pass through `mthds-agent`, which reads `--runner` as its own runner choice and refuses `--runner hosted` or `--runner local` with `Unknown runner`. Choose where pipelex executes a run with `--hosted` or `--local`, which pass through unchanged.

A run that executes on the hosted API refuses `--dry-run` and `--mock-inputs` with an `ArgumentError`: pass `--local` to dry-run on this machine. It writes nothing to disk, and with `--with-memory` its output carries the run's `pipeline_run_id` on the hosted API, with empty `markdown` and `html` renderings of the main output. If no Pipelex API key is set, or the hosted API refuses it, the run fails and the error's hint says to run `pipelex login`, which the user does in their own terminal. `mthds-agent doctor` does not check any of this: on the pipelex runner it reports a healthy setup whether or not runs execute hosted and a key is set. Run `pipelex-agent doctor` directly for that: it reports the `execution` and, for a hosted setup, a `pipelex_api_key` check.

**Examples:**

```bash
mthds-agent run method my_method
mthds-agent run pipe my_pipe_code --inputs inputs.json
mthds-agent run bundle ./bundle.mthds --pipe my_pipe

# Dry run on this machine, whatever pipelex's default execution
mthds-agent run bundle ./my_method/ --dry-run --mock-inputs --local

# Run on the hosted Pipelex API
mthds-agent run bundle ./my_method/ --inputs inputs.json --hosted
```

### `mthds-agent validate bundle`

Validate a method bundle: a `.mthds` file, a directory, or inline content.

```bash
mthds-agent validate bundle [target] [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `target` | string | unless `--content` | -- | `.mthds` bundle file or directory |
| `--content <mthds>` | string | no | -- | Bundle content as a string, in place of `target` |
| `-L, --library-dir <dir>` | path, repeatable | no | -- | Library directory; on the API runner, one holding a `.mthds` file named alone becomes the root of the tree sent; may be written before or after the subcommand |
| `--allow-signatures` | flag | no | -- | Tolerate unimplemented pipe signatures |
| `--format <fmt>` | string | no | `markdown` | Success output format: `markdown` or `json` |
| `--error-format <fmt>` | string | no | `--format` | Failure output format: `markdown` or `json` |
| `--pipe <code>` | string | no | -- | Pipe code to validate within the bundle (pipelex runner only) |
| `-g, --graph`, `-f, --graph-format <fmt>`, `--view`, `--direction <dir>` | | no | -- | Draw the method's graph (pipelex runner only) |

With the **pipelex runner**, every argument is forwarded to `pipelex-agent validate bundle`.

With the **API runner**, the command posts the method's tree to `POST /v1/validate`, so its Python, templates and other files are validated with its bundles and a method split across several `.mthds` files validates there too:

- a directory target sends the tree it belongs to, rooted at the nearest `METHODS.toml` at or above it, else at the directory itself;
- a `.mthds` file target under a `METHODS.toml` sends that manifest's tree; with no manifest above it, the file travels alone, unless an `-L` directory holds it, which then becomes the root of the tree sent, as in `validate bundle <file> -L <its dir>/`;
- `--content` sends a one-file tree of its own, under the tree path `bundle.mthds`, to which `-L` does not apply;
- the files the standard leaves out stay behind: hidden files and folders, `__pycache__`, `node_modules`, virtual environments, nested repositories and packages, a run's inputs file named `inputs.json` or `inputs.toml` at any depth, and whatever a `.gitignore` of the tree or the manifest's `exclude` ignores;
- a file that looks like a secret stays behind too: one named like a secret, such as `signing.key` or `credentials.json`, or one holding a well-known key format. A step that reads it finds it missing. After a valid verdict, a warning on stderr names each one with the reason (`{"warning": true, "message": …, "withheld_files": [{"path": …, "reason": …}]}` in JSON); a failure carries the same `withheld_files` in its problem, or a "Files not sent" section in Markdown. A bundle, `--content` or the root `METHODS.toml` holding a key is refused as a `client.argument_invalid` whose reason is `secret_in_method`, and nothing is sent;
- each diagnostic's `source` names its file by tree path.

A tree of 256 KiB or less travels inside the request; a larger one travels by hash when the runner keeps a blob store, uploading only the files the runner lacks (see [docs/api-runner.md](docs/api-runner.md#sending-a-methods-tree)).

The graph options are not applied, because the graph is drawn locally by the pipelex runner. The bundle is still validated, and after a valid verdict a warning on stderr, in the error stream's form (`{"warning": true, "message": …}` in JSON), names the options that were not applied; the JSON verdict (`--format json`) carries the method's graph as `graph_spec`. `--pipe` is ignored, since the runner validates every pipe it receives. A target that is neither a `.mthds` file nor a directory, a tree holding no `.mthds` file, a tree the standard refuses, and an `-L` directory that would add a second tree are each a `client.argument_invalid`, and an unreadable file, target directory or `-L` directory is a `client.file_unreadable`.

`validate pipe <file>` sends the same tree on the API runner, and takes `-L` in the same two positions.

**Examples:**

```bash
mthds-agent validate bundle ./my_method/
mthds-agent validate bundle ./my_method/child.mthds -L ./my_method/ --allow-signatures
mthds-agent validate bundle ./bundle.mthds --pipe my_pipe
```

### `mthds-agent inputs bundle|pipe|method`

Generate an example inputs template for a pipe: the fill-in document a person or an agent completes and hands back as the pipe's inputs.

```bash
mthds-agent inputs bundle [target] [OPTIONS]
mthds-agent inputs pipe <target> [OPTIONS]
mthds-agent inputs method <target> [OPTIONS]
```

| Argument / Option | Type | Required | Default | Description |
|---|---|---|---|---|
| `target` | string | see below | -- | A `.mthds` bundle file or a method directory (`bundle`), a `.mthds` bundle file (`pipe`), or a method (`method`) |
| `--pipe <ref>` | string | no | the bundle's `main_pipe`, or the method's entry pipe | Qualified pipe ref (`domain.pipe_code`) |
| `--content <mthds>` | string | no | -- | Bundle content as a string, in place of a file (`bundle` only) |
| `-L, --library-dir <dir>` | string | no | -- | Library directory; on the API runner, one holding a `.mthds` file named alone becomes the root of the tree sent; repeatable, before or after the subcommand (`bundle`, `pipe`) |
| `--format <fmt>` | string | no | `json` | `json` prints the result envelope; `toml` prints the raw TOML template on stdout |
| `--explicit` | flag | no | -- | Keep the `{concept, content}` envelope on every input instead of the light values |

With the **API runner**, the command reads the pipe's input form from `POST /v1/pipe-io` and projects the template locally with the `mthds` package's projection, whose TOML output `mthds-python` reproduces byte for byte. `bundle` and `pipe` send the method's tree exactly as [`validate bundle`](#mthds-agent-validate-bundle) sends it: a directory's tree, a `.mthds` file in its manifest's tree, alone, or in the tree of the `-L` directory holding it, and `--content` as a one-file tree, with the same membership rule, the same refusals and the same secret files left out and named, so a hidden folder stays behind while `results/` travels. Without `--pipe`, a named file or `--content` asks for its own `main_pipe` qualified with its own domain, so a tree where two domains declare the same pipe code is never ambiguous; a directory, or a named file declaring no `main_pipe`, leaves the pipe to the runner, which takes the manifest's `main_pipe`, or, in a method with no manifest, the one `main_pipe` its bundles declare, and refuses a method where that gives no single pipe. The `method` target is a published method's address (`github.com/<owner>/<repo>[/<selector>][@<tag>]`), which the runner fetches, or a hosted catalog id (`mt_…`), which only a hosted API resolves; a bare name or a local path is refused as `client.argument_invalid`. The template shows one example element for a list: a run takes exactly `N` for a fixed `Concept[N]` input, so repeat the element before running. The compact TOML states the count in its `# concept: Concept[N]` comment, and JSON, the default, does not. With the **pipelex runner**, every subcommand forwards to `pipelex-agent inputs`, where the `method` target is an installed method's name.

The JSON output is `{ "success": true, "pipe_ref": "<domain.pipe_code>", "inputs": { … } }`, where `pipe_ref` is the pipe the runner resolved. A pipe that declares no inputs prints `inputs: {}`, or a TOML comment saying so.

A file input is filled in with its URL: an image, a document and, since MTHDS standard `10.0.0`, an audio recording (`native.Audio` or a concept refining it) each show the placeholder `https://mock.invalid/url`, as a bare value in the light template and as `{"url": …}` inside the envelope with `--explicit`. A `native.Transcript` input is a structured one, filled in field by field.

Failures print the problem on stderr and exit 1:

- on the API runner, a target that is neither a `.mthds` file nor a directory, a tree holding no `.mthds` file, a tree the standard refuses, and an `-L` directory that would add a second tree are each a `client.argument_invalid`, and an unreadable file, target directory or `-L` directory is a `client.file_unreadable` whose `reason` is the system's own code in lower case, such as `enoent` for a target that is not there or `eacces` for one the system refuses, all before the runner is called;
- a `--pipe` the method does not declare is the runner's `request.pipe_not_found`, and one whose bare code matches pipes of several domains is its `request.pipe_ambiguous`; with no pipe named, a method whose manifest declares no `main_pipe`, or whose bundles declare none or several with no manifest, is its `request.pipe_unspecified`; each of these lists the pipes to choose from; a manifest's `main_pipe` is its `method.package_invalid` when no domain exports it, `method.pipe_unresolved` when the domains exporting it do not define it, and `method.ref_ambiguous` when several of them do;
- an invalid method is `method.invalid` carrying `is_valid: false` and the verdict's items in `errors`, as on `validate`;
- any other refusal is the runner's problem, and a runner that cannot be reached is `client.unreachable`.

**Examples:**

```bash
mthds-agent --runner api inputs bundle ./bundle.mthds --pipe my_domain.my_pipe
mthds-agent --runner api inputs pipe ./bundle.mthds --format toml --explicit
mthds-agent --runner api inputs bundle ./my_method/child.mthds -L ./my_method/
mthds-agent --runner api inputs method github.com/Pipelex/methods/documents@v0.1.0
```

### `mthds-agent codegen types|check`

Codegen passthrough via the pipelex runner: `types` projects the resolved method library (the normalized crate) into typed artifacts for a target flavor, `check` verifies generated artifacts are current offline (pure hashing over `codegen.lock` — no engine, no API key).

```bash
mthds-agent codegen types [paths...] --target <flavor> [OPTIONS]
mthds-agent codegen check [root] [OPTIONS]
```

All arguments are forwarded to `pipelex-agent codegen`; the output contract (two-stream `--format` / `--error-format` markdown|json envelopes, `0/1/2` verdict exit codes) is defined there. Requires the pipelex runner. `codegen` shipped in pipelex 0.39.0, below the version floor mthds-agent already enforces on `pipelex-agent`, so an install old enough to lack it is upgraded or refused as `client.tool_outdated` before the command is forwarded. On the API runner the commands fail cleanly as `runtime.unsupported` — there are no codegen routes yet.

**Example:**

```bash
mthds-agent codegen types ./my_pipes/ --target python-pydantic -o ./generated/
mthds-agent codegen check ./generated/ --format json
```

### `mthds-agent models`

List the model deck the runner routes to: its models, and its aliases and waterfalls when the runner serves them.

```bash
mthds-agent models [--type <category>]
```

| Option | Type | Required | Description |
|---|---|---|---|
| `--type <category>` | string | no | Keep only the models of one category of the MTHDS Protocol: `llm`, `extract`, `img_gen`, `search`, `judgment`, `transcription` or `speech_gen` |

The categories are the protocol's (`MODEL_CATEGORIES`), `transcription` (the models a `PipeTranscribe` names) and `speech_gen` (those a `PipeSpeechGen` names) joining at protocol `2.1.0`. On the API runner, a `--type` outside that list fails as `client.argument_invalid` before any request is sent, naming every category it accepts, and an accepted one is sent as `GET /v1/models?type=<category>`. On the pipelex runner, the command is forwarded to `pipelex-agent models`. A deck entry whose category this version does not know is kept with its raw `type`, never dropped.

**Examples:**

```bash
mthds-agent --runner api models
mthds-agent --runner api models --type transcription
```
