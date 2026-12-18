#!/usr/bin/env node
import { Command, CommanderError, Option } from "commander";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import * as p from "@clack/prompts";
import { showBanner, printLogo, setLogoEnabled } from "./cli/commands/index.js";
import { setupRunner, setDefaultRunner, runnerStatus } from "./cli/commands/setup.js";
import { installMethod } from "./cli/commands/install.js";
import { publishMethod } from "./cli/commands/publish.js";
import { shareMethod } from "./cli/commands/share-cli.js";
import { configSet, configGet, configList } from "./cli/commands/config.js";
import { login } from "./cli/commands/login.js";
import { runMethod, runPipe, runBundle } from "./cli/commands/run.js";
import { buildInputsMethod, buildInputsPipe } from "./cli/commands/build.js";
import { findUnknownSubcommand } from "./cli/commands/unknown-subcommand.js";
import { validateMethod, validatePipe, validateBundle } from "./cli/commands/validate.js";
import { packageInit } from "./cli/commands/package/init.js";
import { packageList } from "./cli/commands/package/list.js";
import { packageValidate } from "./cli/commands/package/validate.js";
import { listFiles } from "./cli/commands/files.js";
import { printReadings } from "./cli/commands/readings.js";
import { formatCliError } from "./cli/commands/error-output.js";
import { RUNNER_NAMES } from "./runners/types.js";
import {
  telemetryEnable,
  telemetryDisable,
  telemetryStatus,
  telemetryResetId,
} from "./cli/commands/telemetry.js";
import { installUsageStats } from "./usage-stats/session.js";
import { noteErrorDomain } from "./usage-stats/outcome.js";
import type { RunnerType } from "./runners/types.js";
import type { Command as Cmd } from "commander";

function getRunner(cmd: Cmd): RunnerType | undefined {
  return cmd.optsWithGlobals().runner as RunnerType | undefined;
}

function collect(val: string, prev: string[]): string[] {
  return [...prev, resolve(val)];
}

function getLibraryDirs(cmd: Cmd): string[] {
  return (cmd.optsWithGlobals().libraryDir ?? []) as string[];
}

function getPackageDir(cmd: Cmd): string | undefined {
  // Package dir comes from `mthds package -C <path>`, available via optsWithGlobals
  const packageDir = cmd.optsWithGlobals().packageDir as string | undefined;
  return packageDir ? resolve(packageDir) : undefined;
}

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version: string };

const program = new Command();

program
  .name("mthds")
  .version(pkg.version)
  .description("CLI for the MTHDS open standard")
  .option("--runner <type>", `Runner to use (${RUNNER_NAMES.join(", ")})`)
  .option(
    "-L, --library-dir <dir>",
    "Additional library directory (can be repeated)",
    collect,
    [] as string[],
  )
  .option("--no-logo", "Suppress the ASCII logo")
  .exitOverride()
  .configureOutput({
    writeOut: () => {},
    writeErr: () => {},
  })
  .hook("preAction", (thisCommand) => {
    if (thisCommand.opts().logo === false) {
      setLogoEnabled(false);
    }
  });

// ── mthds login ─────────────────────────────────────────────────────
program
  .command("login")
  .description(
    "Get a Pipelex API key through the browser for runs on the hosted Pipelex API (runs pipelex login)",
  )
  .exitOverride()
  .action(async () => {
    await login();
  });

// ── mthds run method|pipe|bundle ──────────────────────────────────────
const run = program.command("run").description("Execute a pipeline").exitOverride();

// `run method` forwards its raw arguments to pipelex, so it accepts any flag. `run pipe`
// and `run bundle` build their own `pipelex run` command instead, so they declare the
// pipelex flags they forward and refuse any other: a flag dropped in silence, `--dry-run`
// above all, would start a real, paid run.
const dryRunOption = new Option(
  "--dry-run",
  "Run without inference calls, through pipelex on this machine",
);
const mockInputsOption = new Option(
  "--mock-inputs",
  "Generate mock data for missing required inputs (requires --dry-run)",
);
const hostedOption = new Option(
  "--hosted",
  "Have pipelex run it on the hosted Pipelex API",
).conflicts("local");
const localOption = new Option("--local", "Have pipelex run it on this machine");

