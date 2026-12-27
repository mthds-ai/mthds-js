import { join, delimiter } from "node:path";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import * as p from "@clack/prompts";
import chalk from "chalk";
import { isPipelexInstalled } from "../../installer/runtime/check.js";
import { ensureRuntime } from "../../installer/runtime/installer.js";
import { shutdown } from "../../installer/telemetry/posthog.js";
import { printLogo } from "./index.js";
import { formatCliError, formatItemLines, verdictSummary } from "./error-output.js";
import { isApiRunner } from "./utils.js";
import { warnWithheldFiles } from "./withheld-files.js";
import { parseAddress } from "../../installer/resolver/address.js";
import { resolveFromGitHub } from "../../installer/resolver/github.js";
import { resolveFromLocal } from "../../installer/resolver/local.js";
import { describeUnusableMethod } from "../../installer/resolver/skipped.js";
import { runInstallFlow } from "../../installer/methods/install-flow.js";
import type { InstallFlowResult } from "../../installer/methods/install-flow.js";
import { InstallLocation } from "../../installer/methods/types.js";
import { describeTreeFiles, resolvedMethodTree } from "../../installer/methods/method-files.js";
import { createRunner } from "../../runners/registry.js";
import { screenMethodTree } from "../../runners/tree-screening.js";
import type { ParsedAddress, ResolvedRepo } from "../../package/manifest/types.js";
import type { Runner, RunnerType } from "../../runners/types.js";

function getShellRcFile(): string {
  const shell = process.env.SHELL ?? "";
  if (shell.endsWith("/zsh")) return "~/.zshrc";
  if (shell.endsWith("/bash")) return "~/.bashrc";
  if (shell.endsWith("/fish")) return "~/.config/fish/config.fish";
  return "your shell profile";
}

