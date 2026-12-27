import { existsSync, readFileSync, writeFileSync } from "node:fs";
import * as p from "@clack/prompts";
import { printLogo } from "./index.js";
import { resolveMethodTarget } from "../../runners/method-target.js";
import { ProblemError, argumentInvalid } from "../../problems/errors.js";
import { isApiRunner, isPipelexRunner, extractPassthroughArgs } from "./utils.js";
import { warnWithheldFiles } from "./withheld-files.js";
import { formatCliError } from "./error-output.js";
import { noteCancelled } from "../../usage-stats/outcome.js";
import { createRunner } from "../../runners/registry.js";
import type { PipelexRunFlags } from "../../runners/pipelex/runner.js";
import type { Runner, RunnerType } from "../../runners/types.js";
import type { StartOptions } from "../../protocol/options.js";

interface RunOptions {
  pipe?: string;
  inputs?: string;
  output?: string;
  prettyPrint?: boolean;
  dryRun?: boolean;
  mockInputs?: boolean;
  hosted?: boolean;
  local?: boolean;
  runner?: RunnerType;
  libraryDir?: string[];
}

function libraryDirs(options: RunOptions): string[] | undefined {
  return options.libraryDir?.length ? options.libraryDir : undefined;
}

/**
 * Read the pipelex run flags of `run pipe` and `run bundle`, refusing them on any
 * other runner before anything is read or started. Dropping them would turn a
 * requested dry run into a real, paid one: the API runner's `execute` has no dry run.
 */
function pipelexRunFlags(runner: Runner, cli: RunOptions): PipelexRunFlags {
  if (isPipelexRunner(runner)) {
    return {
      dryRun: cli.dryRun,
      mockInputs: cli.mockInputs,
      hosted: cli.hosted ? true : cli.local ? false : undefined,
    };
  }
  const named = [
    cli.dryRun && "--dry-run",
    cli.mockInputs && "--mock-inputs",
    cli.hosted && "--hosted",
    cli.local && "--local",
  ].filter((flag): flag is string => typeof flag === "string");
  if (named.length > 0) {
    const verb = named.length === 1 ? "applies" : "apply";
    let message = `${named.join(", ")} ${verb} only to the pipelex runner, and this run uses the ${runner.type} runner, so nothing was started.`;
    if (cli.dryRun || cli.mockInputs) {
      message +=
        " The API runner has no dry run: pass --runner pipelex to dry-run through pipelex, or check the bundle without running it with mthds validate bundle.";
    }
    p.log.error(message);
    p.outro("");
    process.exit(1);
  }
  return {};
}

/**
 * Resolve a bundle target into the run options that send its method tree. On the
 * API runner the tree is listed within the runner's announced limits and the `-L`
 * directories must belong to it (`resolveMethodTarget`), and its secret files are left
 * out and named on stderr; the pipelex runner hands `-L` to pipelex itself and reads the
 * method where it is, so only the target is listed, and nothing is left out of it. A `.mthds` file target
 * runs its own `main_pipe` unless `--pipe` says otherwise, and is the entry a
 * local runner points `run bundle` at.
 */
async function bundleRunOptions(
  runner: Runner,
  target: string,
  cli: RunOptions,
): Promise<StartOptions> {
  const api = isApiRunner(runner);
  const limits = api ? await runner.methodTreeLimits() : {};
  const resolved = await resolveMethodTarget(
    { path: target },
    api ? (cli.libraryDir ?? []) : [],
    limits,
    { screenSecrets: api },
  );
  const options: StartOptions = { ...resolved.method };
  if (resolved.entry !== null) options.bundleMain = resolved.entry;
  const pipeCode = cli.pipe || resolved.entryMainPipe;
  // A named bundle runs its own `main_pipe`. Without one, the runner would start where
  // the tree's manifest or another bundle says, which is not the bundle that was named.
  if (!pipeCode && resolved.entry !== null) {
    throw argumentInvalid(
      "pipe",
      "missing",
      `Could not determine pipe code: ${resolved.entry} declares no main_pipe. Use --pipe to specify it.`,
    );
  }
  if (pipeCode) options.pipe_code = pipeCode;
  warnWithheldFiles(resolved.withheld);
  return withInputs(options, cli.inputs);
}