run
  .command("method")
  .argument("<name>", "Installed method name, method address or GitHub URL")
  .option("--pipe <code>", "Pipe code (overrides method's main_pipe)")
  .option("-i, --inputs <file>", "Path to JSON inputs file")
  .option("-o, --output <file>", "Path to save output JSON")
  .option("--no-output", "Skip saving output to file")
  .option("--no-pretty-print", "Skip pretty printing the output")
  .description("Run a method: an installed one by name, or a published one by address")
  .allowUnknownOption()
  .allowExcessArguments(true)
  .exitOverride()
  .action(async (name: string, options: Record<string, string | boolean | undefined>, cmd: Cmd) => {
    await runMethod(name, {
      ...options,
      runner: getRunner(cmd),
      libraryDir: getLibraryDirs(cmd),
    } as Parameters<typeof runMethod>[1]);
  });

run
  .command("pipe")
  .argument("<target>", "Pipe code or .mthds bundle file")
  .option("--pipe <code>", "Pipe code (when target is a bundle)")
  .option("-i, --inputs <file>", "Path to JSON inputs file")
  .option("-o, --output <file>", "Path to save output JSON")
  .option("--no-output", "Skip saving output to file")
  .option("--no-pretty-print", "Skip pretty printing the output")
  .addOption(dryRunOption)
  .addOption(mockInputsOption)
  .addOption(hostedOption)
  .addOption(localOption)
  .description("Run a pipe by code or bundle file")
  .exitOverride()
  .action(
    async (target: string, options: Record<string, string | boolean | undefined>, cmd: Cmd) => {
      await runPipe(target, {
        ...options,
        runner: getRunner(cmd),
        libraryDir: getLibraryDirs(cmd),
      } as Parameters<typeof runPipe>[1]);
    },
  );

run
  .command("bundle")
  .argument("<target>", ".mthds bundle file or method directory")
  .option("--pipe <code>", "Pipe code to run within the bundle")
  .option("-i, --inputs <file>", "Path to JSON inputs file")
  .option("-o, --output <file>", "Path to save output JSON")
  .option("--no-output", "Skip saving output to file")
  .option("--no-pretty-print", "Skip pretty printing the output")
  .addOption(dryRunOption)
  .addOption(mockInputsOption)
  .addOption(hostedOption)
  .addOption(localOption)
  .description("Run a bundle file or directory")
  .exitOverride()
  .action(
    async (target: string, options: Record<string, string | boolean | undefined>, cmd: Cmd) => {
      await runBundle(target, {
        ...options,
        runner: getRunner(cmd),
        libraryDir: getLibraryDirs(cmd),
      } as Parameters<typeof runBundle>[1]);
    },
  );

// ── mthds build <subcommand> ────────────────────────────────────────
const build = program
  .command("build")
  .description("Generate example inputs for a pipe")
  .exitOverride();

const buildInputsCmd = build
  .command("inputs")
  .description("Generate example input JSON for a pipe")
  .exitOverride();

buildInputsCmd
  .command("method")
  .argument("<name>", "Name of the installed method")
  .option(
    "--pipe <ref>",
    "Qualified pipe ref (domain.pipe_code). Defaults to the method's entry pipe.",
  )
  .description("Generate inputs for an installed method")
  .allowUnknownOption()
  .allowExcessArguments(true)
  .exitOverride()
  .action(async (name: string, options: { pipe?: string }, cmd: Cmd) => {
    await buildInputsMethod(name, {
      ...options,
      runner: getRunner(cmd),
      libraryDir: getLibraryDirs(cmd),
    });
  });

