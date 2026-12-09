import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// `mthds run pipe` and `run bundle` build their own `pipelex run` command, so the
// pipelex flags they declare must reach it, and a runner that cannot honour them must
// refuse them before anything starts: a dropped `--dry-run` is a real, paid run.

// ── Mocks ────────────────────────────────────────────────────────────

const spinner = { start: vi.fn(), stop: vi.fn(), error: vi.fn(), message: vi.fn() };

vi.mock("@clack/prompts", () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  spinner: () => spinner,
  log: {
    step: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../../src/cli/commands/index.js", () => ({ printLogo: vi.fn() }));

vi.mock("../../../src/runners/registry.js", () => ({ createRunner: vi.fn() }));

import * as p from "@clack/prompts";
import { createRunner } from "../../../src/runners/registry.js";
import { runBundle, runPipe } from "../../../src/cli/commands/run.js";
import type { Runner } from "../../../src/runners/types.js";
import { RunFailedError } from "../../../src/runners/api/exceptions.js";
import { ProblemError } from "../../../src/problems/errors.js";
import { buildProblem } from "../../../src/problems/build.js";
import { outcomeNotes, resetOutcomeNotes } from "../../../src/usage-stats/outcome.js";

const tmp = mkdtempSync(join(tmpdir(), "mthds-run-test-"));
const BUNDLE_PATH = join(tmp, "hello.mthds");
writeFileSync(BUNDLE_PATH, 'domain = "demo"\nmain_pipe = "hello"\n', "utf-8");

afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

class ExitCalled extends Error {}

const execute = vi.fn();
const runAndWait = vi.fn();
const methodTreeLimits = vi.fn();

function useRunner(type: "pipelex" | "api"): void {
  vi.mocked(createRunner).mockReturnValue({
    type,
    execute,
    runAndWait,
    methodTreeLimits,
  } as unknown as Runner);
}

/** What the runner runs with: the pipelex runner executes, the API runner runs and waits. */
function runCall(type: "pipelex" | "api"): ReturnType<typeof vi.fn> {
  return type === "pipelex" ? execute : runAndWait;
}

function errorMessages(): string[] {
  return vi.mocked(p.log.error).mock.calls.map((call) => String(call[0]));
}

const COMMANDS = [
  ["run pipe", runPipe],
  ["run bundle", runBundle],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  execute.mockResolvedValue({ pipeline_run_id: "", pipe_output: null });
  runAndWait.mockResolvedValue({ pipeline_run_id: "", pipe_output: null });
  methodTreeLimits.mockResolvedValue({});
  vi.spyOn(process, "exit").mockImplementation(() => {
    throw new ExitCalled();
  });
});

describe.each(COMMANDS)("mthds %s", (_name, command) => {
  it("hands --dry-run, --mock-inputs and --local to the pipelex runner", async () => {
    useRunner("pipelex");
    await command(BUNDLE_PATH, { dryRun: true, mockInputs: true, local: true });

    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0]![1]).toEqual({ dryRun: true, mockInputs: true, hosted: false });
  });

  it("hands --hosted to the pipelex runner", async () => {
    useRunner("pipelex");
    await command(BUNDLE_PATH, { hosted: true });

    expect(execute.mock.calls[0]![1]).toMatchObject({ hosted: true });
  });

  it("refuses --dry-run on the API runner and starts nothing", async () => {
    useRunner("api");
    await expect(command(BUNDLE_PATH, { dryRun: true, mockInputs: true })).rejects.toThrow(
      ExitCalled,
    );

    expect(process.exit).toHaveBeenCalledWith(1);
    expect(execute).not.toHaveBeenCalled();
    expect(runAndWait).not.toHaveBeenCalled();
    const [message] = errorMessages();
    expect(message).toContain("--dry-run, --mock-inputs apply only to the pipelex runner");
    expect(message).toContain("nothing was started");
    expect(message).toContain("mthds validate bundle");
  });

  it("refuses --local on the API runner without speaking of a dry run", async () => {
    useRunner("api");
    await expect(command(BUNDLE_PATH, { local: true })).rejects.toThrow(ExitCalled);

    expect(execute).not.toHaveBeenCalled();
    expect(runAndWait).not.toHaveBeenCalled();
    const [message] = errorMessages();
    expect(message).toContain("--local applies only to the pipelex runner");
    expect(message).not.toContain("dry run");
  });

  it("runs on the API runner when no pipelex flag is given, sending the bundle's tree", async () => {
    useRunner("api");
    await command(BUNDLE_PATH, {});

    // The API runner runs and waits: start-and-follow on the hosted API, execute elsewhere.
    expect(execute).not.toHaveBeenCalled();
    expect(runAndWait).toHaveBeenCalledOnce();
    const options = runAndWait.mock.calls[0]![0] as {
      tree: { files: { path: string }[] };
      bundleMain: string;
      pipe_code: string;
    };
    // A .mthds file with no manifest above it travels alone, its main_pipe the pipe to run.
    expect(options.tree.files.map((file) => file.path)).toEqual(["hello.mthds"]);
    expect(options.bundleMain).toBe("hello.mthds");
    expect(options.pipe_code).toBe("hello");
  });
});

