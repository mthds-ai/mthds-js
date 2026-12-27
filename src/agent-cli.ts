#!/usr/bin/env node

/**
 * mthds-agent — machine-oriented CLI for AI agents.
 *
 * Native commands output structured JSON. Runner-aware commands
 * route through the configured runner (API = JSON, pipelex = passthrough).
 *
 * Runner dispatch:
 *   --runner=pipelex (default): all runner-aware commands are forwarded
 *     verbatim to pipelex-agent as passthrough.
 *   --runner=api: runner-aware commands are registered with full arg parsing
 *     and call the Pipelex API.
 */

import { Command, CommanderError, Option } from "commander";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import {
  agentError,
  agentProblem,
  agentSuccess,
  agentErrorOf,
  unexpectedProblem,
} from "./agent/output.js";
import { registerApiRunnerCommands } from "./agent/commands/api-commands.js";
import { registerPipelexRunnerCommands } from "./agent/commands/pipelex-commands.js";
import { registerPlxtCommands } from "./agent/commands/plxt.js";
import { agentDoctor, OutputFormat } from "./agent/commands/doctor.js";
import { agentUpdateCheck } from "./agent/commands/update-check.js";
import { agentUpgrade } from "./agent/commands/upgrade.js";
import { agentBootstrap } from "./agent/commands/bootstrap.js";
import { agentCodexHook } from "./agent/commands/codex-hook.js";
import { agentCodexApplyConfig } from "./agent/commands/codex-config.js";
import {
  agentConfigGet,
  agentConfigList,
  agentConfigSet,
  agentRunnerSetupApi,
} from "./agent/commands/config.js";
import { agentInstall } from "./agent/commands/install.js";
import { agentPublish } from "./agent/commands/publish.js";
import { agentShare } from "./agent/commands/share.js";
import { toolInstallProblem } from "./agent/problems.js";
import { checkBinaryVersion } from "./installer/runtime/version-check.js";
import { uvToolInstallSync } from "./installer/runtime/installer.js";
import { BINARY_RECOVERY, buildInstallCommand } from "./agent/binaries.js";
import {
  agentPackageInit,
  agentPackageList,
  agentPackageValidate,
} from "./agent/commands/package.js";
import { findUnknownSubcommand } from "./cli/commands/unknown-subcommand.js";
import { createRunner } from "./runners/registry.js";
import { Runners, RUNNER_NAMES } from "./runners/types.js";
import type { RunnerType, Runner } from "./runners/types.js";
import { installUsageStats } from "./usage-stats/session.js";
import type { Command as Cmd } from "commander";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version: string };

const LOG_LEVELS = ["debug", "verbose", "info", "warning", "error", "critical"] as const;

// ── Runner pre-detection ─────────────────────────────────────────────
// We need to know the runner type BEFORE parseAsync() to decide which
// commands to register. Pre-scan argv for --runner.

function resolveRunnerTypeFromArgv(): RunnerType {
  const argv = process.argv;
  let raw: string | undefined;
  for (let idx = 0; idx < argv.length; idx++) {
    if (argv[idx] === "--runner" && argv[idx + 1]) {
      raw = argv[idx + 1];
      break;
    }
    const eqMatch = argv[idx]?.match(/^--runner=(.+)$/);
    if (eqMatch) {
      raw = eqMatch[1];
      break;
    }
  }
  if (!raw) {
    // Fall back to config default
    try {
      const configModule = require("./config/config.js") as {
        loadConfig: () => { runner?: string };
      };
      const cfg = configModule.loadConfig();
      if (cfg.runner) raw = cfg.runner;
    } catch {
      // Config not available — default to pipelex
    }
  }
  if (!raw) return Runners.PIPELEX;
  if (RUNNER_NAMES.includes(raw as RunnerType)) return raw as RunnerType;
  agentError(
    agentProblem(
      "client.argument_invalid",
      { argument: "--runner", reason: "unknown_value" },
      `Unknown runner: "${raw}". Valid values: ${RUNNER_NAMES.join(", ")}`,
    ),
  );
}

