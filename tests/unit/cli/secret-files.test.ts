import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// On the API runner, every `mthds` command sending a method's tree leaves its secret files out and
// names them on stderr with the reason, never the matched text; one found in a bundle or the
// manifest refuses the command. The pipelex runner reads the method where it is, so nothing is
// screened for it.

const spinner = { start: vi.fn(), stop: vi.fn(), error: vi.fn(), message: vi.fn() };

vi.mock("@clack/prompts", () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  cancel: vi.fn(),
  spinner: () => spinner,
  select: vi.fn(),
  isCancel: () => true,
  log: { step: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

vi.mock("../../../src/cli/commands/index.js", () => ({ printLogo: vi.fn() }));
vi.mock("../../../src/runners/registry.js", () => ({ createRunner: vi.fn() }));
vi.mock("../../../src/installer/telemetry/posthog.js", () => ({ shutdown: vi.fn() }));

import * as p from "@clack/prompts";
import { buildInputsPipe } from "../../../src/cli/commands/build.js";
import { installMethod } from "../../../src/cli/commands/install.js";
import { runBundle, runPipe } from "../../../src/cli/commands/run.js";
import { validatePipe } from "../../../src/cli/commands/validate.js";
import type { MethodTreeSource } from "../../../src/protocol/file_entries.js";
import { createRunner } from "../../../src/runners/registry.js";
import type { Runner } from "../../../src/runners/types.js";
import { fake } from "../../support/fake-secrets.js";

const MANIFEST =
  '[package]\nname = "demo"\naddress = "github.com/acme/demo"\nversion = "1.0.0"\ndescription = "Demo"\n';

/** The folder holding `methods/`, which `install --dir` scans. */
let root: string;
let method: string;
/** The tree the one request carried. */
let sent: MethodTreeSource | undefined;

function write(treePath: string, content: string): void {
  const path = join(method, treePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function useRunner(type: "api" | "pipelex"): void {
  const record =
    (answer: unknown) =>
    async (request: { tree?: MethodTreeSource }): Promise<unknown> => {
      sent = request.tree;
      return answer;
    };
  vi.mocked(createRunner).mockReturnValue({
    type,
    methodTreeLimits: vi.fn().mockResolvedValue({}),
    health: vi.fn().mockResolvedValue({}),
    version: vi.fn().mockResolvedValue(null),
    runAndWait: record({ pipeline_run_id: "", pipe_output: null }),
    execute: record({ pipeline_run_id: "", pipe_output: null }),
    validate: record({ is_valid: true }),
    pipeIo: record({
      is_valid: true,
      pipe_ref: "demo.main",
      input_form: { "demo.main": { fields: [] } },
    }),
  } as unknown as Runner);
}

/** The warnings naming a file kept back, each checked to go to stderr. */
function warnings(): string[] {
  const named = vi
    .mocked(p.log.warning)
    .mock.calls.filter(([message]) => String(message).includes("credentials.json"));
  for (const [, options] of named) expect(options).toEqual({ output: process.stderr });
  return named.map(([message]) => String(message));
}

beforeEach(() => {
  vi.clearAllMocks();
  sent = undefined;
  root = realpathSync(mkdtempSync(join(tmpdir(), "cli-secret-files-")));
  method = join(root, "methods", "demo");
  write("METHODS.toml", MANIFEST);
  write("bundle.mthds", 'domain = "demo"\nmain_pipe = "main"\n');
  write("funcs/client.py", `KEY = "${fake.aws}"\n`);
  write("credentials.json", '{"password": "hunter2"}\n');
  vi.spyOn(process, "exit").mockImplementation((() => {
    throw new Error("__exit__");
  }) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const bundle = (): string => join(method, "bundle.mthds");
/** `install` asks where to write once the methods are validated; the stubbed prompt cancels there. */
const install = (): Promise<void> => installMethod({ dir: root }).catch(() => undefined);

const COMMANDS: [string, () => Promise<void>][] = [
  ["run pipe", () => runPipe(bundle(), {})],
  ["run bundle", () => runBundle(method, {})],
  ["validate pipe", () => validatePipe(bundle(), {})],
  ["build inputs pipe", () => buildInputsPipe(bundle(), {})],
  ["install", install],
];

describe("mthds keeps a method's secret files on the machine", () => {
  it.each(COMMANDS)("%s sends the tree without them and names each one", async (_name, command) => {
    useRunner("api");
    await command();

    expect(sent!.files.map((file) => file.path)).toEqual(["METHODS.toml", "bundle.mthds"]);
    await expect(async () => sent!.readFile("credentials.json")).rejects.toThrow();
    const [warning, ...others] = warnings();
    expect(others).toEqual([]);
    expect(warning).toContain("credentials.json: it is named like a credentials file");
    expect(warning).toContain("funcs/client.py: it holds an AWS access key id");
    expect(warning).not.toContain(fake.aws);
    expect(warning).not.toContain("hunter2");
  });

  it.each(COMMANDS)("%s refuses a manifest holding a key, sending nothing", async (_n, command) => {
    write("METHODS.toml", `${MANIFEST}# ${fake.github}\n`);
    useRunner("api");
    await command().catch(() => undefined);

    expect(sent).toBeUndefined();
    const errors = vi.mocked(p.log.error).mock.calls.map(([message]) => String(message));
    expect(errors.join("\n")).toContain("'METHODS.toml' (it holds a GitHub token)");
    expect(errors.join("\n")).not.toContain(fake.github);
  });

  it.each([COMMANDS[0]!, COMMANDS[1]!, COMMANDS[4]!])(
    "%s hands the pipelex runner the whole tree, which stays on the machine",
    async (_name, command) => {
      useRunner("pipelex");
      await command();

      expect(sent!.files.map((file) => file.path)).toContain("credentials.json");
      expect(warnings()).toEqual([]);
    },
  );
});