describe("a named bundle declaring no main_pipe", () => {
  const NO_MAIN = join(tmp, "no-main.mthds");
  writeFileSync(NO_MAIN, 'domain = "demo"\n', "utf-8");

  it.each(["pipelex", "api"] as const)(
    "is refused on the %s runner without --pipe, naming --pipe, and starts nothing",
    async (type) => {
      useRunner(type);
      await expect(runBundle(NO_MAIN, {})).rejects.toThrow(ExitCalled);

      expect(runCall(type)).not.toHaveBeenCalled();
      const [message] = errorMessages();
      expect(message).toContain("Could not determine pipe code");
      expect(message).toContain("--pipe");
    },
  );

  it("runs the pipe --pipe names", async () => {
    useRunner("api");
    await runBundle(NO_MAIN, { pipe: "greet" });

    const options = runAndWait.mock.calls[0]![0] as { bundleMain: string; pipe_code: string };
    expect(options.bundleMain).toBe("no-main.mthds");
    expect(options.pipe_code).toBe("greet");
  });
});

describe("mthds run pipe on the API runner", () => {
  const OUTPUT = { working_memory: { root: {}, aliases: {} }, pipeline_run_id: "run-7" };

  it("prints the run's id once its start is acknowledged, then the output as execute prints it", async () => {
    useRunner("api");
    runAndWait.mockImplementation(
      async (_options: unknown, wait: { onStarted?: (id: string) => void }) => {
        wait.onStarted?.("run-7");
        return { pipeline_run_id: "run-7", pipe_output: OUTPUT };
      },
    );

    await runPipe("hello", {});

    expect(runAndWait.mock.calls[0]![0]).toEqual({ pipe_code: "hello" });
    const stops = spinner.stop.mock.calls.map((call) => String(call[0]));
    expect(stops).toEqual(["Run run-7 started.", "Run completed."]);
    expect(p.log.info).toHaveBeenCalledWith(JSON.stringify(OUTPUT, null, 2));
    expect(p.outro).toHaveBeenCalledWith("Done");
    expect(process.exit).not.toHaveBeenCalled();
  });

  it("exits 1 with the run's own problem when the run fails", async () => {
    useRunner("api");
    const problem = buildProblem(
      "provider.failed",
      { provider: "acme", status: 500 },
      { pipeline_run_id: "run-7" },
    );
    runAndWait.mockRejectedValue(
      new RunFailedError(problem, { runId: "run-7", runStatus: "FAILED" }),
    );

    await expect(runPipe("hello", {})).rejects.toThrow(ExitCalled);

    expect(process.exit).toHaveBeenCalledWith(1);
    expect(spinner.error).toHaveBeenCalledWith("Run failed.");
    const [message] = errorMessages();
    expect(message).toContain(problem.detail);
    expect(message).toContain("Run: run-7");
    expect(message).toContain("provider.failed");
  });

  /** The cancel key as `readline.emitKeypressEvents` reports it on a raw-mode stdin. */
  const CTRL_C = ["\x03", { name: "c", ctrl: true, sequence: "\x03" }] as const;

  it("answers SIGTERM and a cancel key only while it waits, removing both afterwards (V1, V6)", async () => {
    useRunner("api");
    const before = {
      sigterm: process.listenerCount("SIGTERM"),
      keypress: process.stdin.listenerCount("keypress"),
    };
    const during = { sigterm: 0, keypress: 0 };
    runAndWait.mockImplementation(async () => {
      during.sigterm = process.listenerCount("SIGTERM");
      during.keypress = process.stdin.listenerCount("keypress");
      return { pipeline_run_id: "run-7", pipe_output: OUTPUT };
    });

    await runPipe("hello", {});

    expect(during).toEqual({ sigterm: before.sigterm + 1, keypress: before.keypress + 1 });
    expect(process.listenerCount("SIGTERM")).toBe(before.sigterm);
    expect(process.stdin.listenerCount("keypress")).toBe(before.keypress);
  });

  it("removes both when the wait fails too (V1, V6)", async () => {
    useRunner("api");
    const before = {
      sigterm: process.listenerCount("SIGTERM"),
      keypress: process.stdin.listenerCount("keypress"),
    };
    runAndWait.mockRejectedValue(new Error("boom"));

    await expect(runPipe("hello", {})).rejects.toThrow(ExitCalled);

    expect(process.listenerCount("SIGTERM")).toBe(before.sigterm);
    expect(process.stdin.listenerCount("keypress")).toBe(before.keypress);
  });

  it("adds no SIGTERM listener on the pipelex runner, whose child must die with the signal (V1)", async () => {
    useRunner("pipelex");
    const before = process.listenerCount("SIGTERM");
    let during = -1;
    execute.mockImplementation(async () => {
      during = process.listenerCount("SIGTERM");
      return { pipeline_run_id: "", pipe_output: null };
    });

    await runPipe("hello", {});

    expect(during).toBe(before);
  });

  it("exits 130 as cancelled on Ctrl-C during the wait, before the spinner's own exit 0 (V6)", async () => {
    useRunner("api");
    resetOutcomeNotes();
    // Stands for the spinner's listener, which @clack/core registered first and which ends
    // the process with 0: the wait's listener must run before it.
    const spinnerExit = vi.fn(() => process.exit(0));
    process.stdin.on("keypress", spinnerExit);
    runAndWait.mockImplementation(
      async (_options: unknown, wait: { onStarted?: (id: string) => void }) => {
        wait.onStarted?.("run-7");
        process.stdin.emit("keypress", ...CTRL_C);
        return { pipeline_run_id: "run-7", pipe_output: OUTPUT };
      },
    );

    try {
      await expect(runPipe("hello", {})).rejects.toThrow(ExitCalled);
    } finally {
      process.stdin.off("keypress", spinnerExit);
    }

    expect(vi.mocked(process.exit).mock.calls[0]).toEqual([130]);
    expect(spinnerExit).not.toHaveBeenCalled();
    expect(outcomeNotes().cancelled).toBe(true);
    expect(spinner.stop).toHaveBeenCalledWith("Run run-7 started.");
    resetOutcomeNotes();
  });

  it("ignores any other key during the wait (V6)", async () => {
    useRunner("api");
    runAndWait.mockImplementation(async () => {
      process.stdin.emit("keypress", "a", { name: "a", ctrl: false, sequence: "a" });
      return { pipeline_run_id: "run-7", pipe_output: OUTPUT };
    });

    await runPipe("hello", {});

    expect(process.exit).not.toHaveBeenCalled();
  });

  it("exits 143 as cancelled on SIGTERM during the wait (V1)", async () => {
    useRunner("api");
    resetOutcomeNotes();
    runAndWait.mockImplementation(async () => {
      // The wait's listener is prepended, so it is the first; emitting the signal itself
      // would also reach the test runner's own listeners.
      const [listener] = process.listeners("SIGTERM");
      (listener as () => void)();
      return { pipeline_run_id: "run-7", pipe_output: OUTPUT };
    });

    await expect(runPipe("hello", {})).rejects.toThrow(ExitCalled);

    expect(vi.mocked(process.exit).mock.calls[0]).toEqual([143]);
    expect(outcomeNotes().cancelled).toBe(true);
    resetOutcomeNotes();
  });

  it("stops its spinner with a neutral marker when it stops waiting for the run (N2)", async () => {
    useRunner("api");
    const stopped = new ProblemError(
      buildProblem(
        "client.follow_failed",
        { pipeline_run_id: "run-7" },
        { pipeline_run_id: "run-7", extra: { message: "Stopped following run run-7." } },
      ),
    );
    runAndWait.mockRejectedValue(stopped);

    await expect(runPipe("hello", {})).rejects.toThrow(ExitCalled);

    expect(process.exit).toHaveBeenCalledWith(1);
    expect(spinner.stop).toHaveBeenCalledWith("Stopped waiting for run run-7.");
    expect(spinner.error).not.toHaveBeenCalled();
    const [message] = errorMessages();
    expect(message).toContain("client.follow_failed");
  });
});