buildInputsCmd
  .command("pipe")
  .argument("<target>", "Bundle file (.mthds) or method directory")
  .option(
    "--pipe <ref>",
    "Qualified pipe ref (domain.pipe_code). Defaults to the bundle's main_pipe, or a directory's entry pipe.",
  )
  .option("--format <format>", "Template format (json, toml)", "json")
  .option("--explicit", "Emit the ceremonial {concept, content} envelope per input")
  .description("Generate inputs for a pipe by bundle path")
  .allowUnknownOption()
  .allowExcessArguments(true)
  .exitOverride()
  .action(
    async (
      target: string,
      options: { pipe?: string; format?: string; explicit?: boolean },
      cmd: Cmd,
    ) => {
      await buildInputsPipe(target, {
        ...options,
        runner: getRunner(cmd),
        libraryDir: getLibraryDirs(cmd),
      });
    },
  );

// ── mthds validate method|pipe ────────────────────────────────────────
const validate = program
  .command("validate")
  .description("Validate a method or pipe")
  .exitOverride();

validate
  .command("method")
  .argument("<target>", "Method name, GitHub URL, or local path")
  .option("--pipe <code>", "Pipe code to validate (overrides method's main_pipe)")
  .description("Validate a method by name, GitHub URL, or local path")
  .allowUnknownOption()
  .allowExcessArguments(true)
  .exitOverride()
  .action(async (target: string, options: { pipe?: string }, cmd: Cmd) => {
    await validateMethod(target, {
      ...options,
      runner: getRunner(cmd),
      libraryDir: getLibraryDirs(cmd),
    });
  });

validate
  .command("pipe")
  .argument("<target>", ".mthds bundle file or pipe code")
  .option("--pipe <code>", "Pipe code that must exist in the bundle")
  .option("--bundle <file>", "Bundle file path (alternative to positional)")
  .description("Validate a pipe by code or bundle file (.mthds)")
  .allowUnknownOption()
  .allowExcessArguments(true)
  .exitOverride()
  .action(async (target: string, options: { pipe?: string; bundle?: string }, cmd: Cmd) => {
    await validatePipe(target, {
      ...options,
      runner: getRunner(cmd),
      libraryDir: getLibraryDirs(cmd),
    });
  });

validate
  .command("bundle")
  .argument("<target>", ".mthds bundle file")
  .option("--pipe <code>", "Pipe code to validate within the bundle")
  .description("Validate a bundle file")
  .allowUnknownOption()
  .allowExcessArguments(true)
  .exitOverride()
  .action(async (target: string, options: { pipe?: string }, cmd: Cmd) => {
    await validateBundle(target, {
      ...options,
      runner: getRunner(cmd),
      libraryDir: getLibraryDirs(cmd),
    });
  });

// ── mthds install [address] (JS-only) ──────────────────────────────
program
  .command("install")
  .argument("[address]", "GitHub repo (org/repo or https://github.com/org/repo)")
  .option("--local <path>", "Install from a local directory")
  .option("--method <name>", "Install only the specified method (by name)")
  .option("--runner <type>", `Runner for validation & mermaid (${RUNNER_NAMES.join(", ")})`)
  .description("Install a method package")
  .exitOverride()
  .action(
    async (
      address: string | undefined,
      opts: { local?: string; method?: string; runner?: string },
      cmd: Cmd,
    ) => {
      if (address && opts.local) {
        printLogo();
        p.intro("mthds install");
        p.log.error("Cannot use both an address and --local at the same time.");
        p.outro("");
        process.exit(1);
      }
      if (!address && !opts.local) {
        printLogo();
        p.intro("mthds install");
        p.log.error("Provide an address (org/repo) or use --local <path>.");
        p.outro("");
        process.exit(1);
      }
      const runner = (opts.runner ?? getRunner(cmd)) as RunnerType | undefined;
      await installMethod({ address, dir: opts.local, method: opts.method, runner });
    },
  );

