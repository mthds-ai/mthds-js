import { beforeEach, describe, expect, it, vi } from "vitest";
import { MthdsApiClient } from "../../../src/runners/api/client.js";
import {
  ApiResponseError,
  ApiTransportError,
  ProblemError,
  RunFailedError,
} from "../../../src/runners/api/exceptions.js";
import { buildProblem } from "../../../src/problems/build.js";

// `runAndWait` is how `mthds run pipe` and `mthds run bundle` run a method on the API runner: the
// Pipelex Hosted API declines the blocking `POST /v1/execute`, so the run is started and followed
// there, while any other runner keeps the blocking execute unless it declines it.

const BASE_URL = "http://localhost:8081";
const RUN_ID = "run-42";

vi.mock("../../../src/config/config.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../src/config/config.js")>();
  return {
    ...original,
    findLegacyUrlKey: () => undefined,
    findLegacyApiKeyKey: () => undefined,
  };
});

function makeClient(): MthdsApiClient {
  return new MthdsApiClient({ baseUrl: BASE_URL, apiKey: "test-token" });
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function problemResponse(status: number, problem: unknown): Response {
  return new Response(JSON.stringify(problem), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

function versionOf(implementation: string | undefined): Response {
  return jsonResponse(200, {
    protocol_version: "0.1.0",
    ...(implementation === undefined ? {} : { implementation }),
  });
}

/** The `501` a runtime declines a route with, naming the capability the route needs. */
function declined(capability: string): Response {
  return problemResponse(501, buildProblem("runtime.unsupported", { capability }, { status: 501 }));
}

const WORKING_MEMORY = {
  root: { main: { concept: "native.Text", content: { text: "hello" } } },
  aliases: {},
};

/** A hosted results body of a completed run. */
const RESULTS = {
  pipeline_run_id: RUN_ID,
  main_stuff: { text: "hello" },
  working_memory: WORKING_MEMORY,
  graph_spec: null,
  result_line: "Said hello.",
};

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;

/**
 * A fetch answering each `METHOD /path` from its queue of handlers, the last one repeating, and
 * recording every request as `METHOD /path`.
 */
function routeFetch(routes: Record<string, Handler[]>): { calls: string[] } {
  const calls: string[] = [];
  const queues = new Map(Object.entries(routes).map(([key, handlers]) => [key, [...handlers]]));
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    calls.push(key);
    const queue = queues.get(key);
    if (queue === undefined || queue.length === 0) throw new Error(`unexpected request ${key}`);
    const handler = queue.length > 1 ? queue.shift()! : queue[0]!;
    return handler(init);
  });
  return { calls };
}

const fast = { pollIntervalMs: 0 };

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("MthdsApiClient.runAndWait on the Pipelex Hosted API", () => {
  it("starts the run, follows its status until it ends, and reads its results as execute's shape", async () => {
    const { calls } = routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
      [`GET /v1/runs/${RUN_ID}/status`]: [
        () => jsonResponse(200, { pipeline_run_id: RUN_ID, status: "PENDING" }),
        () => jsonResponse(200, { pipeline_run_id: RUN_ID, status: "RUNNING" }),
        () => jsonResponse(200, { pipeline_run_id: RUN_ID, status: "COMPLETED" }),
      ],
      [`GET /v1/runs/${RUN_ID}/results`]: [() => jsonResponse(200, RESULTS)],
    });
    const started: string[] = [];
    const statuses: string[] = [];

    const result = await makeClient().runAndWait(
      { pipe_code: "hello", inputs: { name: "world" } },
      { ...fast, onStarted: (id) => started.push(id), onStatus: (s) => statuses.push(s) },
    );

    expect(calls).toEqual([
      "GET /v1/version",
      "POST /v1/start",
      `GET /v1/runs/${RUN_ID}/status`,
      `GET /v1/runs/${RUN_ID}/status`,
      `GET /v1/runs/${RUN_ID}/status`,
      `GET /v1/runs/${RUN_ID}/results`,
    ]);
    expect(started).toEqual([RUN_ID]);
    expect(statuses).toEqual(["PENDING", "RUNNING", "COMPLETED"]);
    expect(result).toEqual({
      pipeline_run_id: RUN_ID,
      pipe_output: { working_memory: WORKING_MEMORY, pipeline_run_id: RUN_ID },
      main_stuff: { text: "hello" },
      graph_spec: null,
      result_line: "Said hello.",
    });
  });

  it("sends the start the request execute would have sent", async () => {
    let startBody: unknown;
    routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [
        (init) => {
          startBody = JSON.parse(String(init?.body));
          return jsonResponse(202, { pipeline_run_id: RUN_ID });
        },
      ],
      [`GET /v1/runs/${RUN_ID}/status`]: [() => jsonResponse(200, { status: "COMPLETED" })],
      [`GET /v1/runs/${RUN_ID}/results`]: [() => jsonResponse(200, RESULTS)],
    });

    await makeClient().runAndWait({ pipe_code: "hello", inputs: { name: "world" } }, fast);

    expect(startBody).toEqual({ pipe_code: "hello", inputs: { name: "world" } });
  });

  it("reports a start declined as asynchronous execution as it is, never trying execute", async () => {
    const { calls } = routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => declined("asynchronous execution")],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, fast)
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect(err).toBeInstanceOf(ApiResponseError);
    const e = err as ApiResponseError;
    expect(e.status).toBe(501);
    expect(e.code).toBe("runtime.unsupported");
    expect(e.problem.params).toEqual({ capability: "asynchronous execution" });
    expect(calls).toEqual(["GET /v1/version", "POST /v1/start"]);
  });

  it("throws a failed run's own problem, naming the run and its status", async () => {
    const runError = buildProblem("provider.failed", { provider: "acme", status: 500 });
    routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
      [`GET /v1/runs/${RUN_ID}/status`]: [() => jsonResponse(200, { status: "FAILED" })],
      [`GET /v1/runs/${RUN_ID}/results`]: [
        () =>
          problemResponse(
            409,
            buildProblem(
              "run.failed",
              { pipeline_run_id: RUN_ID, run_status: "FAILED" },
              { status: 409, extra: { run_error: runError } },
            ),
          ),
      ],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, fast)
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect(err).toBeInstanceOf(RunFailedError);
    const e = err as RunFailedError;
    expect(e.runId).toBe(RUN_ID);
    expect(e.runStatus).toBe("FAILED");
    expect(e.code).toBe("provider.failed");
    expect(e.problem.pipeline_run_id).toBe(RUN_ID);
  });

  it("throws the run.failed problem of a cancelled run that nests no problem of its own", async () => {
    routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
      [`GET /v1/runs/${RUN_ID}/status`]: [() => jsonResponse(200, { status: "CANCELLED" })],
      [`GET /v1/runs/${RUN_ID}/results`]: [
        () =>
          problemResponse(
            409,
            buildProblem(
              "run.failed",
              { pipeline_run_id: RUN_ID, run_status: "CANCELLED" },
              { status: 409 },
            ),
          ),
      ],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, fast)
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect(err).toBeInstanceOf(RunFailedError);
    const e = err as RunFailedError;
    expect(e.code).toBe("run.failed");
    expect(e.runStatus).toBe("CANCELLED");
    expect(e.problem.pipeline_run_id).toBe(RUN_ID);
  });

  it("waits out a status read the runtime answers 503, then follows the run to its end", async () => {
    routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
      [`GET /v1/runs/${RUN_ID}/status`]: [
        () => problemResponse(503, buildProblem("runtime.unavailable", {}, { status: 503 })),
        () => jsonResponse(200, { status: "COMPLETED" }),
      ],
      [`GET /v1/runs/${RUN_ID}/results`]: [() => jsonResponse(200, RESULTS)],
    });

    const result = await makeClient().runAndWait({ pipe_code: "hello" }, fast);

    expect(result.pipe_output.working_memory).toEqual(WORKING_MEMORY);
  });

  it("stops following, naming the run, when its status reads keep getting no answer", async () => {
    routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
      [`GET /v1/runs/${RUN_ID}/status`]: [
        () => {
          const err = new TypeError("fetch failed") as TypeError & { cause?: unknown };
          err.cause = { code: "ECONNRESET" };
          throw err;
        },
      ],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, fast)
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect(err).toBeInstanceOf(ProblemError);
    const e = err as ProblemError;
    expect(e.code).toBe("client.follow_failed");
    expect(e.problem.pipeline_run_id).toBe(RUN_ID);
    expect(e.message).toContain("keeps going on the runtime");
  });

  it("stops following, naming the run, once the wait outlasts its time limit", async () => {
    routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
      [`GET /v1/runs/${RUN_ID}/status`]: [() => jsonResponse(200, { status: "RUNNING" })],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, { pollIntervalMs: 1, timeoutMs: 20 })
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect(err).toBeInstanceOf(ProblemError);
    const e = err as ProblemError;
    expect(e.code).toBe("client.follow_failed");
    expect(e.problem.pipeline_run_id).toBe(RUN_ID);
  });

  it("downloads a working memory the results read handed back by reference, without the API key", async () => {
    const link = "https://bucket.example.com/runs/run-42/working_memory.json?X-Amz-Signature=s";
    let linkHeaders: unknown;
    routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-hosted")],
      "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
      [`GET /v1/runs/${RUN_ID}/status`]: [() => jsonResponse(200, { status: "COMPLETED" })],
      [`GET /v1/runs/${RUN_ID}/results`]: [
        () =>
          jsonResponse(200, {
            ...RESULTS,
            working_memory: null,
            graph_spec: null,
            artifact_links: {
              working_memory: { url: link, expires_at: "2026-12-09T12:00:00Z" },
              graph_spec: {
                url: "https://bucket.example.com/g",
                expires_at: "2026-12-09T12:00:00Z",
              },
            },
          }),
      ],
      "GET /runs/run-42/working_memory.json": [
        (init) => {
          linkHeaders = init?.headers;
          return jsonResponse(200, WORKING_MEMORY);
        },
      ],
    });

    const result = await makeClient().runAndWait({ pipe_code: "hello" }, fast);

    expect(result.pipe_output.working_memory).toEqual(WORKING_MEMORY);
    expect(linkHeaders).toBeUndefined();
    // The link followed is dropped; the one left to the caller stays.
    expect(Object.keys(result.artifact_links as object)).toEqual(["graph_spec"]);
  });
});