/** Merge an optional JSON inputs file into the run options. */
function withInputs(options: StartOptions, inputsFile?: string): StartOptions {
  if (inputsFile) {
    options.inputs = JSON.parse(readFileSync(inputsFile, "utf-8")) as Record<string, unknown>;
  }
  return options;
}

/** A key event as `readline.emitKeypressEvents` emits it. */
interface KeypressKey {
  name?: string;
  ctrl?: boolean;
}

/**
 * End the CLI as cancelled when the person interrupts the API runner's wait, and return
 * the function that stops doing so. Call it before the wait's spinner starts and release
 * it once the wait is over, so nothing outside the wait is touched.
 *
 * A spinner of @clack/prompts takes the terminal over while it spins: it puts stdin in
 * raw mode, so Ctrl-C arrives as a keypress rather than SIGINT, and it answers that
 * keypress, or Escape, with `process.exit(0)`, which usage statistics record as a
 * success. It also catches SIGTERM itself, prints "Canceled" and lets the process run
 * on. While the wait lasts, both are answered here first: a cancel key exits with 130
 * and SIGTERM with 143, the statuses a process interrupted by SIGINT or killed by SIGTERM
 * reports, and either records the command as cancelled. The run itself is not
 * cancelled: it lives on the runtime, under the id printed once its start was
 * acknowledged, and that line stays on screen.
 *
 * Exported for the tests.
 */
export function interceptCancellation(): () => void {
  const onSigterm = (): void => {
    noteCancelled();
    process.exit(143);
  };
  const onKeypress = (data: unknown, key?: KeypressKey): void => {
    const cancels =
      String(data) === "\x03" || (key?.ctrl === true && key.name === "c") || key?.name === "escape";
    if (!cancels) return;
    noteCancelled();
    // The spinner hid the cursor and is not told it is ending: show it again, and leave
    // the shell's prompt a line of its own.
    if (process.stdout.isTTY) process.stdout.write("\x1b[?25h\n");
    process.exit(130);
  };
  process.prependListener("SIGTERM", onSigterm);
  process.stdin.prependListener("keypress", onKeypress);
  return () => {
    process.off("SIGTERM", onSigterm);
    process.stdin.off("keypress", onKeypress);
  };
}

/**
 * Run a method and wait for its result, dispatched on the runner:
 *  - pipelex runner → the pipelex CLI on this machine, blocking — streams logs.
 *    pipelex executes the run locally or on the hosted Pipelex API, as its
 *    `[run] execution` setting says.
 *  - API runner     → `runAndWait`: on the Pipelex Hosted API, `POST /v1/start`
 *    followed until the run ends, the run's id printed as soon as the start is
 *    acknowledged so that a user who interrupts the wait can still find the run;
 *    on any other runner the blocking `POST /v1/execute`, falling back to
 *    start-and-follow when the runner declines the blocking route.
 *
 * `StartRequest = RunRequest`, so the same options object drives either path.
 * Both return a `DictRunResultExecute` carrying `pipe_output` — print that.
 */
async function dispatchRun(
  runner: Runner,
  options: StartOptions,
  flags: PipelexRunFlags,
  cli: RunOptions,
): Promise<void> {
  // Stopped with the failure marker before a failure prints, so the error neither
  // shares a line with a still-spinning frame nor follows a success marker.
  let spinner: ReturnType<typeof p.spinner> | undefined;
  try {
    let result;
    if (isPipelexRunner(runner)) {
      // The pipelex CLI streams its own logs to stderr — no spinner, or it
      // would fight the streamed output for the terminal.
      p.log.step(flags.dryRun ? "Dry-running via pipelex..." : "Executing via pipelex...");
      result = await runner.execute(options, flags);
    } else if (isApiRunner(runner)) {
      const release = interceptCancellation();
      try {
        spinner = p.spinner();
        spinner.start("Executing and waiting for result...");
        let runId: string | undefined;
        result = await runner.runAndWait(options, {
          onStarted: (id) => {
            // A line that stays, so a user who interrupts the wait can still find the run.
            runId = id;
            spinner?.stop(`Run ${id} started.`);
            spinner = p.spinner();
            spinner.start(`Waiting for run ${id} to finish...`);
          },
          onStatus: (status) => {
            if (runId !== undefined) {
              spinner?.message(`Waiting for run ${runId} to finish (${status})...`);
            }
          },
        });
      } finally {
        release();
      }
      spinner?.stop("Run completed.");
      spinner = undefined;
    } else {
      spinner = p.spinner();
      spinner.start("Executing and waiting for result...");
      result = await runner.execute(options);
      spinner.stop("Run completed.");
      spinner = undefined;
    }

    if (cli.output) {
      writeFileSync(cli.output, JSON.stringify(result, null, 2) + "\n", "utf-8");
      p.log.success(`Output written to ${cli.output}`);
    }

    const output = result.pipe_output;
    if (cli.prettyPrint !== false && output) {
      p.log.info(JSON.stringify(output, null, 2));
    }

    p.outro("Done");
  } catch (err) {
    // A follow that stopped is no failed run: the run may still be going, or have completed, and
    // the problem says not to run the method again, so the marker above it stays neutral.
    const stopped = stoppedWaitingFor(err);
    if (stopped !== undefined) spinner?.stop(`Stopped waiting for run ${stopped}.`);
    else spinner?.error("Run failed.");
    p.log.error(formatCliError(err));
    p.outro("");
    process.exit(1);
  }
}