// ── mthds publish [address] ─────────────────────────────────────────
program
  .command("publish")
  .argument("[address]", "GitHub repo (org/repo or https://github.com/org/repo)")
  .option("--local <path>", "Publish from a local directory")
  .option("--method <name>", "Publish only the specified method (by name)")
  .description("Publish a method package to mthds.sh")
  .exitOverride()
  .action(async (address: string | undefined, opts: { local?: string; method?: string }) => {
    if (address && opts.local) {
      printLogo();
      p.intro("mthds publish");
      p.log.error("Cannot use both an address and --local at the same time.");
      p.outro("");
      process.exit(1);
    }
    if (!address && !opts.local) {
      printLogo();
      p.intro("mthds publish");
      p.log.error("Provide an address (org/repo) or use --local <path>.");
      p.outro("");
      process.exit(1);
    }
    await publishMethod({ address, dir: opts.local, method: opts.method });
  });

// ── mthds share [address] ──────────────────────────────────────────
program
  .command("share")
  .argument("[address]", "GitHub repo (org/repo or https://github.com/org/repo)")
  .option("--local <path>", "Share from a local directory")
  .option("--method <name>", "Share only the specified method (by name)")
  .description("Share a method package on social media")
  .exitOverride()
  .action(async (address: string | undefined, opts: { local?: string; method?: string }) => {
    if (address && opts.local) {
      printLogo();
      p.intro("mthds share");
      p.log.error("Cannot use both an address and --local at the same time.");
      p.outro("");
      process.exit(1);
    }
    if (!address && !opts.local) {
      printLogo();
      p.intro("mthds share");
      p.log.error("Provide an address (org/repo) or use --local <path>.");
      p.outro("");
      process.exit(1);
    }
    await shareMethod({ address, dir: opts.local, method: opts.method });
  });

// ── mthds config set|get|list ──────────────────────────────────────
const config = program.command("config").description("Manage configuration").exitOverride();

config
  .command("set")
  .argument(
    "<key>",
    "Config key (runner, base-url, api-key, telemetry, auto-upgrade, update-check)",
  )
  .argument("<value>", "Value to set")
  .description("Set a config value")
  .exitOverride()
  .action(async (key: string, value: string) => {
    await configSet(key, value);
  });

config
  .command("get")
  .argument(
    "<key>",
    "Config key (runner, base-url, api-key, telemetry, auto-upgrade, update-check)",
  )
  .description("Get a config value")
  .exitOverride()
  .action(async (key: string) => {
    await configGet(key);
  });

config
  .command("list")
  .description("List all config values")
  .exitOverride()
  .action(async () => {
    await configList();
  });

// ── mthds runner setup|set-default|status ────────────────────────────
const runnerCmd = program.command("runner").description("Runner management").exitOverride();

runnerCmd
  .command("setup")
  .argument("<name>", `Runner name (${RUNNER_NAMES.join(", ")})`)
  .description(`Initialize a runner (${RUNNER_NAMES.join(", ")})`)
  .exitOverride()
  .action(async (name: string) => {
    await setupRunner(name);
  });

runnerCmd
  .command("set-default")
  .argument("<name>", `Runner name (${RUNNER_NAMES.join(", ")})`)
  .description(`Set the default runner (${RUNNER_NAMES.join(", ")})`)
  .exitOverride()
  .action(async (name: string) => {
    await setDefaultRunner(name);
  });

runnerCmd
  .command("status")
  .description("Show runner configuration and status")
  .exitOverride()
  .action(async () => {
    await runnerStatus();
  });

// ── mthds files [path] ──────────────────────────────────────────────
// The method tree of a directory or a .mthds file: what will travel with the method.
program
  .command("files")
  .description(
    "List the method tree of a directory or a .mthds file: each file with its size, and the tree digest",
  )
  .argument("[path]", "Method directory or .mthds file (defaults to the current directory)", ".")
  .addOption(
    new Option("--format <format>", "Output format").choices(["text", "json"]).default("text"),
  )
  .exitOverride()
  .action(async (path: string, options: { format?: string }) => {
    await listFiles(path, options);
  });

