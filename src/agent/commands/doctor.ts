/**
 * mthds-agent doctor — check binary dependencies, configuration, and overall health.
 */

import { execFileSync } from "node:child_process";
import { agentSuccess } from "../output.js";
import { BINARY_RECOVERY, buildInstallCommand } from "../binaries.js";
import type { BinaryRecoveryInfo } from "../binaries.js";
import { checkBinaryVersion } from "../../installer/runtime/version-check.js";
import { listConfig } from "../../config/config.js";
import { shownConfigValue } from "../../config/secrets.js";
import { assessCodexVersion } from "../codex-version.js";
import { inspectCodexConfig } from "./codex-config.js";
import type { CodexConfigInspection } from "./codex-config.js";
import { inspectLegacyCodexHook } from "./codex.js";
import type { LegacyHookInspection } from "./codex.js";

// ── Output format ───────────────────────────────────────────────────

export const OutputFormat = {
  MARKDOWN: "markdown",
  JSON: "json",
} as const;
export type OutputFormat = (typeof OutputFormat)[keyof typeof OutputFormat];

// ── Types ───────────────────────────────────────────────────────────

interface DependencyCheck {
  binary: string;
  installed: boolean;
  version: string | null;
  version_ok: boolean;
  version_constraint: string;
  path: string | null;
  install_command: string;
  install_url: string;
}

interface ConfigEntry {
  key: string;
  value: string;
  /** Present when the value shown is not the value set, as in `config list`. */
  masked?: true;
  source: string;
}

interface Issue {
  severity: "error" | "warning";
  message: string;
  recovery?: BinaryRecoveryInfo;
}

// ── Helpers ─────────────────────────────────────────────────────────

function getBinaryPath(bin: string): string | null {
  try {
    const cmd = process.platform === "win32" ? "where" : "which";
    return execFileSync(cmd, [bin], { stdio: "pipe" }).toString().trim();
  } catch {
    return null;
  }
}

// ── Markdown formatter ──────────────────────────────────────────────

/** Escape pipe characters so they don't break markdown table cells. */
function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|");
}