/** The run a `client.follow_failed` names, when `err` is one; `undefined` for any other error. */
function stoppedWaitingFor(err: unknown): string | undefined {
  if (!(err instanceof ProblemError) || err.code !== "client.follow_failed") return undefined;
  const runId = err.problem.pipeline_run_id ?? err.problem.params?.pipeline_run_id;
  return typeof runId === "string" && runId !== "" ? runId : undefined;
}

export async function runMethod(_name: string, options: RunOptions): Promise<void> {
  printLogo();
  p.intro("mthds run method");

  const runner = createRunner("mthds-cli", options.runner, libraryDirs(options));

  if (isPipelexRunner(runner)) {
    // `pipelex run method <name>` resolves an INSTALLED method by name (its
    // main pipe) — distinct from `run pipe <code>`. Collapsing it onto the
    // protocol `execute` (which only knows `pipe_code`) would emit
    // `pipelex run pipe <name>` and break methods whose name differs from
    // their main pipe code. Forward the method subcommand verbatim.
    p.log.step("Executing via pipelex...");
    try {
      await runner.runPassthrough(extractPassthroughArgs("run", 1));
      p.outro("Done");
    } catch (err) {
      p.log.error((err as Error).message);
      p.outro("");
      process.exit(1);
    }
    return;
  }

  // Running an installed method by name is a local-library concept; the API
  // runner has no name→method resolution (it addresses pipes/bundles).
  p.log.error(
    "Running an installed method by name is only supported by the pipelex runner.\n" +
      "With the API runner, use 'mthds run pipe <code>' or 'mthds run bundle <file>' (--runner pipelex to run a method by name).",
  );
  p.outro("");
  process.exit(1);
}

export async function runBundle(target: string, options: RunOptions): Promise<void> {
  printLogo();
  p.intro("mthds run bundle");

  const runner = createRunner("mthds-cli", options.runner, libraryDirs(options));
  const flags = pipelexRunFlags(runner, options);

  let runOptions: StartOptions;
  try {
    // A bundle target is a directory or a `.mthds` file: its method tree travels
    // whole, so the Python, templates and other files of the method travel with it.
    runOptions = await bundleRunOptions(runner, target, options);
  } catch (err) {
    p.log.error(formatCliError(err));
    p.outro("");
    process.exit(1);
  }

  await dispatchRun(runner, runOptions, flags, options);
}

export async function runPipe(target: string, options: RunOptions): Promise<void> {
  printLogo();
  p.intro("mthds run pipe");

  const runner = createRunner("mthds-cli", options.runner, libraryDirs(options));
  const flags = pipelexRunFlags(runner, options);

  // A target is either a pipe code or a .mthds bundle file.
  const isBundlePath = target.endsWith(".mthds") || existsSync(target);

  let runOptions: StartOptions;
  try {
    runOptions = isBundlePath
      ? await bundleRunOptions(runner, target, options)
      : withInputs({ pipe_code: target }, options.inputs);
  } catch (err) {
    p.log.error(formatCliError(err));
    p.outro("");
    process.exit(1);
  }

  await dispatchRun(runner, runOptions, flags, options);
}