export async function installMethod(options: {
  address?: string;
  dir?: string;
  method?: string;
  runner?: RunnerType;
}): Promise<void> {
  printLogo();
  p.intro("mthds install");

  const { address, dir, method: methodFilter } = options;

  // Step 0: Resolve repo (multiple methods)
  const s = p.spinner();
  s.start("Resolving methods...");
  let resolved: ResolvedRepo;

  // Derive org/repo for telemetry
  let orgRepo: string | undefined;

  if (dir) {
    s.message(`Resolving methods from ${dir}...`);
    try {
      resolved = await resolveFromLocal(dir);
    } catch (err) {
      s.stop("Failed to resolve local methods.");
      p.log.error((err as Error).message);
      p.outro("");
      process.exit(1);
    }
    s.stop(`Scanned methods/ folder in ${dir}`);

    // Derive org/repo from first method's package.address (strip github.com/ prefix)
    if (resolved.methods.length > 0) {
      const addr = resolved.methods[0]!.manifest.package.address;
      orgRepo = addr.replace(/^github\.com\//, "");
    }
  } else if (address) {
    let parsed: ParsedAddress;
    try {
      parsed = parseAddress(address);
    } catch (err) {
      s.stop("");
      p.log.error((err as Error).message);
      p.outro("");
      process.exit(1);
    }

    s.message(
      `Resolving methods from ${parsed.org}/${parsed.repo}${parsed.subpath ? `/${parsed.subpath}` : ""}...`,
    );
    try {
      resolved = await resolveFromGitHub(parsed);
    } catch (err) {
      s.stop("Failed to resolve methods.");
      p.log.error((err as Error).message);
      p.outro("");
      process.exit(1);
    }
    s.stop(`Scanned methods/ folder in ${parsed.org}/${parsed.repo}`);
    orgRepo = `${parsed.org}/${parsed.repo}`;
  } else {
    s.stop("");
    p.log.error("Provide an address (org/repo) or use --dir <path>.");
    p.outro("");
    process.exit(1);
  }

  // Filter by --method if provided
  if (methodFilter) {
    const match = resolved.methods.find((method) => method.name === methodFilter);
    if (!match) {
      p.log.error(describeUnusableMethod(resolved, methodFilter));
      p.outro("");
      process.exit(1);
    }
    resolved = { ...resolved, methods: [match] };
  }

  // Step 1: Display summary
  const validCount = resolved.methods.length;
  const skippedCount = resolved.skipped.length;
  const totalCount = validCount + skippedCount;

  p.log.info(
    [
      `${chalk.bold("Methods found:")} ${totalCount} total, ${chalk.green(`${validCount} valid`)}, ${skippedCount > 0 ? chalk.yellow(`${skippedCount} skipped`) : `${skippedCount} skipped`}`,
    ].join("\n"),
  );

  // Show valid methods
  for (const method of resolved.methods) {
    const pkg = method.manifest.package;
    p.log.success(
      [
        `${chalk.bold(method.name)} — ${pkg.display_name ?? pkg.address} v${pkg.version}`,
        `  ${pkg.description}`,
        `  ${describeTreeFiles(method)}`,
      ].join("\n"),
    );
  }

  // Show skipped methods with errors
  for (const skip of resolved.skipped) {
    const errList = skip.errors.map((errMsg) => `    - ${errMsg}`).join("\n");
    p.log.warning(`${chalk.bold(skip.dirName)} — skipped:\n${errList}`);
  }

  // If no valid methods, exit
  if (validCount === 0) {
    p.log.error("No valid methods to install.");
    p.outro("");
    process.exit(1);
  }

  // Step 1b: Ensure runner is configured
  let runner: Runner | null = null;
  const healthSpinner = p.spinner();
  try {
    healthSpinner.start("Checking runner health...");
    runner = createRunner("mthds-cli", options.runner);
    await runner.health();
    const ver = await runner.version().catch(() => null);
    const versionStr = ver ? `${ver.implementation} ${ver.implementation_version}` : "unknown";
    healthSpinner.stop(`Runner ${chalk.bold(runner.type)} is healthy (${versionStr})`);
  } catch (err) {
    // The reason's first line only: a runner's error can carry a whole tool output, such as
    // pipelex doctor's. The API client's own refusals never quote the API key.
    healthSpinner.stop("Runner not available.");
    const reason = (err instanceof Error ? err.message : String(err)).split("\n", 1)[0];
    p.log.warning(
      `Runner not available — skipping pipe validation: ${reason}\n` +
        `  Set up a runner with: ${chalk.cyan("npx mthds runner setup pipelex")}`,
    );
    runner = null;
  }

  // Step 1c: Validate each method with the runner. The protocol validate parses
  // and dry-runs the method's tree, its manifest and its bundles, so every pipe in
  // the method is covered in one call.
  if (runner) {
    const valSpinner = p.spinner();
    let allValid = true;
    for (const method of resolved.methods) {
      if (!method.files.some((file) => file.path.endsWith(".mthds"))) {
        continue; // No bundle to validate
      }

      try {
        // The whole tree the install writes, so a pipe's Python or a template's files are
        // validated with the bundles that name them, but for its secret files, which an API
        // runner is never sent and the install still writes on this machine.
        let tree = resolvedMethodTree(method);
        if (isApiRunner(runner)) {
          const screened = await screenMethodTree(tree, `The method ${method.name}`);
          warnWithheldFiles(screened.withheld);
          tree = screened.tree;
        }
        valSpinner.start(`Validating ${method.name}...`);
        const report = await runner.validate({ tree });
        if (report.is_valid === false) {
          // A produced "invalid" verdict (the 200 InvalidReport arm) — surface the
          // per-error diagnostics, not just the summary, so failures are debuggable.
          valSpinner.stop(`Validation failed: ${method.name}`);
          p.log.error(`${method.name}: ${verdictSummary(report.message)}`);
          for (const item of report.errors) {
            p.log.error(formatItemLines(item, "  ").join("\n"));
          }
          allValid = false;
          continue;
        }
        valSpinner.stop(`Validated ${method.name}`);
      } catch (err) {
        // A no-verdict condition (a local CLI runner raising, or a transport fault).
        valSpinner.stop(`Validation failed: ${method.name}`);
        p.log.error(`${method.name}: ${formatCliError(err)}`);
        allValid = false;
      }
    }
    if (!allValid) {
      p.log.error("One or more methods failed validation. Aborting install.");
      p.outro("");
      process.exit(1);
    }
  }

  // Step 2: Install location (project-local or global)
  const projectDir = join(process.cwd(), ".mthds", "methods");
  const globalDir = join(homedir(), ".mthds", "methods");

  const selectedLocation = await p.select<InstallLocation>({
    message: "Where do you want to install these methods?",
    options: [
      {
        value: InstallLocation.Local,
        label: "Project",
        hint: projectDir,
      },
      {
        value: InstallLocation.Global,
        label: "Global",
        hint: globalDir,
      },
    ],
  });

  if (p.isCancel(selectedLocation)) {
    p.cancel("Installation cancelled.");
    process.exit(0);
  }

  // Step 3: Write methods (shared flow handles target dir + telemetry + writes + shims)
  const installSpinner = p.spinner();
  installSpinner.start(
    validCount === 1
      ? `Installing "${resolved.methods[0]!.name}"...`
      : `Installing ${validCount} methods...`,
  );
  let result: InstallFlowResult;
  try {
    result = runInstallFlow({ resolved, location: selectedLocation, orgRepo });
  } catch (err) {
    installSpinner.stop("Installation failed.");
    p.log.error((err as Error).message);
    p.outro("");
    process.exit(1);
  }
  installSpinner.stop(`Installed to ${result.targetDir}`);

  for (const method of resolved.methods) {
    p.log.success(`${method.name} (${describeTreeFiles(method)})`);
  }

  // PATH advisory for CLI shims
  if (existsSync(result.shimDir) && !process.env.PATH?.split(delimiter).includes(result.shimDir)) {
    const rcFile = getShellRcFile();
    p.log.warning(
      `Add ${result.shimDir} to your PATH to use methods as CLI commands:\n` +
        `  echo 'export PATH="${result.shimDir}:$PATH"' >> ${rcFile} && source ${rcFile}`,
    );
  }

  // Step 4: Optional pipelex runner install (only if not already available)
  if (!isPipelexInstalled()) {
    const wantsRunner = await p.confirm({
      message: "Do you want to install the pipelex runner? (https://github.com/Pipelex/pipelex)",
      initialValue: false,
    });

    if (p.isCancel(wantsRunner)) {
      p.cancel("Installation cancelled.");
      process.exit(0);
    }

    if (wantsRunner) {
      await ensureRuntime();
      p.log.success("pipelex installed.");
    }
  }

  p.outro("Done");
  await shutdown();
}
