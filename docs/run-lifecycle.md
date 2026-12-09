# Run lifecycle — executing and starting methods

A *run* is one execution of a method against an MTHDS runner. `mthds-js` gives you two protocol primitives to start one, depending on whether you want to **block until the result is ready** or **submit now and collect the result later**, and `runAndWait`, which runs a method and waits for its result on any runner, choosing between them.

Both are part of the MTHDS Protocol, so they work against any compliant runner — the Pipelex Hosted API or a [self-hosted bare runner](./api-runner.md).

| Primitive | Route | Returns | Waits for the result? | Available from |
|---|---|---|---|---|
| `execute` | `POST /v1/execute` | `RunResultExecute` — `pipeline_run_id` **+ `pipe_output`** | Yes | SDK (`client.execute`) |
| `start` | `POST /v1/start` | `RunResultStart` — `pipeline_run_id` only | No | SDK (`client.start`) and `mthds-agent run start` |
| `runAndWait` | `POST /v1/start` and the hosted run routes on the Pipelex Hosted API, `POST /v1/execute` elsewhere | `RunResultExecute`, as `execute` | Yes | CLI (`mthds run pipe`, `mthds run bundle`) and SDK (`client.runAndWait`) |

## `execute` — run and wait

`execute` holds the connection open until the method finishes, then returns the completed run: its `pipeline_run_id` and the method's `pipe_output`.

```mermaid
sequenceDiagram
    participant C as Caller (CLI / SDK)
    participant R as Runner · /v1
    C->>R: POST /v1/execute  (pipe + inputs)
    Note over R: runs the method,<br/>connection held open
    R-->>C: 200 · RunResultExecute<br/>{ pipeline_run_id, pipe_output }
```

From the SDK:

```typescript
const result = await client.execute({
  pipe_code: "my-pipeline",
  inputs: { topic: "quantum computing" },
});
console.log(result.pipe_output);
```

**Two things can cut the wait short:**

- **The hosted API declines it.** The Pipelex Hosted API answers `POST /v1/execute` with a `501` `runtime.unsupported` naming `synchronous execution`, before any run exists: its gateway caps a request at about 30 seconds, which no blocking run could rely on. Use `runAndWait` (below), which starts and follows the run there. (A self-hosted runner imposes no cap of its own — but your reverse proxy usually does; see [api-runner.md](./api-runner.md).)
- **Async degrade (202).** The protocol lets a runner *accept* an `execute` request and finish it in the background, answering `202` with the run id instead of the result. `mthds-js` surfaces that as `RunStillRunningError`, whose problem is `client.follow_failed`, carrying the `pipeline_run_id`, `Retry-After`, and `Location` so you can collect the result by id.

## `start` — submit now, collect later

`start` submits the run and returns immediately with the authoritative `pipeline_run_id`. There is no output yet — the method keeps running server-side.

```mermaid
sequenceDiagram
    participant C as Caller (SDK)
    participant R as Runner · /v1
    C->>R: POST /v1/start  (pipe + inputs)
    R-->>C: 202 · RunResultStart<br/>{ pipeline_run_id }
    Note over C,R: result delivered out-of-band —<br/>webhook, or durable poll by id
```

```typescript
const { pipeline_run_id } = await client.start({
  pipe_code: "long-running-pipeline",
  inputs: { document: "…" },
});
```

**How completion reaches you is implementation-defined** — the protocol deliberately leaves it open:

- A **bare `pipelex-api` runner** can call you back: pass `callback_urls` through the `extra` option for HMAC-signed completion webhooks.
- The **Pipelex Hosted API** keeps a durable record of the run that you poll by id (next section).

## `runAndWait` — run and wait on any runner

`runAndWait(options, wait?)` takes the options `execute` takes and returns what `execute` returns, whichever runner answers. It reads the `GET /v1/version` handshake, kept five minutes as the tree sending keeps it, and chooses by its `implementation`:

- **`pipelex-hosted`**: `POST /v1/start`, then `GET /v1/runs/{id}/status` every two seconds (`wait.pollIntervalMs`), or as long as the answer's `Retry-After` asks up to 30 seconds, until the run's status is terminal, then `GET /v1/runs/{id}/results`. `wait.onStarted` is called with the run's id as soon as the start is acknowledged, and `wait.onStatus` with each new status. The blocking execute is never tried.
- **Anything else**, a bare `pipelex-api`, another implementation, none, or a handshake that answered no usable version: the blocking `execute`. When it is declined with a `501` `runtime.unsupported` naming `synchronous execution`, that call starts and follows the run as above; in practice that is a hosted API whose handshake gave no usable answer, since a runner that names itself `pipelex-hosted` is never sent `execute`. A handshake that got no answer at all is thrown, and no run is sent.

