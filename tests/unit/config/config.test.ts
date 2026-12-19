import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, mkdtempSync, writeFileSync, readFileSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// We need to mock the paths used by the config module before importing it.
// The module reads CONFIG_DIR = join(homedir(), ".mthds") at module level,
// so we mock `node:os` homedir to point to a temp directory.

let tempHome: string;

vi.mock("node:os", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:os")>();
  return {
    ...original,
    homedir: () => tempHome,
  };
});

// Dynamic import after mock setup — we must re-import for each test
// so we get a fresh module instance.
async function importConfig() {
  vi.resetModules();
  const mod = await import("../../../src/config/config.js");
  return mod;
}

describe("config", () => {
  beforeEach(() => {
    tempHome = mkdtempSync(join(tmpdir(), "mthds-test-"));
    vi.unstubAllEnvs();
    // Env beats file in the config precedence, so any MTHDS_* variable exported by
    // the shell running vitest (a developer's real MTHDS_API_KEY, typically) would
    // leak into every assertion. unstubAllEnvs only clears stubs, not ambient env —
    // stub each ambient config variable to undefined so it is deleted for the test
    // and restored afterwards.
    for (const name of Object.keys(process.env)) {
      if (
        name.startsWith("MTHDS_") ||
        name.startsWith("PIPELEX_USAGE_STATS") ||
        name === "DISABLE_TELEMETRY" ||
        name === "DO_NOT_TRACK"
      ) {
        vi.stubEnv(name, undefined);
      }
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // ---------------------------------------------------------------------------
  // loadConfig
  // ---------------------------------------------------------------------------
  describe("loadConfig", () => {
    it("returns defaults when no config file exists", async () => {
      const { loadConfig } = await importConfig();
      const config = loadConfig();
      expect(config.runner).toBe("pipelex");
      expect(config.baseUrl).toBe("http://localhost:8081");
      expect(config.apiKey).toBe("");
      expect(config).not.toHaveProperty("telemetry");
      expect(config.autoUpgrade).toBe(false);
      expect(config.updateCheck).toBe(true);
    });

    it("reads values from config file", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(
        join(configDir, "config"),
        "MTHDS_RUNNER=api\nMTHDS_API_KEY=my-secret-key\n",
        "utf-8",
      );

      const { loadConfig } = await importConfig();
      const config = loadConfig();
      expect(config.runner).toBe("api");
      expect(config.apiKey).toBe("my-secret-key");
      // baseUrl should still be the default
      expect(config.baseUrl).toBe("http://localhost:8081");
    });

    it("env vars override file values", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(
        join(configDir, "config"),
        "MTHDS_API_KEY=file-key\nMTHDS_RUNNER=pipelex\n",
        "utf-8",
      );

      vi.stubEnv("MTHDS_API_KEY", "env-key");
      vi.stubEnv("MTHDS_RUNNER", "api");

      const { loadConfig } = await importConfig();
      const config = loadConfig();
      expect(config.apiKey).toBe("env-key");
      expect(config.runner).toBe("api");
    });

    it("reads DISABLE_TELEMETRY in the file as the legacy opt-out, not as a setting", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "DISABLE_TELEMETRY=1\n", "utf-8");

      const { loadConfig, getConfigValue } = await importConfig();
      expect(loadConfig()).not.toHaveProperty("telemetry");
      // Not migrated yet: the telemetry key reports it, from the file, in the "1 means off" encoding.
      expect(getConfigValue("telemetry")).toEqual({ value: "1", source: "file" });
    });

    it("parses dotenv format correctly (ignores comments and blank lines)", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(
        join(configDir, "config"),
        "# This is a comment\n\nMTHDS_API_KEY=test-key\n\n# Another comment\nMTHDS_BASE_URL=http://file-host:8081\n",
        "utf-8",
      );

      const { loadConfig } = await importConfig();
      const config = loadConfig();
      expect(config.apiKey).toBe("test-key");
      expect(config.baseUrl).toBe("http://file-host:8081");
    });

    it("env MTHDS_BASE_URL overrides the file value", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "MTHDS_BASE_URL=http://file-host:8081\n", "utf-8");
      vi.stubEnv("MTHDS_BASE_URL", "http://env-host:8081");

      const { loadConfig } = await importConfig();
      const config = loadConfig();
      expect(config.baseUrl).toBe("http://env-host:8081");
    });
  });

  // ---------------------------------------------------------------------------
  // getConfigValue
  // ---------------------------------------------------------------------------
  describe("getConfigValue", () => {
    it("returns default source when no file or env", async () => {
      const { getConfigValue } = await importConfig();
      const result = getConfigValue("baseUrl");
      expect(result.value).toBe("http://localhost:8081");
      expect(result.source).toBe("default");
    });

    it.each([
      ["apiKey", "MTHDS_API_KEY", "file-key"],
      ["autoUpgrade", "MTHDS_AUTO_UPGRADE", "1"],
    ] as const)("returns the raw file value of %s, from the file", async (key, fileKey, value) => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), `${fileKey}=${value}\n`, "utf-8");

      const { getConfigValue } = await importConfig();
      expect(getConfigValue(key)).toEqual({ value, source: "file" });
    });

    it("returns env source when env var is set", async () => {
      vi.stubEnv("MTHDS_BASE_URL", "http://env-host:8081");

      const { getConfigValue } = await importConfig();
      const result = getConfigValue("baseUrl");
      expect(result.value).toBe("http://env-host:8081");
      expect(result.source).toBe("env");
    });

    it("env takes precedence over file", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "MTHDS_API_KEY=file-key\n", "utf-8");
      vi.stubEnv("MTHDS_API_KEY", "env-key");

      const { getConfigValue } = await importConfig();
      const result = getConfigValue("apiKey");
      expect(result.value).toBe("env-key");
      expect(result.source).toBe("env");
    });
  });

  // ---------------------------------------------------------------------------
  // setConfigValue
  // ---------------------------------------------------------------------------
  describe("setConfigValue", () => {
    // No config directory exists yet, so each write creates it.
    it.each([
      ["apiKey", "new-key", "MTHDS_API_KEY=new-key"],
      ["baseUrl", "http://localhost:8081", "MTHDS_BASE_URL=http://localhost:8081"],
      ["runner", "pipelex", "MTHDS_RUNNER=pipelex"],
      ["autoUpgrade", "true", "MTHDS_AUTO_UPGRADE=1"],
      ["updateCheck", "false", "MTHDS_UPDATE_CHECK=0"],
    ] as const)("writes %s set to %s as %s, creating the directory", async (key, value, line) => {
      expect(existsSync(join(tempHome, ".mthds"))).toBe(false);
      const { setConfigValue } = await importConfig();
      setConfigValue(key, value);

      const content = readFileSync(join(tempHome, ".mthds", "config"), "utf-8");
      expect(content).toContain(line);
    });

    it("turns usage statistics off in the shared state, not in the config file", async () => {
      const { setConfigValue, getConfigValue } = await importConfig();

      setConfigValue("telemetry", "false");
      expect(existsSync(join(tempHome, ".mthds", "usage-stats", "disabled"))).toBe(true);
      expect(existsSync(join(tempHome, ".mthds", "config"))).toBe(false);
      expect(getConfigValue("telemetry")).toEqual({ value: "1", source: "file" });
    });

    it("turns usage statistics back on, past a legacy opt-out", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(join(configDir, "usage-stats"), { recursive: true });
      writeFileSync(join(configDir, "config"), "DISABLE_TELEMETRY=1\n", "utf-8");
      writeFileSync(join(configDir, "usage-stats", "disabled"), "", "utf-8");
      const { setConfigValue, getConfigValue } = await importConfig();

      setConfigValue("telemetry", "true");
      expect(existsSync(join(configDir, "usage-stats", "disabled"))).toBe(false);
      expect(existsSync(join(configDir, "usage-stats", "legacy-migrated"))).toBe(true);
      expect(getConfigValue("telemetry")).toEqual({ value: "0", source: "default" });
      // The old opt-out is taken out of the file, and the file is dated no later than the marker.
      expect(readFileSync(join(configDir, "config"), "utf-8")).not.toContain("DISABLE_TELEMETRY");
      expect(
        statSync(join(configDir, "usage-stats", "legacy-migrated")).mtimeMs,
      ).toBeGreaterThanOrEqual(statSync(join(configDir, "config")).mtimeMs);
    });

    it("keeps the other settings when turning usage statistics back on", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(
        join(configDir, "config"),
        "MTHDS_RUNNER=api\nDISABLE_TELEMETRY=1\nMTHDS_BASE_URL=http://localhost:8081\n",
        "utf-8",
      );
      const { setConfigValue, getConfigValue } = await importConfig();

      setConfigValue("telemetry", "true");
      expect(getConfigValue("runner")).toEqual({ value: "api", source: "file" });
      expect(getConfigValue("baseUrl")).toEqual({ value: "http://localhost:8081", source: "file" });
      expect(readFileSync(join(configDir, "config"), "utf-8")).not.toContain("DISABLE_TELEMETRY");
    });

    it("stays on after turning it on and then writing another setting", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "DISABLE_TELEMETRY=1\n", "utf-8");
      const { setConfigValue, getConfigValue } = await importConfig();
      const { runLegacyMigration } = await import("../../../src/usage-stats/state.js");
      expect(runLegacyMigration()).toBe(true);
      expect(getConfigValue("telemetry").value).toBe("1");

      setConfigValue("telemetry", "true");
      setConfigValue("runner", "api");

      expect(runLegacyMigration()).toBe(false);
      expect(existsSync(join(configDir, "usage-stats", "disabled"))).toBe(false);
      expect(getConfigValue("telemetry")).toEqual({ value: "0", source: "default" });
    });

    it("does not migrate an opt-out again when another setting is written after any tool's enable", async () => {
      // Another tool's `enable` (pipelex, plxt) leaves DISABLE_TELEMETRY in the file and sets only
      // the marker; a later `mthds config set` for another setting must not bring the opt-out back.
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "DISABLE_TELEMETRY=1\n", "utf-8");
      const { setConfigValue, getConfigValue } = await importConfig();
      const state = await import("../../../src/usage-stats/state.js");
      expect(state.runLegacyMigration()).toBe(true);
      state.removeDisabledFile();
      state.markLegacyMigrated();

      setConfigValue("runner", "api");

      expect(readFileSync(join(configDir, "config"), "utf-8")).toContain("DISABLE_TELEMETRY=1");
      expect(state.legacyOptOutPending()).toBe(false);
      expect(state.runLegacyMigration()).toBe(false);
      expect(getConfigValue("telemetry")).toEqual({ value: "0", source: "default" });
    });

    it("leaves a pending opt-out pending when another setting is written", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "DISABLE_TELEMETRY=1\n", "utf-8");
      const { setConfigValue } = await importConfig();
      const state = await import("../../../src/usage-stats/state.js");

      setConfigValue("runner", "api");

      expect(state.legacyOptOutPending()).toBe(true);
      expect(state.runLegacyMigration()).toBe(true);
      expect(existsSync(join(configDir, "usage-stats", "disabled"))).toBe(true);
    });

    it.each(["true", "1", "YES", " on "])("reads %j as on", async (value) => {
      const { isValidTelemetryValue } = await importConfig();
      expect(isValidTelemetryValue(value)).toBe(true);
    });

    it.each(["maybe", "", "2"])("refuses %j as a telemetry value", async (value) => {
      const { isValidTelemetryValue, setConfigValue } = await importConfig();
      expect(isValidTelemetryValue(value)).toBe(false);
      expect(() => setConfigValue("telemetry", value)).toThrow(/Invalid value for telemetry/);
    });

    // POSIX-only: mode bits are not meaningful on Windows.
    it.skipIf(process.platform === "win32")(
      "creates the config file with owner-only permissions (0600)",
      async () => {
        const { setConfigValue } = await importConfig();
        setConfigValue("apiKey", "secret-key");

        const mode = statSync(join(tempHome, ".mthds", "config")).mode & 0o777;
        expect(mode).toBe(0o600);
      },
    );

    it.skipIf(process.platform === "win32")(
      "tightens permissions on a pre-existing config file to 0600",
      async () => {
        const configDir = join(tempHome, ".mthds");
        mkdirSync(configDir, { recursive: true });
        const configPath = join(configDir, "config");
        writeFileSync(configPath, "MTHDS_API_KEY=existing-key\n", {
          encoding: "utf-8",
          mode: 0o644,
        });

        const { setConfigValue } = await importConfig();
        setConfigValue("runner", "pipelex");

        const mode = statSync(configPath).mode & 0o777;
        expect(mode).toBe(0o600);
      },
    );

    it("preserves existing values when setting a new one", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "MTHDS_API_KEY=existing-key\n", "utf-8");

      const { setConfigValue } = await importConfig();
      setConfigValue("runner", "pipelex");

      const content = readFileSync(join(configDir, "config"), "utf-8");
      expect(content).toContain("MTHDS_API_KEY=existing-key");
      expect(content).toContain("MTHDS_RUNNER=pipelex");
    });
  });

  // ---------------------------------------------------------------------------
  // auto-upgrade and update-check boolean config keys
  // ---------------------------------------------------------------------------
  describe("autoUpgrade and updateCheck", () => {
    it("coerces yes/on/1/true all to true for autoUpgrade", async () => {
      for (const val of ["yes", "on", "1", "true"]) {
        const { setConfigValue, loadConfig } = await importConfig();
        setConfigValue("autoUpgrade", val);
        const config = loadConfig();
        expect(config.autoUpgrade).toBe(true);
      }
    });

    it("round-trips updateCheck: set false, reload, get false", async () => {
      const mod1 = await importConfig();
      mod1.setConfigValue("updateCheck", "false");

      const mod2 = await importConfig();
      const config = mod2.loadConfig();
      expect(config.updateCheck).toBe(false);
    });

    it("env var MTHDS_AUTO_UPGRADE=1 overrides file value", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "MTHDS_AUTO_UPGRADE=0\n", "utf-8");
      vi.stubEnv("MTHDS_AUTO_UPGRADE", "1");

      const { loadConfig } = await importConfig();
      const config = loadConfig();
      expect(config.autoUpgrade).toBe(true);
    });

    it("getConfigValue returns correct defaults for new boolean keys", async () => {
      const { getConfigValue } = await importConfig();

      const autoUpgrade = getConfigValue("autoUpgrade");
      expect(autoUpgrade.value).toBe("0");
      expect(autoUpgrade.source).toBe("default");

      const updateCheck = getConfigValue("updateCheck");
      expect(updateCheck.value).toBe("1");
      expect(updateCheck.source).toBe("default");
    });
  });

  // ---------------------------------------------------------------------------
  // Boolean coercion: env vars and file values with "true"/"yes"/"on"
  // ---------------------------------------------------------------------------
  describe("boolean coercion from env and file", () => {
    it.each([
      ["MTHDS_AUTO_UPGRADE", "true", "autoUpgrade", true],
      ["MTHDS_UPDATE_CHECK", "yes", "updateCheck", true],
      ["MTHDS_AUTO_UPGRADE", "false", "autoUpgrade", false],
    ] as const)("%s=%s via env returns %s=%s", async (name, value, key, expected) => {
      vi.stubEnv(name, value);
      const { loadConfig } = await importConfig();
      expect(loadConfig()[key]).toBe(expected);
    });

    it.each(["true", "on", " 1 "])(
      "DISABLE_TELEMETRY=%j via env reports telemetry off from env",
      async (value) => {
        vi.stubEnv("DISABLE_TELEMETRY", value);
        const { getConfigValue } = await importConfig();
        expect(getConfigValue("telemetry")).toEqual({ value: "1", source: "env" });
      },
    );

    it("file values 'true'/'yes'/'on' are coerced correctly", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(
        join(configDir, "config"),
        "MTHDS_AUTO_UPGRADE=true\nMTHDS_UPDATE_CHECK=yes\nDISABLE_TELEMETRY=on\n",
        "utf-8",
      );
      const { loadConfig, getConfigValue } = await importConfig();
      const config = loadConfig();
      expect(config.autoUpgrade).toBe(true);
      expect(config.updateCheck).toBe(true);
      expect(getConfigValue("telemetry")).toEqual({ value: "1", source: "file" });
    });
  });

  // ---------------------------------------------------------------------------
  // The telemetry key and the environment
  // ---------------------------------------------------------------------------
  describe("telemetry key and the environment", () => {
    it.each(["1", "true", "yes", "TRUE", "anything"])(
      "DO_NOT_TRACK=%s reports telemetry off from env",
      async (value) => {
        vi.stubEnv("DO_NOT_TRACK", value);
        const { getConfigValue, getTelemetryDisablingEnvVar } = await importConfig();
        expect(getConfigValue("telemetry")).toEqual({ value: "1", source: "env" });
        expect(getTelemetryDisablingEnvVar()).toBe("DO_NOT_TRACK");
      },
    );

    it.each(["0", "false", "FALSE", "", " "])("DO_NOT_TRACK=%j has no effect", async (value) => {
      vi.stubEnv("DO_NOT_TRACK", value);
      const { getConfigValue, getTelemetryDisablingEnvVar } = await importConfig();
      expect(getConfigValue("telemetry")).toEqual({ value: "0", source: "default" });
      expect(getTelemetryDisablingEnvVar()).toBeUndefined();
    });

    it.each(["DO_NOT_TRACK", "DISABLE_TELEMETRY"])(
      "%s=0 does not turn back on what the machine turned off",
      async (name) => {
        mkdirSync(join(tempHome, ".mthds", "usage-stats"), { recursive: true });
        writeFileSync(join(tempHome, ".mthds", "usage-stats", "disabled"), "", "utf-8");
        vi.stubEnv(name, "0");
        const { getConfigValue } = await importConfig();
        expect(getConfigValue("telemetry")).toEqual({ value: "1", source: "file" });
      },
    );

    it("lists telemetry as off from the environment", async () => {
      vi.stubEnv("DO_NOT_TRACK", "1");
      const { listConfig } = await importConfig();
      const entry = listConfig().find((e) => e.cliKey === "telemetry");
      expect(entry).toMatchObject({ value: "1", source: "env" });
    });

    it("leaves every other key alone", async () => {
      vi.stubEnv("DO_NOT_TRACK", "1");
      const { loadConfig } = await importConfig();
      const config = loadConfig();
      expect(config.updateCheck).toBe(true);
      expect(config.autoUpgrade).toBe(false);
    });

    it("names DO_NOT_TRACK first, even beside DISABLE_TELEMETRY", async () => {
      vi.stubEnv("DISABLE_TELEMETRY", "1");
      vi.stubEnv("DO_NOT_TRACK", "1");
      const { getTelemetryDisablingEnvVar } = await importConfig();
      expect(getTelemetryDisablingEnvVar()).toBe("DO_NOT_TRACK");
    });

    it.each([
      ["DISABLE_TELEMETRY", "on"],
      ["PIPELEX_USAGE_STATS", "off"],
    ])("names a %s that says off", async (name, value) => {
      vi.stubEnv(name, value);
      const { getTelemetryDisablingEnvVar } = await importConfig();
      expect(getTelemetryDisablingEnvVar()).toBe(name);
    });

    it("is undefined for DISABLE_TELEMETRY=0", async () => {
      vi.stubEnv("DISABLE_TELEMETRY", "0");
      const { getTelemetryDisablingEnvVar } = await importConfig();
      expect(getTelemetryDisablingEnvVar()).toBeUndefined();
    });

    it("is undefined when only the file holds telemetry off", async () => {
      const configDir = join(tempHome, ".mthds");
      mkdirSync(configDir, { recursive: true });
      writeFileSync(join(configDir, "config"), "DISABLE_TELEMETRY=1\n", "utf-8");
      const { getTelemetryDisablingEnvVar, getConfigValue } = await importConfig();
      expect(getTelemetryDisablingEnvVar()).toBeUndefined();
      expect(getConfigValue("telemetry")).toEqual({ value: "1", source: "file" });
    });
  });
});