const activeRunnerType = resolveRunnerTypeFromArgv();
const isApiRunner = activeRunnerType === Runners.API;

function collectPath(val: string, prev: string[]): string[] {
  return [...prev, resolve(val)];
}

function collectPlatform(val: string, prev: string[]): string[] {
  return [...prev, val];
}

function getAutoInstall(cmd: Cmd): boolean {
  return (cmd.optsWithGlobals().autoInstall as boolean) ?? false;
}

const ERROR_FORMAT_FLAGS = "--error-format <format>";
const ERROR_FORMAT_HELP = "Error output format on stderr: markdown (default) or json";

/**
 * Accept `--error-format` on every command, as the CLI I/O contract requires of a CLI that runs a
 * method: on the program, before the command, and on each command that does not declare it
 * itself. The error stream reads its value from the command line (`resolveErrorFormat`), so the
 * option is declared for Commander to accept it, wherever it stands.
 */
function acceptErrorFormatEverywhere(command: Cmd): void {
  for (const sub of command.commands) {
    if (!sub.options.some((option) => option.long === "--error-format")) {
      sub.option(ERROR_FORMAT_FLAGS, ERROR_FORMAT_HELP);
    }
    acceptErrorFormatEverywhere(sub);
  }
}

/**
 * The command-line token a Commander refusal names, such as `--foo` in "unknown option '--foo'",
 * without the placeholder of an option's declaration: `--format <fmt>` reads `--format`.
 */
function refusedToken(message: string): string {
  const quoted = /'([^']+)'/.exec(message)?.[1];
  return quoted?.split(" ")[0] || "command_line";
}