// ── mthds readings [path] ───────────────────────────────────────────
// A method's default readings, as JSON: what each step, input and value reads as, with its source.
program
  .command("readings")
  .description(
    "Print a method's default readings as JSON: each step's stage, task, focus and stakes, each input's role, each value's standing and the subject's thread",
  )
  .argument("[path]", "Method directory or .mthds file (defaults to the current directory)", ".")
  .option(
    "--main-pipe <ref>",
    "The pipe to read as the main pipe (defaults to the manifest's main_pipe, resolved through its exports as a run resolves it, else, with no manifest, the one main_pipe the bundles declare)",
  )
  .exitOverride()
  .action(async (path: string, options: { mainPipe?: string }) => {
    await printReadings(path, options);
  });

// ── mthds telemetry status|enable|disable|reset-id ──────────────────
// The usage-statistics command group, shared by every Pipelex and MTHDS tool on the machine
// through ~/.mthds/usage-stats/. Its own commands send nothing and never print the notice.
const telemetry = program
  .command("telemetry")
  .description("Manage the anonymous usage statistics of every Pipelex and MTHDS tool")
  .exitOverride();

telemetry
  .command("status")
  .description("Show whether usage statistics are on, and what keeps them off")
  .addOption(
    new Option("--format <format>", "Output format").choices(["text", "json"]).default("text"),
  )
  .exitOverride()
  .action((options: { format?: string }) => {
    telemetryStatus(options);
  });

telemetry
  .command("enable")
  .description("Turn usage statistics back on for this machine")
  .exitOverride()
  .action(telemetryEnable);

telemetry
  .command("disable")
  .description("Turn usage statistics off for this machine, for every tool")
  .exitOverride()
  .action(telemetryDisable);

telemetry
  .command("reset-id")
  .description("Replace the anonymous installation identifier and drop queued events")
  .exitOverride()
  .action(telemetryResetId);

// ── mthds package <subcommand> ──────────────────────────────────────
const packageCmd = program
  .command("package")
  .description("Package management")
  .option("-C, --package-dir <path>", "Package directory (defaults to current directory)")
  .exitOverride();

packageCmd
  .command("init")
  .description("Initialize a METHODS.toml manifest")
  .exitOverride()
  .action(async (_opts: Record<string, unknown>, cmd: Cmd) => {
    await packageInit({ directory: getPackageDir(cmd) });
  });

packageCmd
  .command("list")
  .description("Display the package manifest")
  .exitOverride()
  .action((_opts: Record<string, unknown>, cmd: Cmd) => {
    packageList({ directory: getPackageDir(cmd) });
  });

packageCmd
  .command("validate")
  .description("Validate the METHODS.toml manifest")
  .exitOverride()
  .action(async (_opts: Record<string, unknown>, cmd: Cmd) => {
    await packageValidate({ directory: getPackageDir(cmd) });
  });

// Default: show banner
program.action(() => {
  showBanner();
});

// One `command_completed` per command, once every command is registered (src/usage-stats/).
const usageStats = installUsageStats(program, {
  surface: "mthds",
  toolVersion: pkg.version,
  printsNotice: true,
  silentGroups: ["telemetry"],
});

program.parseAsync(process.argv).catch((err: unknown) => {
  if (err instanceof CommanderError) {
    // --version: print version and exit
    if (err.code === "commander.version") {
      usageStats.silence();
      console.log(pkg.version);
      process.exit(0);
    }

    // --help: show banner and exit, unless the path names a subcommand that does not
    // exist, which Commander would otherwise answer with the help as if it did.
    const unknownSubcommand =
      err.exitCode === 0 ? findUnknownSubcommand(program, process.argv.slice(2)) : undefined;
    if (err.exitCode === 0 && unknownSubcommand === undefined) {
      usageStats.silence();
      showBanner();
      process.exit(0);
    }

    // A command line Commander refused is the caller's to fix.
    noteErrorDomain("input");

    printLogo();
    p.intro("mthds");

    const message =
      unknownSubcommand !== undefined
        ? `unknown command '${unknownSubcommand}'`
        : err.message.replace(/^error: /, "").replace(/^Error: /, "");

    p.log.error(message);
    p.log.info("Run mthds --help to see usage.");

    p.outro("");
    process.exit(1);
  }

  printLogo();
  p.intro("mthds");
  p.log.error(formatCliError(err));
  p.outro("");
  process.exit(1);
});
