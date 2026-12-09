import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startLoopbackServer } from "../support/loopback-server.js";
import type { LoopbackServer, RecordedRequest, Reply } from "../support/loopback-server.js";

// `mthds run pipe` on the Pipelex Hosted API waits behind a spinner of @clack/prompts, which
// catches SIGTERM itself, prints "Canceled" and lets the process run on. The CLI ends on SIGTERM
// with the status a process killed by it reports, and leaves the hosted run alone.

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const MTHDS = join(__dirname, "../../dist/cli.js");
const RUN_ID = "run-sigterm";

/** A hosted API whose run never ends. */
function hostedRunningForever(request: RecordedRequest): Reply {
  if (request.path === "/v1/version") {
    return { status: 200, body: { protocol_version: "2.1.0", implementation: "pipelex-hosted" } };
  }
  if (request.path === "/v1/start") return { status: 202, body: { pipeline_run_id: RUN_ID } };
  if (request.path === `/v1/runs/${RUN_ID}/status`)
    return { status: 200, body: { status: "RUNNING" } };
  return { status: 404, body: {} };
}

describe.skipIf(process.platform === "win32")("mthds run pipe on the hosted API (e2e)", () => {
  let server: LoopbackServer;

  beforeAll(async () => {
    server = await startLoopbackServer(hostedRunningForever);
  });

  afterAll(async () => {
    await server.close();
  });

  it("ends with status 143 on SIGTERM while it waits, and never cancels the run", async () => {
    const child = spawn("node", [MTHDS, "--no-logo", "--runner", "api", "run", "pipe", "hello"], {
      env: { ...process.env, MTHDS_BASE_URL: server.origin, MTHDS_API_KEY: "test-key" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const started = new Promise<void>((resolve) => {
      const onData = (chunk: Buffer): void => {
        output += chunk.toString("utf-8");
        if (output.includes(`Run ${RUN_ID} started.`)) resolve();
      };
      child.stdout.on("data", onData);
      child.stderr.on("data", onData);
    });
    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) =>
      child.on("exit", (code, signal) => resolve({ code, signal })),
    );

    await started;
    // Once the CLI is reading the run, the wait's spinner is up.
    while (!server.requests.some((request) => request.path === `/v1/runs/${RUN_ID}/status`)) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    child.kill("SIGTERM");
    const ended = await Promise.race([
      exited,
      new Promise<"still running">((resolve) => setTimeout(() => resolve("still running"), 5_000)),
    ]);
    if (ended === "still running") child.kill("SIGKILL");

    expect(ended).toEqual({ code: 143, signal: null });
    // Only reads of the run followed the start: nothing asked the runtime to stop it.
    const paths = server.requests.map((request) => `${request.method} ${request.path}`);
    expect(paths.filter((path) => path.startsWith("POST"))).toEqual(["POST /v1/start"]);
  }, 20_000);
});
