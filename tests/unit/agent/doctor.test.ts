import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocks ────────────────────────────────────────────────────────────

vi.mock("node:child_process", () => ({
  execFileSync: vi.fn(),
}));

vi.mock("../../../src/installer/runtime/version-check.js", () => ({
  checkBinaryVersion: vi.fn(),
}));

vi.mock("../../../src/config/config.js", () => ({
  listConfig: vi.fn(() => []),
}));

// Doctor calls inspectCodexConfig + inspectLegacyCodexHook for the Codex
// section. The generic doctor tests pre-date that section and assume `issues`
// only contains binary/runner findings. Stub both to a clean state so those
// expectations hold; the codex-specific behavior is covered by
// codex-config.test.ts / codex.test.ts and the dedicated cases below.
vi.mock("../../../src/agent/commands/codex-config.js", () => ({
  inspectCodexConfig: vi.fn(() => ({
    config_file: "/tmp/.codex/config.toml",
    exists: true,
    needs_changes: [],
    conflicts: [],
    warnings: [],
  })),
}));

vi.mock("../../../src/agent/commands/codex.js", () => ({
  inspectLegacyCodexHook: vi.fn(() => ({
    hooks_file: "/tmp/.codex/hooks.json",
    exists: false,
    has_legacy_entry: false,
  })),
}));

// Best-effort Codex app version check — default to "recent enough / undetectable"
// so the generic tests stay version-agnostic; the dedicated cases below override.
// Only `assessCodexVersion` is stubbed: the real constants stay exported so the
// fixtures below can derive the floor instead of hardcoding it.
vi.mock("../../../src/agent/codex-version.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/agent/codex-version.js")>()),
  assessCodexVersion: vi.fn(() => null),
}));

// Capture what agentSuccess receives
let capturedResult: Record<string, unknown> | undefined;
vi.mock("../../../src/agent/output.js", () => ({
  agentSuccess: vi.fn((result: Record<string, unknown>) => {
    capturedResult = result;
  }),
}));

import { execFileSync } from "node:child_process";
import { checkBinaryVersion } from "../../../src/installer/runtime/version-check.js";
import { listConfig } from "../../../src/config/config.js";
import { agentDoctor, OutputFormat } from "../../../src/agent/commands/doctor.js";
import { BINARY_RECOVERY } from "../../../src/agent/binaries.js";
import { MIN_CODEX_VERSION } from "../../../src/agent/codex-version.js";

const PX_CONSTRAINT = BINARY_RECOVERY["pipelex"].version_constraint;

const mockedCheckBinaryVersion = vi.mocked(checkBinaryVersion);
const mockedExecFileSync = vi.mocked(execFileSync);
const mockedListConfig = vi.mocked(listConfig);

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

interface Issue {
  severity: string;
  message: string;
}

beforeEach(() => {
  vi.clearAllMocks();
  capturedResult = undefined;
});