```mermaid
sequenceDiagram
    participant C as Caller (CLI / SDK)
    participant R as Pipelex Hosted API · /v1
    C->>R: GET /v1/version
    R-->>C: implementation "pipelex-hosted"
    C->>R: POST /v1/start
    R-->>C: 202 · { pipeline_run_id }
    loop until the status is terminal
      C->>R: GET /v1/runs/{id}/status
      R-->>C: 200 · { status: "RUNNING" }
    end
    C->>R: GET /v1/runs/{id}/results
    R-->>C: 200 · working_memory, main_stuff, graph_spec, …
```

The followed result is shaped as `execute`'s: the results' `working_memory` is `pipe_output.working_memory` beside the run's id, and the other artifacts ride the result's top level. A working memory handed back by reference (`artifact_links`) is downloaded from its signed link without the API key; a download that fails is waited out like any read that fails, since the next results read signs a fresh link. A completed run whose results hold no working memory, a read caught while the runtime was still writing them, is read again a few times, then throws `client.follow_failed` naming the run and saying its working memory was not found.

Once a status read finds the run ended, only its results are read. A read of the run that fails with a fault that may pass (no answer, a `429` rate limit, though not a used-up quota such as `account.quota_exhausted`, whose `retry` is `no`, a `502`, `503` or `504`, any problem whose `retry` is `yes`, or a signed link that could not be downloaded) is read again at the pace the problem's `retry_after` asks for, which the answer's `Retry-After` fills beside a `retry` of `yes`, capped at 30 seconds, for up to two minutes of failures in a row; a successful read starts that count again.

How it ends when the run does not succeed:

- **The run ended without a result** (`FAILED`, `CANCELLED`, `TERMINATED`, `TIMED_OUT`): the results route answers `409 run.failed`, and `runAndWait` throws `RunFailedError`, whose problem is the run's own, the `run_error` that answer nests, naming the run as its `pipeline_run_id`, and whose `runStatus` is the status it ended with. When the answer nests no problem, the error carries the `run.failed` problem itself.
- **The wait gave up, or could not read the run**: after `wait.timeoutMs` (20 minutes, the blocking execute's ceiling), after two minutes of reads that kept failing, and on any refusal of a read that will not pass, such as a `401` or a `404`, it throws a `ProblemError` of `client.follow_failed` naming the run, with the original error as its `cause`. Its message says whether the run had ended, and quotes the failed read's sentence but never its next step, so a rate limit's "send the request again" never reads as an invitation to start the run a second time. A run whose status was `COMPLETED` but whose output could not be read is reported as such, pointing at `GET /v1/runs/{id}/results`; a run that had not ended may still be going on the runtime, and the message points at `GET /v1/runs/{id}/status`.
- **The start was declined**: a `501` `runtime.unsupported` naming `asynchronous execution`, as an open runner on direct orchestration answers, and every other refusal of the start, is thrown as it is.

## Collecting an async result by id (durable runs)

Polling a run by its `pipeline_run_id` until it reaches a terminal state — against a self-healing endpoint that survives restarts — is a **hosted-API feature layered on top of the protocol**, not part of it. It lives in the Pipelex runtime SDK, **[`@pipelex/sdk`](https://github.com/Pipelex/pipelex-sdk/tree/main/js)**, whose client adds `getRunStatus`, `getRunResult`, `waitForResult`, and `startAndWaitForResult` over the `/v1/runs/*` routes.

Reach for that SDK when you want a durable, resumable handle on a run — its client takes the `pipeline_run_id` that `start` hands you and polls it to a terminal state. See the [`@pipelex/sdk` docs](https://github.com/Pipelex/pipelex-sdk/blob/main/js/README.md) for usage; those examples live with the SDK, not here.

`mthds-js` stays focused on the protocol surface: `start` hands you the id, and `runAndWait` follows the runs it starts itself, through the status and results routes; reading any other run by id, its progress, a narrowed read of its artifacts and resuming a wait are the runtime SDK's job.

## Which one should I reach for?

- **Want the answer inline, on any runner** → `runAndWait` (or `mthds run pipe` / `mthds run bundle`).
- **Short run on a runner that serves the blocking route** → `execute`.
- **Long run, fire-and-forget** → `start`, then receive completion out-of-band (e.g. a webhook).
- **Long run, want a durable handle to poll or resume** → `@pipelex/sdk`.

## See also

- [`@pipelex/sdk`](https://github.com/Pipelex/pipelex-sdk/tree/main/js) — the Pipelex runtime SDK that provides the durable run-lifecycle (poll-by-id).
- [api-runner.md](./api-runner.md) — pointing `mthds-js` at a hosted or self-hosted runner, and the timeout/run-store differences between them.
- [architecture.md](./architecture.md) — the `RunResultExecute` / `RunResultStart` types and why the run response is split.
- [errors.md](./errors.md) — how the client reads every answer and every failure to get one as a problem, `RunStillRunningError` (the `202` degrade) included.