/** A Commander refusal's code as a reason: `commander.unknownOption` reads `unknown_option`. */
function refusalReason(code: string): string {
  const name = code.replace(/^commander\./, "");
  return name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`) || "invalid";
}

const program = new Command();

program
  .name("mthds-agent")
  .version(`mthds-agent ${pkg.version}`, "-V, --version")
  .description("Machine-oriented CLI for AI agents")
  .option(
    "-L, --library-dir <dir>",
    "Additional library directory (can be repeated)",
    collectPath,
    [] as string[],
  )
  .option("--log-level <level>", `Log level (${LOG_LEVELS.join(", ")})`)
  .option("--auto-install", "Automatically install missing binaries before running")
  .option("--runner <type>", "Runner to use (api, pipelex)")
  .option(ERROR_FORMAT_FLAGS, ERROR_FORMAT_HELP)
  .enablePositionalOptions()
  .exitOverride()
  .configureOutput({
    writeErr: () => {},
  });

// ── Native commands (always registered) ──────────────────────────────

// ── mthds-agent install [address] ────────────────────────────────────

program
  .command("install")
  .argument("[address]", "GitHub repo (org/repo or https://github.com/org/repo)")
  .option("--local <path>", "Install from a local directory")
  .option("--location <loc>", "Install location: local or global (required)")
  .option("--method <name>", "Install only the specified method (by name)")
  .option("--no-runner", "Skip Pipelex runner install")
  .description("Install a method package (non-interactive)")
  .exitOverride()
  .action(
    async (
      address: string | undefined,
      opts: {
        local?: string;
        location?: string;
        method?: string;
        runner?: boolean;
      },
    ) => {
      await agentInstall(address, { ...opts, noRunner: opts.runner === false });
    },
  );

// ── mthds-agent publish [address] ────────────────────────────────────

program
  .command("publish")
  .argument("[address]", "GitHub repo (org/repo or https://github.com/org/repo)")
  .option("--local <path>", "Publish from a local directory")
  .option("--method <name>", "Publish only the specified method (by name)")
  .description("Publish a method package to mthds.sh through its registry route (no install)")
  .exitOverride()
  .action(
    async (
      address: string | undefined,
      opts: {
        local?: string;
        method?: string;
      },
    ) => {
      await agentPublish(address, opts);
    },
  );

// ── mthds-agent share [address] ──────────────────────────────────────

program
  .command("share")
  .argument("[address]", "GitHub repo (org/repo or https://github.com/org/repo)")
  .option("--local <path>", "Share from a local directory")
  .option("--method <name>", "Share only the specified method (by name)")
  .option(
    "--platform <name>",
    "Platform to share on (x, reddit, linkedin). Can be repeated.",
    collectPlatform,
    [] as string[],
  )
  .description("Get social media share URLs for a method package")
  .exitOverride()
  .action(
    async (
      address: string | undefined,
      opts: {
        local?: string;
        method?: string;
        platform?: string[];
      },
    ) => {
      await agentShare(address, {
        ...opts,
        platform:
          opts.platform && opts.platform.length > 0
            ? (opts.platform as import("./cli/commands/share.js").SharePlatform[])
            : undefined,
      });
    },
  );

// ── mthds-agent config set|get|list ──────────────────────────────────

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
    await agentConfigSet(key, value);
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
    await agentConfigGet(key);
  });

config
  .command("list")
  .description("List all config values")
  .exitOverride()
  .action(async () => {
    await agentConfigList();
  });

// ── mthds-agent package init|list|validate ───────────────────────────

const packageCmd = program
  .command("package")
  .description("Manage method packages (METHODS.toml)")
  .exitOverride();

packageCmd
  .command("init")
  .requiredOption("--address <address>", "Package address (e.g. github.com/org/repo)")
  .requiredOption("--version <version>", "Package version (semver)")
  .requiredOption("--description <desc>", "Package description")
  .option("--authors <authors>", "Comma-separated list of authors")
  .option("--license <license>", "License identifier (e.g. MIT)")
  .option("--name <name>", "Method name")
  .option("--display-name <displayName>", "Display name (human-readable, max 128 chars)")
  .option(
    "--main-pipe <pipe>",
    "Main pipe as domain.code, listed under [exports]; a bare code is not listed",
  )
  .option("--force", "Overwrite existing METHODS.toml")
  .option("-C, --package-dir <path>", "Package directory (defaults to current directory)")
  .description("Initialize a new METHODS.toml")
  .exitOverride()
  .action(
    async (opts: {
      address: string;
      version: string;
      description: string;
      authors?: string;
      license?: string;
      name?: string;
      displayName?: string;
      mainPipe?: string;
      force?: boolean;
      packageDir?: string;
    }) => {
      await agentPackageInit({ ...opts, directory: opts.packageDir });
    },
  );

packageCmd
  .command("list")
  .option("-C, --package-dir <path>", "Package directory (defaults to current directory)")
  .description("List package manifest contents")
  .exitOverride()
  .action(async (opts: { packageDir?: string }) => {
    await agentPackageList({ directory: opts.packageDir });
  });

packageCmd
  .command("validate")
  .option("-C, --package-dir <path>", "Package directory (defaults to current directory)")
  .description("Validate METHODS.toml")
  .exitOverride()
  .action(async (opts: { packageDir?: string }) => {
    await agentPackageValidate({ directory: opts.packageDir });
  });

// ── mthds-agent runner setup <name> ──────────────────────────────────

const runnerCmd = program
  .command("runner")
  .description("Manage runner configuration")
  .exitOverride();

const runnerSetup = runnerCmd.command("setup").description("Set up a runner").exitOverride();

runnerSetup
  .command("pipelex")
  .description("Install the Pipelex runner")
  .exitOverride()
  .action(() => {
    const recovery = BINARY_RECOVERY["pipelex"];
    const check = checkBinaryVersion(recovery);

    if (check.status === "ok") {
      agentSuccess({
        success: true,
        already_installed: true,
        message: "pipelex is already installed and up to date",
      });
      return;
    }

    const action = check.status === "outdated" ? "upgrade" : "install";
    try {
      uvToolInstallSync(recovery.uv_package, recovery.version_constraint);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      agentError(
        toolInstallProblem(
          err,
          "pipelex",
          `Failed to ${action} pipelex: ${msg}. ${action === "upgrade" ? "Upgrade" : "Install"} manually: ${buildInstallCommand(recovery)}`,
        ),
        { recovery },
      );
    }

    const postCheck = checkBinaryVersion(recovery);
    if (postCheck.status !== "ok") {
      const detail =
        postCheck.status === "missing"
          ? "pipelex was installed but is not reachable in PATH."
          : `pipelex was ${action === "upgrade" ? "upgraded" : "installed"} but version check failed (status: ${postCheck.status}, installed: ${postCheck.installed_version}, needs: ${recovery.version_constraint}).`;
      const hint =
        postCheck.status === "missing"
          ? "Restart your shell or add the install directory to your PATH."
          : `${action === "upgrade" ? "Upgrade" : "Install"} manually: ${buildInstallCommand(recovery)}`;
      agentError(
        postCheck.status === "missing"
          ? agentProblem("client.tool_missing", { tool: "pipelex" }, `${detail} ${hint}`)
          : agentProblem(
              "client.tool_outdated",
              { tool: "pipelex", version: postCheck.installed_version ?? "unknown" },
              `${detail} ${hint}`,
            ),
        { recovery },
      );
    }
    agentSuccess({
      success: true,
      already_installed: action === "upgrade",
      message:
        action === "upgrade" ? "pipelex upgraded successfully" : "pipelex installed successfully",
      installed_version: postCheck.installed_version,
    });
  });

runnerSetup
  .command("api")
  .description("Set up the API runner")
  .requiredOption("--api-key <key>", "API key for the Pipelex API")
  .option(
    "--base-url <url>",
    "API base URL — host only, no version prefix (optional; when omitted, the base URL saved in ~/.mthds/config is kept, and with none saved the command refuses and saves nothing, since the key is never sent to the default http://localhost:8081; an MTHDS_BASE_URL in the shell does not count, as it is not saved)",
  )
  .exitOverride()
  .action(async (options: { apiKey: string; baseUrl?: string }) => {
    await agentRunnerSetupApi(options.apiKey, options.baseUrl);
  });

// ── mthds-agent plxt <cmd> [args...] ─────────────────────────────────

registerPlxtCommands(program, () => getAutoInstall(program));

// ── mthds-agent doctor ───────────────────────────────────────────────

program
  .command("doctor")
  .description("Check binary dependencies, configuration, and overall health")
  .addOption(
    new Option("--format <format>", "Output format")
      .choices(["markdown", "json"])
      .default("markdown"),
  )
  .exitOverride()
  .action(async (options: { format?: string }) => {
    const fmt = options.format === "json" ? OutputFormat.JSON : OutputFormat.MARKDOWN;
    await agentDoctor(fmt);
  });

// ── mthds-agent update-check ──────────────────────────────────────

program
  .command("update-check")
  .description("Check if binary dependencies need updating")
  .option("--force", "Ignore cache and snooze, re-check all binaries")
  .option("--snooze", "Snooze upgrade reminders for this version set")
  .exitOverride()
  .action(async (opts: { force?: boolean; snooze?: boolean }) => {
    await agentUpdateCheck(opts);
  });

// ── mthds-agent upgrade ───────────────────────────────────────────

program
  .command("upgrade")
  .description("Upgrade Python binary dependencies (pipelex, plxt)")
  .exitOverride()
  .action(async () => {
    await agentUpgrade();
  });

// ── mthds-agent bootstrap ─────────────────────────────────────────

program
  .command("bootstrap")
  .description("Bootstrap environment: install uv and all binary dependencies")
  .option("--dev", "Install from local source paths instead of PyPI (for CCC/worktree dev)")
  .exitOverride()
  .action(async (opts: { dev?: boolean }) => {
    await agentBootstrap({ dev: opts.dev });
  });

// ── mthds-agent codex ─────────────────────────────────────────────

const codex = program
  .command("codex")
  .description("Codex plugin helpers (hook runtime + setup)")
  .exitOverride();

codex
  .command("hook")
  .description("Codex PostToolUse(apply_patch) hook runtime — invoked by Codex, not directly")
  .exitOverride()
  .action(async () => {
    await agentCodexHook();
  });

codex
  .command("apply-config")
  .description(
    "Configure ~/.codex/ for the mthds plugin: enable sandbox network, drop any obsolete hook entry",
  )
  .option("--check", "Exit non-zero if anything would change (no writes)")
  .option("--dry-run", "Print proposed diff and exit without modifying the file")
  .exitOverride()
  .action(async (opts: { check?: boolean; dryRun?: boolean }) => {
    await agentCodexApplyConfig({ check: opts.check, dryRun: opts.dryRun });
  });

// ── Runner dispatch ──────────────────────────────────────────────────
// API runner: register per-command handlers with full arg parsing.
// Pipelex runner: register passthrough stubs that forward to pipelex-agent.

if (isApiRunner) {
  const getLibraryDirs = () => (program.optsWithGlobals().libraryDir ?? []) as string[];
  registerApiRunnerCommands(program, (): Runner => {
    const libraryDirs = getLibraryDirs();
    return createRunner("mthds-agent", Runners.API, libraryDirs.length ? libraryDirs : undefined);
  });
} else {
  registerPipelexRunnerCommands(program, () => getAutoInstall(program));
}

// ── Usage statistics ─────────────────────────────────────────────────
// One `command_completed` per command (src/usage-stats/). mthds-agent never prints or records the
// notice, whatever --format or --error-format say: its stderr is a machine contract (the
// usage-statistics contract, Notice). A pipelex-agent it runs applies its own rule.

// Default action — no command at all. An unknown command never reaches it: it is
// refused below, before Commander parses.
program.action(() => {
  agentError(
    agentProblem(
      "client.argument_invalid",
      { argument: "command", reason: "missing" },
      "No command specified. Run mthds-agent --help for usage.",
    ),
  );
});

acceptErrorFormatEverywhere(program);

const usageStats = installUsageStats(program, {
  surface: "mthds-agent",
  toolVersion: pkg.version,
  printsNotice: false,
});

// ── Unknown commands ─────────────────────────────────────────────────
// A path naming a command mthds-agent does not register on the active runner is
// refused by name, on both runners, whether it is run or asked for its help. Left
// to Commander, `--help` on it prints the root help and exits 0 as if the command
// existed, and a run of it fails as an unknown option or an excess argument, a
// message that names neither the command nor the fault.

const unknownCommand = findUnknownSubcommand(program, process.argv.slice(2));
if (unknownCommand !== undefined) {
  agentError(
    agentProblem(
      "client.argument_invalid",
      { argument: "command", reason: "unknown_command" },
      `Unknown command: ${unknownCommand}. Run mthds-agent --help for usage.`,
    ),
  );
}

// ── Parse ────────────────────────────────────────────────────────────

program.parseAsync(process.argv).catch((err: unknown) => {
  if (err instanceof CommanderError) {
    if (err.exitCode === 0) {
      // --help and --version send nothing.
      usageStats.silence();
      process.exit(0);
    }
    const message = err.message.replace(/^error: /, "").replace(/^Error: /, "");
    agentError(
      agentProblem(
        "client.argument_invalid",
        { argument: refusedToken(message), reason: refusalReason(err.code) },
        message,
      ),
    );
  }

  agentErrorOf(err, unexpectedProblem);
});