describe("agentDoctor", () => {
  it("reports healthy with version_ok when all binaries satisfy constraints", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    // getBinaryPath uses execFileSync (which)
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    expect(capturedResult!.healthy).toBe(true);
    expect(capturedResult!.issues).toEqual([]);

    const deps = capturedResult!.dependencies as DependencyCheck[];
    for (const dep of deps) {
      expect(dep.version_ok).toBe(true);
      expect(dep.version_constraint).toBeDefined();
      expect(dep.installed).toBe(true);
    }
  });

  it("reports outdated binaries as errors with version details", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "outdated",
      installed_version: "0.20.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    const issues = capturedResult!.issues as Issue[];
    expect(issues.length).toBeGreaterThan(0);
    for (const issue of issues) {
      expect(issue.severity).toBe("error");
      expect(issue.message).toContain("outdated");
    }
    expect(capturedResult!.healthy).toBe(false);

    const deps = capturedResult!.dependencies as DependencyCheck[];
    for (const dep of deps) {
      expect(dep.version_ok).toBe(false);
      expect(dep.version).toBe("0.20.0");
    }
  });

  it("reports missing binaries as warnings, not errors", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "missing",
      installed_version: null,
      version_constraint: PX_CONSTRAINT,
    });
    mockedListConfig.mockReturnValue([]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    const issues = capturedResult!.issues as Issue[];
    expect(issues.length).toBeGreaterThan(0);
    for (const issue of issues) {
      expect(issue.severity).toBe("warning");
    }
    // No errors → still healthy
    expect(capturedResult!.healthy).toBe(true);
  });

  it("reports error when runner=pipelex and pipelex-agent is missing", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "missing",
      installed_version: null,
      version_constraint: PX_CONSTRAINT,
    });
    mockedListConfig.mockReturnValue([
      { key: "runner", cliKey: "runner", value: "pipelex", source: "default" },
    ]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    const issues = capturedResult!.issues as Issue[];
    const errorIssue = issues.find((issue) => issue.severity === "error");
    expect(errorIssue).toBeDefined();
    expect(errorIssue!.message).toContain("pipelex-agent");
    // Ensure no duplicate: only the error, no extra warning for pipelex-agent
    const pipelexAgentIssues = issues.filter((issue) => issue.message.includes("pipelex-agent"));
    expect(pipelexAgentIssues).toHaveLength(1);
    expect(capturedResult!.healthy).toBe(false);
  });

  it("stays healthy when runner=api and pipelex-agent is missing", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "missing",
      installed_version: null,
      version_constraint: PX_CONSTRAINT,
    });
    mockedListConfig.mockReturnValue([
      { key: "runner", cliKey: "runner", value: "api", source: "default" },
    ]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    const issues = capturedResult!.issues as Issue[];
    const errors = issues.filter((issue) => issue.severity === "error");
    expect(errors).toEqual([]);
    expect(capturedResult!.healthy).toBe(true);
  });

  it("warns when runner=api and no API key configured", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([
      { key: "runner", cliKey: "runner", value: "api", source: "default" },
      { key: "apiKey", cliKey: "api-key", value: "", source: "default" },
    ]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    const issues = capturedResult!.issues as Issue[];
    const warning = issues.find((issue) => issue.message.includes("API key"));
    expect(warning).toBeDefined();
    expect(warning!.severity).toBe("warning");
  });

  it("errors when runner=api has an API key but only the default base-url", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([
      { key: "runner", cliKey: "runner", value: "api", source: "file" },
      { key: "baseUrl", cliKey: "base-url", value: "http://localhost:8081", source: "default" },
      { key: "apiKey", cliKey: "api-key", value: "saved-key", source: "file" },
    ]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    const issues = capturedResult!.issues as Issue[];
    const error = issues.find((issue) => issue.message.includes("base-url"));
    expect(error).toBeDefined();
    expect(error!.severity).toBe("error");
    expect(error!.message).toContain("mthds config set base-url https://api.pipelex.com");
    expect(error!.message).not.toContain("saved-key");
    expect(capturedResult!.healthy).toBe(false);
  });

  it("accepts runner=api with an API key and a base-url that was set", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([
      { key: "runner", cliKey: "runner", value: "api", source: "file" },
      { key: "baseUrl", cliKey: "base-url", value: "https://api.pipelex.com", source: "file" },
      { key: "apiKey", cliKey: "api-key", value: "saved-key", source: "file" },
    ]);

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    expect(issues.find((issue) => issue.message.includes("base-url"))).toBeUndefined();
    expect(capturedResult!.healthy).toBe(true);
  });

  it("reports unparseable versions as warnings", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "unparseable",
      installed_version: null,
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    await agentDoctor(OutputFormat.JSON);

    expect(capturedResult).toBeDefined();
    const issues = capturedResult!.issues as Issue[];
    expect(issues.length).toBeGreaterThan(0);
    for (const issue of issues) {
      expect(issue.severity).toBe("warning");
      expect(issue.message).toContain("parse version");
    }
    expect(capturedResult!.healthy).toBe(true);
  });

  it("outputs markdown by default", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([
      { key: "runner", cliKey: "runner", value: "pipelex", source: "file" },
    ]);

    const writeSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await agentDoctor();

    expect(writeSpy).toHaveBeenCalledOnce();
    const output = writeSpy.mock.calls[0]![0] as string;
    expect(output).toContain("# Doctor Report");
    expect(output).toContain("**Status:** healthy");
    expect(output).toContain("## Dependencies");
    expect(output).toContain("## Configuration");
    expect(output).toContain("pipelex");
    // agentSuccess should NOT have been called
    expect(capturedResult).toBeUndefined();

    writeSpy.mockRestore();
  });

  it("shows the configuration as config list does, never a secret", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    const secrets = [
      { key: "runner", cliKey: "runner", value: "api", source: "file" },
      {
        key: "baseUrl",
        cliKey: "base-url",
        value: " https:fakeuser:FAKEPASS123@example.com",
        source: "env",
      },
      { key: "apiKey", cliKey: "api-key", value: "sk-test-dummy-0123456789abcdef", source: "file" },
    ] as const;
    mockedListConfig.mockReturnValue(secrets.map((entry) => ({ ...entry })));

    await agentDoctor(OutputFormat.JSON);
    expect(capturedResult!.config).toEqual([
      { key: "runner", value: "api", source: "file" },
      { key: "base-url", value: "…@example.com", masked: true, source: "env" },
      { key: "api-key", value: "configured", source: "file" },
    ]);

    const writeSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await agentDoctor(OutputFormat.MARKDOWN);
    const markdown = writeSpy.mock.calls[0]![0] as string;
    writeSpy.mockRestore();
    expect(markdown).toContain("| base-url | …@example.com | env |");

    for (const output of [JSON.stringify(capturedResult), markdown]) {
      for (const secret of ["FAKEPASS123", "fakeuser", "sk-test-dummy", "sk-t…def"]) {
        expect(output).not.toContain(secret);
      }
    }
  });

  it("markdown includes issues section when there are problems", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "missing",
      installed_version: null,
      version_constraint: PX_CONSTRAINT,
    });
    mockedListConfig.mockReturnValue([]);

    const writeSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await agentDoctor(OutputFormat.MARKDOWN);

    const output = writeSpy.mock.calls[0]![0] as string;
    expect(output).toContain("## Issues");
    expect(output).toContain("[WARN]");
    expect(output).toContain("not installed");

    writeSpy.mockRestore();
  });

  it("surfaces a disabled codex_hooks key as a config-conflict error", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    const codexConfig = await import("../../../src/agent/commands/codex-config.js");
    vi.mocked(codexConfig.inspectCodexConfig).mockReturnValueOnce({
      config_file: "/tmp/.codex/config.toml",
      exists: true,
      needs_changes: [{ table: "sandbox_workspace_write", key: "network_access", value: "true" }],
      conflicts: [
        {
          table: "features",
          key: "codex_hooks",
          current: "false",
          required: "true — or better, remove the key",
        },
      ],
      warnings: [],
    });

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    expect(issues.some((i) => i.message.includes("missing required keys"))).toBe(true);
    const conflict = issues.find((i) => i.message.includes("codex_hooks"));
    expect(conflict).toBeDefined();
    expect(conflict!.severity).toBe("error");
    expect(capturedResult!.healthy).toBe(false);

    const codex = capturedResult!.codex as { needs_changes: unknown };
    expect(codex.needs_changes).toEqual([
      { table: "sandbox_workspace_write", key: "network_access", value: "true" },
    ]);
  });

  it("surfaces a disabled hooks key as a config-conflict error", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    const codexConfig = await import("../../../src/agent/commands/codex-config.js");
    vi.mocked(codexConfig.inspectCodexConfig).mockReturnValueOnce({
      config_file: "/tmp/.codex/config.toml",
      exists: true,
      needs_changes: [{ table: "sandbox_workspace_write", key: "network_access", value: "true" }],
      conflicts: [
        {
          table: "features",
          key: "hooks",
          current: "false",
          required: "true — or better, remove the key",
        },
      ],
      warnings: [],
    });

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    expect(issues.some((i) => i.message.includes("missing required keys"))).toBe(true);
    const conflict = issues.find((i) => i.message.includes("hooks"));
    expect(conflict).toBeDefined();
    expect(conflict!.severity).toBe("error");
    expect(capturedResult!.healthy).toBe(false);
  });

  it("surfaces an obsolete ~/.codex/hooks.json entry as a warning", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    const codex = await import("../../../src/agent/commands/codex.js");
    vi.mocked(codex.inspectLegacyCodexHook).mockReturnValueOnce({
      hooks_file: "/tmp/.codex/hooks.json",
      exists: true,
      has_legacy_entry: true,
    });

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    const warning = issues.find((i) => i.message.includes("Obsolete mthds hook entry"));
    expect(warning).toBeDefined();
    expect(warning!.severity).toBe("warning");
    expect(capturedResult!.healthy).toBe(true);
  });

  it("surfaces a below-floor but hooks-capable Codex as a warning without going unhealthy", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    const codexVersion = await import("../../../src/agent/codex-version.js");
    vi.mocked(codexVersion.assessCodexVersion).mockReturnValueOnce({
      code: "CODEX_VERSION_TOO_OLD",
      severity: "warning",
      version: "0.135.0",
      message: `Codex 0.135.0 is older than ${MIN_CODEX_VERSION}, the minimum version the mthds plugin supports`,
    });

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    const warning = issues.find((i) => i.message.includes("older than"));
    expect(warning).toBeDefined();
    expect(warning!.severity).toBe("warning");
    // Best-effort advisory only — doctor stays healthy.
    expect(capturedResult!.healthy).toBe(true);
  });

  it("surfaces a hooks-incapable Codex (< 0.131) as an error and goes unhealthy", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    const codexVersion = await import("../../../src/agent/codex-version.js");
    vi.mocked(codexVersion.assessCodexVersion).mockReturnValueOnce({
      code: "CODEX_HOOKS_UNAVAILABLE",
      severity: "error",
      version: "0.130.0",
      message: "Codex 0.130.0 cannot load plugin-bundled hooks",
    });

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    const error = issues.find((i) => i.message.includes("cannot load plugin-bundled hooks"));
    expect(error).toBeDefined();
    expect(error!.severity).toBe("error");
    expect(capturedResult!.healthy).toBe(false);
  });

  it("reports a Codex config conflict as an error and marks the report unhealthy", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    const codexConfig = await import("../../../src/agent/commands/codex-config.js");
    vi.mocked(codexConfig.inspectCodexConfig).mockReturnValueOnce({
      config_file: "/tmp/.codex/config.toml",
      exists: true,
      needs_changes: [],
      conflicts: [
        {
          table: "sandbox_workspace_write",
          key: "network_access",
          current: "false",
          required: "true",
        },
      ],
      warnings: [],
    });

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    const conflict = issues.find((i) => i.message.includes("Codex config conflict"));
    expect(conflict).toBeDefined();
    expect(conflict!.severity).toBe("error");
    // An error-severity issue must drag the whole report to unhealthy.
    expect(capturedResult!.healthy).toBe(false);
  });

  it("surfaces a malformed ~/.codex/hooks.json as a warning without going unhealthy", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    const codex = await import("../../../src/agent/commands/codex.js");
    vi.mocked(codex.inspectLegacyCodexHook).mockReturnValueOnce({
      hooks_file: "/tmp/.codex/hooks.json",
      exists: true,
      has_legacy_entry: false,
      parse_error: "Invalid JSON in /tmp/.codex/hooks.json: Unexpected token",
    });

    await agentDoctor(OutputFormat.JSON);

    const issues = capturedResult!.issues as Issue[];
    const warning = issues.find((i) => i.message.includes("obsolete mthds hook entry"));
    expect(warning).toBeDefined();
    expect(warning!.severity).toBe("warning");
    // Couldn't-read is advisory only — doctor stays healthy.
    expect(capturedResult!.healthy).toBe(true);
  });

  it("includes install_command using uv tool install format", async () => {
    mockedCheckBinaryVersion.mockReturnValue({
      status: "ok",
      installed_version: "0.22.0",
      version_constraint: PX_CONSTRAINT,
    });
    mockedExecFileSync.mockReturnValue(Buffer.from("/usr/local/bin/pipelex"));
    mockedListConfig.mockReturnValue([]);

    await agentDoctor(OutputFormat.JSON);

    const deps = capturedResult!.dependencies as DependencyCheck[];
    for (const dep of deps) {
      expect(dep.install_command).toContain("uv tool install");
    }
  });
});