describe("MthdsApiClient.runAndWait on any other runner", () => {
  it("runs a bare pipelex-api runner through the blocking execute", async () => {
    const executed = { pipeline_run_id: RUN_ID, pipe_output: { working_memory: WORKING_MEMORY } };
    const { calls } = routeFetch({
      "GET /v1/version": [() => versionOf("pipelex-api")],
      "POST /v1/execute": [() => jsonResponse(200, executed)],
    });
    const started: string[] = [];

    const result = await makeClient().runAndWait(
      { pipe_code: "hello" },
      { ...fast, onStarted: (id) => started.push(id) },
    );

    expect(result).toEqual(executed);
    expect(calls).toEqual(["GET /v1/version", "POST /v1/execute"]);
    expect(started).toEqual([]);
  });

  it.each([
    ["names another implementation", () => versionOf("acme-runner")],
    ["names none", () => versionOf(undefined)],
    ["answers no usable version", () => jsonResponse(500, { oops: true })],
  ])(
    "falls back to start-and-follow on a runner that %s and declines synchronous execution",
    async (_case, version) => {
      const { calls } = routeFetch({
        "GET /v1/version": [version],
        "POST /v1/execute": [() => declined("synchronous execution")],
        "POST /v1/start": [() => jsonResponse(202, { pipeline_run_id: RUN_ID })],
        [`GET /v1/runs/${RUN_ID}/status`]: [() => jsonResponse(200, { status: "COMPLETED" })],
        [`GET /v1/runs/${RUN_ID}/results`]: [() => jsonResponse(200, RESULTS)],
      });
      const started: string[] = [];

      const result = await makeClient().runAndWait(
        { pipe_code: "hello" },
        { ...fast, onStarted: (id) => started.push(id) },
      );

      expect(result.pipe_output.working_memory).toEqual(WORKING_MEMORY);
      expect(started).toEqual([RUN_ID]);
      expect(calls.slice(0, 3)).toEqual(["GET /v1/version", "POST /v1/execute", "POST /v1/start"]);
    },
  );

  it("reports a 501 naming another capability as it is, starting nothing", async () => {
    const { calls } = routeFetch({
      "GET /v1/version": [() => versionOf("acme-runner")],
      "POST /v1/execute": [() => declined("structured output")],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, fast)
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect((err as ApiResponseError).problem.params).toEqual({ capability: "structured output" });
    expect(calls).toEqual(["GET /v1/version", "POST /v1/execute"]);
  });

  it("reports the start's own refusal when the fallback start is declined too", async () => {
    routeFetch({
      "GET /v1/version": [() => versionOf("acme-runner")],
      "POST /v1/execute": [() => declined("synchronous execution")],
      "POST /v1/start": [() => declined("asynchronous execution")],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, fast)
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect((err as ApiResponseError).problem.params).toEqual({
      capability: "asynchronous execution",
    });
  });

  it("sends no run to a runner whose handshake got no answer", async () => {
    const { calls } = routeFetch({
      "GET /v1/version": [
        () => {
          const err = new TypeError("fetch failed") as TypeError & { cause?: unknown };
          err.cause = { code: "ECONNREFUSED", syscall: "connect" };
          throw err;
        },
      ],
    });

    const err = await makeClient()
      .runAndWait({ pipe_code: "hello" }, fast)
      .then(
        () => expect.fail("expected the call to throw"),
        (e: unknown) => e,
      );

    expect(err).toBeInstanceOf(ApiTransportError);
    expect(calls).toEqual(["GET /v1/version"]);
  });

  it("refuses a request naming nothing to run before the handshake", async () => {
    const { calls } = routeFetch({});

    await expect(makeClient().runAndWait({}, fast)).rejects.toBeInstanceOf(ProblemError);
    expect(calls).toEqual([]);
  });
});