function formatDoctorMarkdown(
  healthy: boolean,
  dependencies: DependencyCheck[],
  config: ConfigEntry[],
  issues: Issue[],
  codex: CodexConfigInspection,
  legacyHook: LegacyHookInspection,
): string {
  const lines: string[] = [];

  lines.push(`# Doctor Report`);
  lines.push("");
  lines.push(`**Status:** ${healthy ? "healthy" : "unhealthy"}`);
  lines.push("");

  // Dependencies
  lines.push("## Dependencies");
  lines.push("");
  lines.push("| Binary | Version | Status | Path |");
  lines.push("| ------ | ------- | ------ | ---- |");
  for (const dep of dependencies) {
    const version = dep.version ?? "—";
    const status = !dep.installed
      ? "missing"
      : dep.version_ok
        ? "ok"
        : dep.version === null
          ? "unparseable"
          : "outdated";
    const path = dep.path ?? "—";
    lines.push(
      `| ${escapeCell(dep.binary)} | ${escapeCell(version)} | ${status} | ${escapeCell(path)} |`,
    );
  }
  lines.push("");

  // Configuration
  lines.push("## Configuration");
  lines.push("");
  lines.push("| Key | Value | Source |");
  lines.push("| --- | ----- | ------ |");
  for (const entry of config) {
    lines.push(
      `| ${escapeCell(entry.key)} | ${escapeCell(entry.value)} | ${escapeCell(entry.source)} |`,
    );
  }
  lines.push("");

  // Codex
  lines.push("## Codex");
  lines.push("");
  if (!codex.exists) {
    lines.push(
      `- No ~/.codex/config.toml found. Run \`mthds-agent codex apply-config\` to create one.`,
    );
  } else if (codex.parse_error) {
    lines.push(`- [ERROR] Could not parse ${codex.config_file}: ${codex.parse_error}`);
  } else {
    if (codex.needs_changes.length > 0) {
      const keys = codex.needs_changes
        .map((change) => `[${change.table}] ${change.key} = ${change.value}`)
        .join(", ");
      lines.push(
        `- [WARN] Required config not set (${keys}). Run \`mthds-agent codex apply-config\`.`,
      );
    } else {
      lines.push(`- Required config: ok`);
    }
    for (const conflict of codex.conflicts) {
      lines.push(
        `- [ERROR] [${conflict.table}] ${conflict.key} = ${conflict.current} conflicts with the mthds plugin (needs ${conflict.required}). Fix it by hand.`,
      );
    }
    for (const warning of codex.warnings) {
      lines.push(`- [WARN] ${warning.message}`);
    }
  }
  if (legacyHook.parse_error) {
    lines.push(`- [WARN] Could not read ${legacyHook.hooks_file}: ${legacyHook.parse_error}`);
  } else if (legacyHook.has_legacy_entry) {
    lines.push(
      `- [WARN] Obsolete mthds hook entry in ${legacyHook.hooks_file}. Run \`mthds-agent codex apply-config\` to remove it — the hook now ships with the plugin.`,
    );
  }
  lines.push("");

  // Issues
  if (issues.length > 0) {
    lines.push("## Issues");
    lines.push("");
    for (const issue of issues) {
      const icon = issue.severity === "error" ? "[ERROR]" : "[WARN]";
      lines.push(`- ${icon} ${issue.message}`);
      if (issue.recovery) {
        lines.push(`  - Install: \`${buildInstallCommand(issue.recovery)}\``);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

// ── Main ────────────────────────────────────────────────────────────

export async function agentDoctor(format: OutputFormat = OutputFormat.MARKDOWN): Promise<void> {
  const dependencies: DependencyCheck[] = [];
  const issues: Issue[] = [];

  // Config checks (parsed first so runner value is available during binary loop)
  const configEntries: ConfigEntry[] = [];
  const rawConfig = listConfig();
  let runnerValue: string | undefined;
  let apiKeyConfigured = false;
  let baseUrlIsDefault = false;

  for (const entry of rawConfig) {
    // The API key is reported as set or not, never shown even masked; every other value is shown
    // as `config list` shows it, so a base URL's credentials never reach the report.
    if (entry.cliKey === "api-key") {
      configEntries.push({
        key: entry.cliKey,
        value: entry.value ? "configured" : "not set",
        source: entry.source,
      });
    } else {
      const shown = shownConfigValue(entry.key, entry.value);
      configEntries.push({
        key: entry.cliKey,
        value: shown.value,
        ...(shown.masked ? { masked: true as const } : {}),
        source: entry.source,
      });
    }

    if (entry.cliKey === "runner") runnerValue = entry.value;
    if (entry.cliKey === "api-key" && entry.value) apiKeyConfigured = true;
    if (entry.cliKey === "base-url" && entry.source === "default") baseUrlIsDefault = true;
  }

  // Check each known binary
  for (const recovery of Object.values(BINARY_RECOVERY)) {
    const check = checkBinaryVersion(recovery);
    const installed = check.status !== "missing";

    dependencies.push({
      binary: recovery.binary,
      installed,
      version: check.installed_version,
      version_ok: check.status === "ok",
      version_constraint: recovery.version_constraint,
      path: installed ? getBinaryPath(recovery.binary) : null,
      install_command: buildInstallCommand(recovery),
      install_url: recovery.install_url,
    });

    if (check.status === "missing") {
      // Skip generic warning for pipelex-agent when runner=pipelex;
      // the runner-specific block below will emit a more specific error.
      if (runnerValue === "pipelex" && recovery.binary === "pipelex-agent") {
        continue;
      }
      issues.push({
        severity: "warning",
        message: `${recovery.binary} is not installed.`,
        recovery,
      });
    } else if (check.status === "outdated") {
      issues.push({
        severity: "error",
        message: `${recovery.binary} is outdated (${check.installed_version}, needs ${recovery.version_constraint}).`,
        recovery,
      });
    } else if (check.status === "unparseable") {
      issues.push({
        severity: "warning",
        message: `Could not parse version for ${recovery.binary}.`,
        recovery,
      });
    }
  }

  // Runner-specific warnings
  if (runnerValue === "api" && !apiKeyConfigured) {
    issues.push({
      severity: "warning",
      message: "Runner is set to 'api' but no API key is configured.",
    });
  }
  // The API runner refuses a key with no base URL set rather than send it to the default.
  if (runnerValue === "api" && apiKeyConfigured && baseUrlIsDefault) {
    issues.push({
      severity: "error",
      message:
        "Runner is set to 'api' and an API key is configured, but no base-url is set: the API " +
        "runner refuses to send the key to the default. Set the base URL of the runner the key " +
        "belongs to: `mthds config set base-url https://api.pipelex.com`, or " +
        "`mthds config set base-url http://localhost:8081` for a local runner.",
    });
  }

  if (runnerValue === "pipelex") {
    const pipelexDep = dependencies.find((dep) => dep.binary === "pipelex-agent");
    if (pipelexDep && !pipelexDep.installed) {
      issues.push({
        severity: "error",
        message: "Runner is set to 'pipelex' but pipelex-agent is not installed.",
        recovery: BINARY_RECOVERY["pipelex-agent"],
      });
    }
  }

  // Codex config + hooks (read-only inspection — doctor never writes).
  const codex = inspectCodexConfig();
  if (codex.needs_changes.length > 0) {
    const keys = codex.needs_changes
      .map((change) => `[${change.table}] ${change.key} = ${change.value}`)
      .join(", ");
    issues.push({
      severity: "warning",
      message: `Codex config missing required keys (${keys}) in ${codex.config_file}. Run \`mthds-agent codex apply-config\`.`,
    });
  }
  for (const conflict of codex.conflicts) {
    issues.push({
      severity: "error",
      message: `Codex config conflict: [${conflict.table}] ${conflict.key} = ${conflict.current} (the mthds plugin needs ${conflict.required}). Fix it by hand in ${codex.config_file}.`,
    });
  }
  for (const warning of codex.warnings) {
    issues.push({ severity: "warning", message: `Codex: ${warning.message}` });
  }
  // Best-effort minimum-Codex-version check (silent when codex is not on
  // PATH). Below 0.131 plugin-bundled hooks cannot load at all → error;
  // below the tested floor but hooks-capable → warning.
  const versionFinding = assessCodexVersion();
  if (versionFinding) {
    issues.push({ severity: versionFinding.severity, message: `Codex: ${versionFinding.message}` });
  }
  if (codex.parse_error) {
    issues.push({
      severity: "error",
      message: `Codex config parse error in ${codex.config_file}: ${codex.parse_error}`,
    });
  }

  const legacyHook = inspectLegacyCodexHook();
  if (legacyHook.has_legacy_entry) {
    issues.push({
      severity: "warning",
      message: `Obsolete mthds hook entry in ${legacyHook.hooks_file}. Run \`mthds-agent codex apply-config\` to remove it — the hook now ships with the plugin.`,
    });
  }
  if (legacyHook.parse_error) {
    issues.push({
      severity: "warning",
      message: `Could not read ${legacyHook.hooks_file} to check for an obsolete mthds hook entry: ${legacyHook.parse_error}`,
    });
  }

  const hasErrors = issues.some((issue) => issue.severity === "error");
  const healthy = !hasErrors;

  if (format === OutputFormat.JSON) {
    agentSuccess({
      healthy,
      dependencies,
      config: configEntries,
      issues,
      codex,
      legacy_hook: legacyHook,
    });
  } else {
    process.stdout.write(
      formatDoctorMarkdown(healthy, dependencies, configEntries, issues, codex, legacyHook),
    );
  }
}
