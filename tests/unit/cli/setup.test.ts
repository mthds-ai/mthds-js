import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// `mthds runner setup api` against a scratch home: the prompts are answered by the test, and the
// config file is read back from disk.

let tempHome: string;

vi.mock("node:os", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:os")>();
  return { ...original, homedir: () => tempHome };
});

vi.mock("../../../src/cli/commands/index.js", () => ({ printLogo: vi.fn() }));
vi.mock("../../../src/installer/telemetry/posthog.js", () => ({ shutdown: vi.fn() }));
vi.mock("../../../src/installer/runtime/check.js", () => ({ isPipelexInstalled: vi.fn() }));
vi.mock("../../../src/installer/runtime/installer.js", () => ({ ensureRuntime: vi.fn() }));

vi.mock("@clack/prompts", () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  cancel: vi.fn(),
  text: vi.fn(),
  password: vi.fn(),
  confirm: vi.fn(),
  isCancel: vi.fn(() => false),
  log: { step: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import * as p from "@clack/prompts";
import { setupRunner } from "../../../src/cli/commands/setup.js";

/** What the mocked `process.exit` throws, so a refusal stops the command as it would. */
class Exited extends Error {
  constructor(readonly code: number | undefined) {
    super(`exit ${code}`);
  }
}

function configPath(): string {
  return join(tempHome, ".mthds", "config");
}

function writeConfig(content: string): void {
  mkdirSync(join(tempHome, ".mthds"), { recursive: true });
  writeFileSync(configPath(), content, "utf-8");
}

function readConfig(): string | undefined {
  return existsSync(configPath()) ? readFileSync(configPath(), "utf-8") : undefined;
}

/** Answer the URL and key prompts, and decline making api the default runner. */
function answer(baseUrl: string, apiKey: string): void {
  vi.mocked(p.text).mockResolvedValueOnce(baseUrl);
  vi.mocked(p.password).mockResolvedValueOnce(apiKey);
  vi.mocked(p.confirm).mockResolvedValue(false);
}

async function runSetup(): Promise<number | undefined> {
  try {
    await setupRunner("api");
    return undefined;
  } catch (err) {
    if (err instanceof Exited) return err.code;
    throw err;
  }
}

describe("mthds runner setup api", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tempHome = mkdtempSync(join(tmpdir(), "mthds-setup-test-"));
    for (const name of Object.keys(process.env)) {
      if (name.startsWith("MTHDS_")) vi.stubEnv(name, undefined);
    }
    vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      throw new Exited(code);
    }) as never);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("refuses an empty base URL with a new key and writes nothing", async () => {
    answer("", "new-key");

    expect(await runSetup()).toBe(1);

    expect(readConfig()).toBeUndefined();
    const message = vi.mocked(p.log.error).mock.calls[0]![0];
    expect(message).toContain("https://api.pipelex.com");
    expect(message).not.toContain("new-key");
  });

  it("refuses an empty base URL when a key is already saved, leaving the file as it was", async () => {
    const saved = "MTHDS_API_KEY=saved-key\nMTHDS_BASE_URL=https://user:pass@api.example.com\n";
    writeConfig(saved);
    answer("", "");

    expect(await runSetup()).toBe(1);

    expect(readConfig()).toBe(saved);
  });

  it("refuses a cleared base URL with a key even when MTHDS_BASE_URL is set, which does not persist", async () => {
    vi.stubEnv("MTHDS_BASE_URL", "https://api.example.com");
    answer("", "new-key");

    expect(await runSetup()).toBe(1);

    expect(readConfig()).toBeUndefined();
  });

  it("leaves base-url unset for an empty base URL with no key", async () => {
    writeConfig("MTHDS_BASE_URL=http://old-host:8081\n");
    answer("", "");

    expect(await runSetup()).toBeUndefined();

    const content = readConfig() ?? "";
    expect(content).not.toContain("MTHDS_BASE_URL");
    expect(content).not.toContain("MTHDS_API_KEY");
  });

  it("saves an explicit base URL with a key", async () => {
    answer("https://api.pipelex.com", "new-key");

    expect(await runSetup()).toBeUndefined();

    const content = readConfig() ?? "";
    expect(content).toContain("MTHDS_BASE_URL=https://api.pipelex.com");
    expect(content).toContain("MTHDS_API_KEY=new-key");
  });
});
