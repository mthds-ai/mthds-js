import { describe, it, expect, vi, beforeEach } from "vitest";

const { execFileAsync } = vi.hoisted(() => ({
  execFileAsync: vi.fn().mockResolvedValue({ stdout: "{}", stderr: "" }),
}));

vi.mock("node:child_process", () => {
  const execFileMock = vi.fn() as ReturnType<typeof vi.fn> & Record<string | symbol, unknown>;
  execFileMock[Symbol.for("nodejs.util.promisify.custom")] = execFileAsync;
  return { execFile: execFileMock, spawn: vi.fn() };
});

vi.mock("node:fs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs")>()),
  mkdtempSync: vi.fn(() => "/tmp/mthds-test"),
  writeFileSync: vi.fn(),
  readFileSync: vi.fn(() => "{}"),
  readdirSync: vi.fn(() => []),
  rmSync: vi.fn(),
  existsSync: vi.fn(() => false),
  mkdirSync: vi.fn(),
}));

vi.mock("node:os", () => ({
  tmpdir: vi.fn(() => "/tmp"),
}));

import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { PipelexRunner } from "../../../src/runners/pipelex/runner.js";
import { MODEL_CATEGORIES } from "../../../src/protocol/models.js";
import { isProblemItem } from "../../../src/problems/read.js";
import { ProblemError } from "../../../src/problems/errors.js";
import { EMPTY_METHOD_TREE_MESSAGE } from "../../../src/protocol/options.js";
import { MethodTree } from "../../../src/method-tree/tree.js";

const mockedReadFileSync = vi.mocked(readFileSync);
const mockedExistsSync = vi.mocked(existsSync);
const mockedWriteFileSync = vi.mocked(writeFileSync);
const mockedSpawn = vi.mocked(spawn);

/** A minimal bundle that declares a domain and a main_pipe. */
const BUNDLE = 'domain = "smoke"\nmain_pipe = "echo"\n';

/** The directory a run's method is written into, alone, under the mocked scratch directory. */
const METHOD_DIR = "/tmp/mthds-test/method";

/**
 * A tree the lister read from this machine, rooted at `root`, without touching the disk. `spelled`
 * gives a file's name on disk where it differs from its tree path.
 */
function onDiskTree(
  root: string,
  paths: readonly string[],
  spelled: Record<string, string> = {},
): MethodTree {
  return new MethodTree({
    root,
    entry: null,
    files: paths.map((path) => ({ path, size: 1, sha256: "0".repeat(64) })),
    digest: `sha256:${"0".repeat(64)}`,
    absolutes: new Map(
      paths.map((path) => [path, Buffer.from(`${root}/${spelled[path] ?? path}`)]),
    ),
    exclusions: new Map(),
  });
}

/** Make `spawn` return a fake child that closes with the given exit code, or by `signal`. */
function mockSpawnExit(code: number | null, signal: NodeJS.Signals | null = null): void {
  mockedSpawn.mockReturnValue({
    on(event: string, cb: (code: number | null, signal: NodeJS.Signals | null) => void) {
      if (event === "close") cb(code, signal);
      return this;
    },
  } as unknown as ReturnType<typeof spawn>);
}

/** The `ProblemError` a call rejected with. */
async function problemOf(call: Promise<unknown>): Promise<ProblemError> {
  const err = await call.then(
    () => expect.fail("expected a rejection"),
    (caught: unknown) => caught,
  );
  expect(err).toBeInstanceOf(ProblemError);
  return err as ProblemError;
}

describe("PipelexRunner", () => {
  let runner: PipelexRunner;

  beforeEach(() => {
    vi.clearAllMocks();
    runner = new PipelexRunner();
  });

  describe("checkModel", () => {
    it("passes --format json when caller omits format", async () => {
      execFileAsync.mockResolvedValue({
        stdout: '{"success":true,"valid":true}',
        stderr: "",
      });

      await runner.checkModel({ reference: "gpt-4o", type: "llm" });

      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args).toContain("--format");
      expect(args[args.indexOf("--format") + 1]).toBe("json");
    });

    // Regression: pipelex-agent's --format markdown writes plain text via print(),
    // which can't satisfy CheckModelResponse. The runner must force JSON regardless
    // of what the caller asks for.
    it("forces --format json even when caller passes markdown", async () => {
      execFileAsync.mockResolvedValue({
        stdout: '{"success":true,"valid":true}',
        stderr: "",
      });

      await runner.checkModel({
        reference: "gpt-4o",
        type: "llm",
        format: "markdown",
      });

      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args[args.indexOf("--format") + 1]).toBe("json");
    });

    // Regression: pipelex-agent declares --type as a required typer option, so the
    // runner must reject calls without type early — otherwise pipelex-agent exits
    // non-zero with a cryptic 'Missing option --type' wrapped in execFileAsync's
    // truncated 'Command failed: ...' message.
    it("throws when type is omitted", async () => {
      await expect(runner.checkModel({ reference: "gpt-4o" } as any)).rejects.toThrow(
        /requires `type`/i,
      );
      expect(execFileAsync).not.toHaveBeenCalled();
    });

    it("names every protocol category when type is omitted", async () => {
      await expect(runner.checkModel({ reference: "gpt-4o" } as any)).rejects.toThrow(
        `(one of: ${MODEL_CATEGORIES.join(", ")})`,
      );
    });

    it("codes the refusal client.argument_invalid naming the argument", async () => {
      const err = await runner.checkModel({ reference: "gpt-4o" } as any).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ProblemError);
      expect((err as ProblemError).problem.code).toBe("client.argument_invalid");
      expect((err as ProblemError).problem.params).toEqual({ argument: "type", reason: "missing" });
    });

    // The reference is the caller's: behind `--`, one starting with a dash is the reference to
    // check, never an option of pipelex-agent's.
    it("puts the reference last, behind --, after every option", async () => {
      execFileAsync.mockResolvedValue({ stdout: '{"success":true,"valid":true}', stderr: "" });

      await runner.checkModel({ reference: "--help", type: "llm" });

      expect(execFileAsync.mock.calls[0]![0]).toBe("pipelex-agent");
      expect(execFileAsync.mock.calls[0]![1]).toEqual([
        "check-model",
        "--type",
        "llm",
        "--format",
        "json",
        "--",
        "--help",
      ]);
    });
  });

  describe("models", () => {
    it("always passes --format json and forwards the single --type filter", async () => {
      execFileAsync.mockResolvedValue({
        stdout: '{"success":true,"presets":{}}',
        stderr: "",
      });

      await runner.models("llm");

      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args).toContain("--format");
      expect(args[args.indexOf("--format") + 1]).toBe("json");
      expect(args[args.indexOf("--type") + 1]).toBe("llm");
    });

    it("maps the legacy pipelex-agent shape (presets / nested aliases) to a ModelDeck", async () => {
      execFileAsync.mockResolvedValue({
        stdout: JSON.stringify({
          success: true,
          presets: { llm: [{ name: "gpt-4o" }], img_gen: [{ name: "flux" }] },
          aliases: { llm: { best: "gpt-4o" } },
          waterfalls: { llm: { default: ["gpt-4o"] } },
        }),
        stderr: "",
      });

      const deck = await runner.models();

      expect(deck.models).toEqual([
        { name: "gpt-4o", type: "llm" },
        { name: "flux", type: "img_gen" },
      ]);
      expect(deck.aliases).toEqual({ llm: { best: "gpt-4o" } });
      expect(deck.waterfalls).toEqual({ llm: { default: ["gpt-4o"] } });
    });

    // The same alias name exists in several categories pointing at different
    // models (a default per family), so the routing extensions stay keyed by
    // category, as pipelex's own protocol runner serves them: flattening them
    // kept only the category iterated last.
    it("keeps an alias name defined in two categories under each of them", async () => {
      execFileAsync.mockResolvedValue({
        stdout: JSON.stringify({
          success: true,
          presets: { llm: [{ name: "gpt-4o" }], img_gen: [{ name: "flux" }] },
          aliases: { llm: { default: "gpt-4o" }, img_gen: { default: "flux" } },
          waterfalls: { llm: { cheap: ["gpt-4o-mini"] }, img_gen: { cheap: ["flux-schnell"] } },
        }),
        stderr: "",
      });

      const deck = await runner.models();

      expect(deck.aliases).toEqual({ llm: { default: "gpt-4o" }, img_gen: { default: "flux" } });
      expect(deck.waterfalls).toEqual({
        llm: { cheap: ["gpt-4o-mini"] },
        img_gen: { cheap: ["flux-schnell"] },
      });
    });

    it("keeps a judgment preset and a category it does not know with their raw type", async () => {
      execFileAsync.mockResolvedValue({
        stdout: JSON.stringify({
          success: true,
          presets: {
            llm: [{ name: "gpt-4o" }],
            judgment: [{ name: "judge-small" }],
            vendor_family: [{ name: "future-model" }],
          },
          aliases: { judgment: { default: "judge-small" } },
          waterfalls: {},
        }),
        stderr: "",
      });

      const deck = await runner.models();

      expect(deck.models).toEqual([
        { name: "gpt-4o", type: "llm" },
        { name: "judge-small", type: "judgment" },
        { name: "future-model", type: "vendor_family" },
      ]);
      expect(deck.aliases).toEqual({ judgment: { default: "judge-small" } });
    });

    it("forwards the judgment filter to pipelex-agent", async () => {
      execFileAsync.mockResolvedValue({ stdout: '{"success":true,"presets":{}}', stderr: "" });

      await runner.models("judgment");

      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args[args.indexOf("--type") + 1]).toBe("judgment");
    });

    it("passes a protocol-shaped ModelDeck through verbatim", async () => {
      execFileAsync.mockResolvedValue({
        stdout: JSON.stringify({
          models: [{ name: "gpt-4o", type: "llm" }],
          aliases: { llm: { best: "gpt-4o" } },
          waterfalls: {},
        }),
        stderr: "",
      });

      const deck = await runner.models();
      expect(deck.models).toEqual([{ name: "gpt-4o", type: "llm" }]);
      expect(deck.aliases).toEqual({ llm: { best: "gpt-4o" } });
    });

    it("passes a protocol-shaped deck carrying an unknown category through unchanged", async () => {
      const served = {
        models: [
          { name: "judge-small", type: "judgment" },
          { name: "future-model", type: "vendor_family" },
        ],
        aliases: { vendor_family: { default: "future-model" } },
        waterfalls: {},
      };
      execFileAsync.mockResolvedValue({ stdout: JSON.stringify(served), stderr: "" });

      const deck = await runner.models();

      expect(deck).toEqual(served);
    });
  });

  describe("validate", () => {
    it("runs `pipelex validate bundle` on the written contents and returns the minimal valid arm", async () => {
      execFileAsync.mockResolvedValue({ stdout: "", stderr: "" });

      const report = await runner.validate({ files: { "bundle.mthds": "domain = 'x'" } });

      expect(report).toEqual({ is_valid: true });
      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args[0]).toBe("validate");
      expect(args[1]).toBe("bundle");
      expect(args).not.toContain("--allow-signatures");
    });

    it("writes the tree under its tree paths into its own directory and hands pipelex that directory", async () => {
      execFileAsync.mockResolvedValue({ stdout: "", stderr: "" });

      await runner.validate({
        files: {
          "steps/other.mthds": "domain = 'other'",
          "bundle.mthds": BUNDLE,
          "funcs/f.py": "def f(): ...\n",
        },
      });

      expect(mockedWriteFileSync.mock.calls.map((call) => [call[0], call[1]])).toEqual([
        [`${METHOD_DIR}/steps/other.mthds`, "domain = 'other'"],
        [`${METHOD_DIR}/bundle.mthds`, BUNDLE],
        [`${METHOD_DIR}/funcs/f.py`, "def f(): ...\n"],
      ]);
      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args).toEqual(["validate", "bundle", METHOD_DIR]);
    });

    it("hands pipelex the root of a tree read from this machine, writing nothing", async () => {
      execFileAsync.mockResolvedValue({ stdout: "", stderr: "" });

      await runner.validate({ tree: onDiskTree("/work/acme", ["main.mthds", "funcs/f.py"]) });

      expect(mockedWriteFileSync).not.toHaveBeenCalled();
      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args).toEqual(["validate", "bundle", "/work/acme"]);
    });

    it("refuses an empty tree before calling the CLI, with the one empty-tree message", async () => {
      const err = await runner.validate({ files: {} }).catch((e: unknown) => e);
      expect((err as Error).message).toContain(EMPTY_METHOD_TREE_MESSAGE);
      expect((err as ProblemError).problem.params).toEqual({ argument: "files", reason: "empty" });
      expect(execFileAsync).not.toHaveBeenCalled();
    });

    it("passes --allow-signatures when requested", async () => {
      execFileAsync.mockResolvedValue({ stdout: "", stderr: "" });

      await runner.validate({ files: { "bundle.mthds": "domain = 'x'" } }, true);

      const args = execFileAsync.mock.calls[0]![1] as string[];
      expect(args).toContain("--allow-signatures");
    });

    it("throws with the pipelex stderr when validation fails", async () => {
      const failure = Object.assign(new Error("Command failed"), {
        stderr: "Pipe 'broken' references unknown concept",
        stdout: "",
      });
      execFileAsync.mockRejectedValue(failure);

      await expect(runner.validate({ files: { "bundle.mthds": "broken" } })).rejects.toThrow(
        /unknown concept/,
      );
    });
  });

  describe("version", () => {
    it("reads the pipelex version and the protocol version pipelex speaks from its handshake", async () => {
      execFileAsync.mockResolvedValue({
        stdout: "pipelex 0.83.0\nmthds-protocol 0.7.0\nmthds-standard 6.0.0\n",
        stderr: "",
      });

      const info = await runner.version();

      expect(info.implementation).toBe("pipelex");
      expect(info.implementation_version).toBe("0.83.0");
      expect(info.runtime_version).toBe("0.83.0");
      expect(info.runner_version).toBe("0.83.0");
      // pipelex's own protocol version, not the one this package follows.
      expect(info.protocol_version).toBe("0.7.0");
    });

    it("refuses a pipelex too old to report the protocol it speaks", async () => {
      execFileAsync.mockResolvedValue({ stdout: "0.32.0\n", stderr: "" });

      const err = await runner.version().catch((e: unknown) => e);
      expect((err as Error).message).toMatch(/0\.32\.0 does not report the MTHDS Protocol/);
      expect(err).toBeInstanceOf(ProblemError);
      expect((err as ProblemError).problem.code).toBe("client.tool_outdated");
      expect((err as ProblemError).problem.params).toEqual({ tool: "pipelex", version: "0.32.0" });
    });
  });

  // The basic `mthds run` CLI dispatches to `execute` (pipelex, blocking) — this
  // is the local-runner half of the protocol's execute/start split.
  describe("execute", () => {
    it("runs `pipelex run bundle` and reduces working memory to the {concept, content} wire shape", async () => {
      mockSpawnExit(0);
      mockedExistsSync.mockReturnValue(true);
      mockedReadFileSync.mockReturnValue(
        JSON.stringify({
          root: {
            main_stuff: {
              stuff_code: "s1",
              stuff_name: "main_stuff",
              concept: "hello.Greeting",
              content: { text: "hi" },
            },
          },
          aliases: { main_stuff: "main_stuff" },
        }),
      );

      const result = await runner.execute({ files: { "bundle.mthds": "bundle content" } });

      // With no bundle named, pipelex is handed the tree's directory and chooses the entry.
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 4)).toEqual(["run", "bundle", METHOD_DIR, "--working-memory-path"]);

      const root = (
        result.pipe_output as {
          working_memory: { root: Record<string, { concept: string; content: unknown }> };
        }
      ).working_memory.root;
      expect(root.main_stuff).toEqual({
        concept: "hello.Greeting",
        content: { text: "hi" },
      });
      expect(result.main_stuff_name).toBe("main_stuff");
    });

    it("passes a dependency's package-qualified crate key through as written", async () => {
      mockSpawnExit(0);
      mockedExistsSync.mockReturnValue(true);
      mockedReadFileSync.mockReturnValue(
        JSON.stringify({
          root: {
            clause: {
              stuff_code: "s1",
              concept: "github.com/acme/legal::legal.Clause",
              content: { text: "…" },
            },
          },
          aliases: {},
        }),
      );

      const result = await runner.execute({ files: { "bundle.mthds": "bundle content" } });

      const root = (
        result.pipe_output as {
          working_memory: { root: Record<string, { concept: string; content: unknown }> };
        }
      ).working_memory.root;
      expect(root.clause!.concept).toBe("github.com/acme/legal::legal.Clause");
    });

    it("passes a list result through with its gaps, each in the slot of its item", async () => {
      const content = [
        { readings: ["The meter reads 1204."] },
        {
          _absent: true,
          variable_name: "readings",
          kind: "not_attempted",
          reason: "This item was not started.",
          producing_pipe: "read_group",
        },
      ];
      mockSpawnExit(0);
      mockedExistsSync.mockReturnValue(true);
      mockedReadFileSync.mockReturnValue(
        JSON.stringify({ root: { readings: { concept: "notes.Reading", content } }, aliases: {} }),
      );

      const result = await runner.execute({ files: { "bundle.mthds": "bundle content" } });

      const root = (
        result.pipe_output as {
          working_memory: { root: Record<string, { concept: string; content: unknown }> };
        }
      ).working_memory.root;
      expect(root.readings!.content).toEqual(content);
    });

    // Since standard 2.1.0 a stuff names its concept by its crate key wherever it travels,
    // the working memory a run writes included, so the reduction has nothing to rebuild.
    it.each([
      [
        "the concept object a runtime older than 2.1.0 wrote",
        { code: "Greeting", domain_code: "hello" },
        "an object",
      ],
      ["no concept at all", undefined, "missing"],
      ["a null concept", null, "null"],
    ])(
      "refuses a stuff carrying %s in place of its ref string",
      async (_topic, concept, described) => {
        mockSpawnExit(0);
        mockedExistsSync.mockReturnValue(true);
        mockedReadFileSync.mockReturnValue(
          JSON.stringify({
            root: { main_stuff: { stuff_code: "s1", concept, content: { text: "hi" } } },
            aliases: { main_stuff: "main_stuff" },
          }),
        );

        await expect(
          runner.execute({ files: { "bundle.mthds": "bundle content" } }),
        ).rejects.toThrow(`pipelex wrote the stuff "main_stuff" whose "concept" is ${described}`);
      },
    );

    it("throws runtime.unexpected saying `pipelex exited with code N` when the CLI fails", async () => {
      mockSpawnExit(1);
      const err = await problemOf(runner.execute({ files: { "bundle.mthds": "bundle content" } }));
      expect(err.message).toMatch(/pipelex exited with code 1/);
      expect(err.problem.code).toBe("runtime.unexpected");
    });

    it.each([
      ["killed by the interrupt", null, "SIGINT"],
      ["exiting 130, having handled Ctrl-C", 130, null],
    ] as const)("reads a run %s as client.aborted", async (_topic, code, signal) => {
      mockSpawnExit(code, signal);
      const err = await problemOf(runner.execute({ files: { "bundle.mthds": "bundle content" } }));
      expect(err.problem.code).toBe("client.aborted");
    });

    it("reads a run stopped by another signal as runtime.unexpected naming the signal", async () => {
      mockSpawnExit(null, "SIGKILL");
      const err = await problemOf(runner.execute({ files: { "bundle.mthds": "bundle content" } }));
      expect(err.problem.code).toBe("runtime.unexpected");
      expect(err.message).toContain("stopped by the signal SIGKILL");
    });

    it("reads a stuff with no ref string as client.tool_outdated naming pipelex's version", async () => {
      mockSpawnExit(0);
      mockedExistsSync.mockReturnValue(true);
      mockedReadFileSync.mockReturnValue(
        JSON.stringify({ root: { main_stuff: { concept: { code: "X" } } }, aliases: {} }),
      );
      execFileAsync.mockResolvedValue({ stdout: "pipelex 0.40.0\n", stderr: "" });
      const err = await problemOf(runner.execute({ files: { "bundle.mthds": "bundle content" } }));
      expect(err.problem.code).toBe("client.tool_outdated");
      expect(err.problem.params).toEqual({ tool: "pipelex", version: "0.40.0" });
      execFileAsync.mockRejectedValue(new Error("gone"));
      const unknown = await problemOf(
        runner.execute({ files: { "bundle.mthds": "bundle content" } }),
      );
      expect(unknown.problem.params).toEqual({ tool: "pipelex", version: "unknown" });
    });

    it("names the version on the report's pipelex line, as version() reads it", async () => {
      mockSpawnExit(0);
      mockedExistsSync.mockReturnValue(true);
      mockedReadFileSync.mockReturnValue(
        JSON.stringify({ root: { main_stuff: { concept: { code: "X" } } }, aliases: {} }),
      );
      // The one parser of the report reads pipelex's own line, whatever line comes first.
      execFileAsync.mockResolvedValue({
        stdout: "mthds-protocol 2.0.0\npipelex 0.80.1\nmthds-standard 7.0.0\n",
        stderr: "",
      });
      const err = await problemOf(runner.execute({ files: { "bundle.mthds": "bundle content" } }));
      expect(err.problem.params).toEqual({ tool: "pipelex", version: "0.80.1" });
    });

    it("refuses a hash entry — the local runner keeps no blob store", async () => {
      await expect(
        runner.execute({
          files: { "m.mthds": BUNDLE, "big.bin": { sha256: "a".repeat(64), size: 3 } },
        }),
      ).rejects.toThrow(/no blob store/);
      expect(mockedSpawn).not.toHaveBeenCalled();
    });

    it("refuses a map holding a name no tree holds, which pipelex would read as the run's inputs", async () => {
      for (const key of ["inputs.json", ".env"]) {
        await expect(
          runner.execute({ files: { "bundle.mthds": BUNDLE, [key]: '{"leaked": true}' } }),
        ).rejects.toThrow(new RegExp(`'${key.replace(/\./g, "\\.")}', a name the membership rule`));
      }
      expect(mockedWriteFileSync).not.toHaveBeenCalled();
      expect(mockedSpawn).not.toHaveBeenCalled();
    });

    it("refuses files beside a tree, two forms of one method", async () => {
      await expect(
        runner.execute({
          files: { "m.mthds": BUNDLE },
          tree: {
            files: [],
            digest: `sha256:${"0".repeat(64)}`,
            readFile: () => Promise.resolve(new Uint8Array()),
          },
        }),
      ).rejects.toThrow(/mutually exclusive/i);
      expect(mockedSpawn).not.toHaveBeenCalled();
    });

    it("reads a tree in full and writes it to disk, text as text and other bytes as they are", async () => {
      mockSpawnExit(0);
      mockedExistsSync.mockReturnValue(true);
      mockedReadFileSync.mockReturnValue(JSON.stringify({ root: {}, aliases: {} }));
      const contents: Record<string, Uint8Array> = {
        "bundle.mthds": new TextEncoder().encode(BUNDLE),
        "images/logo.png": new Uint8Array([0x89, 0xff, 0x00]),
      };
      await runner.execute({
        tree: {
          files: Object.entries(contents).map(([path, bytes]) => ({
            path,
            size: bytes.length,
            sha256: "0".repeat(64),
          })),
          digest: `sha256:${"0".repeat(64)}`,
          readFile: (path) => Promise.resolve(contents[path]!),
        },
      });
      const written = new Map(mockedWriteFileSync.mock.calls.map((call) => [call[0], call[1]]));
      expect(written.get(`${METHOD_DIR}/bundle.mthds`)).toBe(BUNDLE);
      expect([...(written.get(`${METHOD_DIR}/images/logo.png`) as Uint8Array)]).toEqual([
        0x89, 0xff, 0x00,
      ]);
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 3)).toEqual(["run", "bundle", METHOD_DIR]);
    });

    it("writes a Base64 bundle decoded and lets pipelex choose the entry from the directory", async () => {
      mockSpawnExit(0);
      await runner.execute({
        files: {
          "a.mthds": 'domain = "a"',
          "b.mthds": { base64: Buffer.from(BUNDLE, "utf-8").toString("base64") },
        },
      });
      const written = new Map(mockedWriteFileSync.mock.calls.map((call) => [call[0], call[1]]));
      expect(
        Buffer.from(written.get(`${METHOD_DIR}/b.mthds`) as Uint8Array).toString("utf-8"),
      ).toBe(BUNDLE);
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 3)).toEqual(["run", "bundle", METHOD_DIR]);
    });

    it("hands pipelex the root of a tree read from this machine as it is, copying nothing", async () => {
      mockSpawnExit(0);
      await runner.execute({
        tree: onDiskTree("/work/acme", ["main.mthds", "funcs/f.py"]),
        pipe_code: "go",
      });
      expect(mockedWriteFileSync).not.toHaveBeenCalled();
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 5)).toEqual(["run", "bundle", "/work/acme", "--pipe", "go"]);
    });

    it("runs a named bundle of an on-disk tree with its root as the library", async () => {
      mockSpawnExit(0);
      await runner.execute({
        tree: onDiskTree("/work/acme", ["main.mthds", "steps/other.mthds"]),
        bundleMain: "steps/other.mthds",
      });
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 5)).toEqual([
        "run",
        "bundle",
        "/work/acme/steps/other.mthds",
        "-L",
        "/work/acme",
      ]);
    });

    it("runs a named bundle of an on-disk tree by its spelling on disk, not its NFC tree path", async () => {
      mockSpawnExit(0);
      const composed = "caf\u00e9.mthds";
      const decomposed = "cafe\u0301.mthds";
      await runner.execute({
        tree: onDiskTree("/work/acme", ["main.mthds", composed], { [composed]: decomposed }),
        bundleMain: composed,
      });
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 5)).toEqual([
        "run",
        "bundle",
        `/work/acme/${decomposed}`,
        "-L",
        "/work/acme",
      ]);
    });

    it("keeps the files a run writes outside the method's directory", async () => {
      mockSpawnExit(0);
      // A method holding files named like the run's own artifacts keeps them intact. No tree holds
      // an `inputs.json`, which the membership rule keeps out as a run's inputs file.
      await runner.execute({
        files: {
          "bundle.mthds": BUNDLE,
          "working_memory.json": "{}",
          "results/keep.txt": "kept",
        },
        inputs: { text: { concept: "native.Text", content: "hi" } },
      });
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      const after = (flag: string): string => spawnArgs[spawnArgs.indexOf(flag) + 1]!;
      expect(after("--inputs")).toBe("/tmp/mthds-test/inputs.json");
      expect(after("--working-memory-path")).toBe("/tmp/mthds-test/working_memory.json");
      expect(after("--output-dir")).toBe("/tmp/mthds-test/results");
      for (const artifact of [
        after("--inputs"),
        after("--working-memory-path"),
        after("--output-dir"),
      ]) {
        expect(artifact.startsWith(`${METHOD_DIR}/`)).toBe(false);
      }
      const writes = mockedWriteFileSync.mock.calls.map((call) => [call[0], call[1]]);
      expect(writes).toContainEqual([`${METHOD_DIR}/working_memory.json`, "{}"]);
      expect(writes).toContainEqual([
        "/tmp/mthds-test/inputs.json",
        JSON.stringify({ text: { concept: "native.Text", content: "hi" } }),
      ]);
    });

    it("refuses a bundleMain that is not a .mthds file of the tree, before running", async () => {
      await expect(
        runner.execute({ files: { "a.mthds": BUNDLE }, bundleMain: "missing.mthds" }),
      ).rejects.toThrow(/not a \.mthds file of the method's tree/);
      await expect(
        runner.execute({ files: { "a.mthds": BUNDLE, "f.py": "x" }, bundleMain: "f.py" }),
      ).rejects.toThrow(/not a \.mthds file of the method's tree/);
      expect(mockedSpawn).not.toHaveBeenCalled();
    });

    it("refuses an empty tree beside a pipe code with the one empty-tree message", async () => {
      await expect(runner.execute({ pipe_code: "go", files: {} })).rejects.toThrow(
        EMPTY_METHOD_TREE_MESSAGE,
      );
      expect(mockedSpawn).not.toHaveBeenCalled();
    });

    it("points `run bundle` at the caller-selected entrypoint (bundleMain)", async () => {
      mockSpawnExit(0);
      mockedExistsSync.mockReturnValue(true);
      mockedReadFileSync.mockReturnValue(JSON.stringify({ root: {}, aliases: {} }));
      await runner.execute({
        files: { "method_a.mthds": 'main_pipe = "a"', "method_b.mthds": 'main_pipe = "b"' },
        bundleMain: "method_b.mthds",
      });
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      // `run bundle <path> -L <dir>` — the selected method_b, with the tree as its library.
      expect(spawnArgs.slice(0, 5)).toEqual([
        "run",
        "bundle",
        `${METHOD_DIR}/method_b.mthds`,
        "-L",
        METHOD_DIR,
      ]);
    });

    // A dry run that never reaches pipelex is a real, paid run.
    it("forwards --dry-run, --mock-inputs and --local to `pipelex run`", async () => {
      mockSpawnExit(0);
      await runner.execute(
        { files: { "bundle.mthds": "bundle content" } },
        { dryRun: true, mockInputs: true, hosted: false },
      );
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs).toEqual(expect.arrayContaining(["--dry-run", "--mock-inputs", "--local"]));
      expect(spawnArgs).not.toContain("--hosted");
    });

    it("forwards --hosted to `pipelex run pipe`", async () => {
      mockSpawnExit(0);
      await runner.execute({ pipe_code: "echo" }, { hosted: true });
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 2)).toEqual(["run", "pipe"]);
      expect(spawnArgs.slice(-2)).toEqual(["--", "echo"]);
      expect(spawnArgs).toContain("--hosted");
      expect(spawnArgs).not.toContain("--local");
    });

    // The pipe code is the caller's: behind `--`, after every option and library directory,
    // pipelex reads it as the pipe to run whatever it holds.
    it("hands `pipelex run pipe` the pipe code last, behind --, after the library directories", async () => {
      mockSpawnExit(0);
      runner = new PipelexRunner(["/lib/a"]);
      await runner.execute({ pipe_code: "smoke.echo", inputs: { text: "hi" } }, { dryRun: true });
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      expect(spawnArgs.slice(0, 2)).toEqual(["run", "pipe"]);
      expect(spawnArgs.slice(-4)).toEqual(["-L", "/lib/a", "--", "smoke.echo"]);
      expect(spawnArgs.filter((arg) => arg === "--")).toHaveLength(1);
      expect(spawnArgs).toEqual(expect.arrayContaining(["--inputs", "--dry-run", "--output-dir"]));
    });

    // Every part is the standard's snake_case, `[a-z][a-z0-9_]*`, which pipelex reads the same way:
    // a doubled or trailing underscore is a valid part, though the manifest reader refuses it.
    it("accepts every pipe reference the standard's grammar admits", async () => {
      for (const pipeCode of [
        "echo",
        "step__2",
        "answer_",
        "smoke.echo",
        "legal.contracts.review",
        "legal__x.contracts_.answer",
        "dep->scoring.rank",
        "docproc->legal.contracts.extract_text",
      ]) {
        mockSpawnExit(0);
        await runner.execute({ pipe_code: pipeCode });
        expect((mockedSpawn.mock.lastCall![1] as string[]).at(-1)).toBe(pipeCode);
      }
    });

    it.each([
      ["-L", "an option of pipelex run pipe"],
      ["--output-dir=/elsewhere", "an option with its value"],
      ["-h", "a short flag"],
      ["Echo", "not snake_case"],
      ["smoke.", "a trailing dot"],
      ["smoke..echo", "an empty domain segment"],
      ["Bad-Alias->smoke.echo", "an alias that is not snake_case"],
      ["pkg->answer", "a package alias with no domain"],
      ["a->b->smoke.echo", "two package aliases"],
      ["_echo", "a leading underscore"],
      ["echo\n", "a trailing newline"],
      ["smoke echo", "a space"],
    ])("refuses the pipe code %j (%s) before running pipelex", async (pipeCode) => {
      mockSpawnExit(0);
      const err = await problemOf(runner.execute({ pipe_code: pipeCode }));
      expect(err.problem.code).toBe("client.argument_invalid");
      expect(err.problem.params).toEqual({ argument: "pipe_code", reason: "malformed" });
      expect(mockedSpawn).not.toHaveBeenCalled();
    });

    it("refuses a pipe code starting with a dash for `run bundle --pipe` too", async () => {
      mockSpawnExit(0);
      const err = await problemOf(
        runner.execute({ files: { "bundle.mthds": BUNDLE }, pipe_code: "-L" }),
      );
      expect(err.problem.params).toEqual({ argument: "pipe_code", reason: "malformed" });
      expect(mockedSpawn).not.toHaveBeenCalled();
    });

    it("adds no run flag when none is given, leaving `[run] execution` to pipelex", async () => {
      mockSpawnExit(0);
      await runner.execute({ files: { "bundle.mthds": "bundle content" } });
      const spawnArgs = mockedSpawn.mock.calls[0]![1] as string[];
      for (const flag of ["--dry-run", "--mock-inputs", "--hosted", "--local"]) {
        expect(spawnArgs).not.toContain(flag);
      }
    });
  });

  describe("validate — 0/1/2 exit-code policy", () => {
    it("returns the valid arm when the CLI exits 0", async () => {
      execFileAsync.mockResolvedValue({ stdout: "OK", stderr: "" });

      const result = await runner.validate({ files: { "bundle.mthds": "bundle content" } });

      expect(result).toEqual({ is_valid: true });
    });

    it("returns the invalid arm (a verdict, not a throw) when the CLI exits 1", async () => {
      const execError = Object.assign(new Error("nonzero"), {
        code: 1,
        stderr: "Bundle validation failed: undefined concept",
        stdout: "",
      });
      execFileAsync.mockRejectedValue(execError);

      const result = await runner.validate({ files: { "bundle.mthds": "bundle content" } });

      expect(result.is_valid).toBe(false);
      if (result.is_valid !== false) return;
      expect(result.message).toBe("Bundle validation failed.");
      // The CLI prints prose, not items, so the one item is the method not validating, stated by
      // what the CLI printed rather than by the registry's detail the verdict's problem states.
      expect(result.errors).toEqual([
        { code: "method.invalid", detail: "Bundle validation failed: undefined concept" },
      ]);
      expect(result.errors.every(isProblemItem)).toBe(true);
      expect(result.is_runnable).toBe(false);
    });

    it("throws on exit 2 (a no-verdict: setup / bad args / internal)", async () => {
      const execError = Object.assign(new Error("nonzero"), {
        code: 2,
        stderr: "Failed to validate: no .mthds bundle file found",
        stdout: "",
      });
      execFileAsync.mockRejectedValue(execError);

      const err = await problemOf(runner.validate({ files: { "bundle.mthds": "bundle content" } }));
      expect(err.message).toContain("Bundle validation failed");
      expect(err.message).toContain("no .mthds bundle file found");
      expect(err.problem.code).toBe("runtime.unexpected");
    });

    it("throws client.tool_missing on a spawn failure (code is a string like ENOENT — a no-verdict)", async () => {
      const execError = Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" });
      execFileAsync.mockRejectedValue(execError);

      const err = await problemOf(runner.validate({ files: { "bundle.mthds": "bundle content" } }));
      expect(err.problem.code).toBe("client.tool_missing");
      expect(err.problem.params).toEqual({ tool: "pipelex" });
    });
  });

  describe("health", () => {
    it("runs pipelex doctor with a time limit", async () => {
      execFileAsync.mockResolvedValue({ stdout: "", stderr: "" });
      await expect(runner.health()).resolves.toEqual({ status: "ok" });
      const options = execFileAsync.mock.calls[0]![2] as { timeout?: number };
      expect(execFileAsync.mock.calls[0]![1]).toContain("doctor");
      expect(options.timeout).toBe(10_000);
    });

    it.each([
      ["pipelex missing", { code: "ENOENT" }, "client.tool_missing"],
      ["doctor out of time", { killed: true, signal: "SIGTERM", code: null }, "client.timeout"],
      ["doctor finding issues", { code: 1, stderr: "Missing API key" }, "runtime.misconfigured"],
      ["doctor failing otherwise", { code: 2, stderr: "No such option" }, "runtime.unexpected"],
    ])("reads %s as %s", async (_topic, failure, code) => {
      execFileAsync.mockRejectedValue(Object.assign(new Error("Command failed"), failure));
      const err = await problemOf(runner.health());
      expect(err.problem.code).toBe(code);
    });

    it("names the time limit of a health check out of time", async () => {
      execFileAsync.mockRejectedValue(
        Object.assign(new Error("Command failed"), { killed: true, signal: "SIGTERM", code: null }),
      );
      const err = await problemOf(runner.health());
      expect(err.problem.params).toEqual({ seconds: 10 });
    });

    it("lets doctor print a full report, far past execFile's default of one MiB", async () => {
      execFileAsync.mockResolvedValue({ stdout: "", stderr: "" });
      await runner.health();
      const options = execFileAsync.mock.calls[0]![2] as { maxBuffer?: number };
      expect(options.maxBuffer).toBeGreaterThanOrEqual(16 * 1024 * 1024);
    });

    // execFile kills a child printing past maxBuffer, as it kills one out of time, so the kill
    // alone does not say which: the error's code does.
    it.each([
      ["as Node raises it", {}],
      ["even when the error says the child was killed", { killed: true, signal: "SIGTERM" }],
    ])("reads doctor printing past the limit as runtime.unexpected, %s", async (_topic, extra) => {
      execFileAsync.mockRejectedValue(
        Object.assign(new Error("stdout maxBuffer length exceeded"), {
          code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER",
          stdout: "check ".repeat(1000),
          ...extra,
        }),
      );
      const err = await problemOf(runner.health());
      expect(err.problem.code).toBe("runtime.unexpected");
      expect(err.message).toContain("pipelex doctor printed more than");
      expect(err.message).toContain("stdout maxBuffer length exceeded");
      expect(err.message).not.toContain("check check");
    });

    // `component` is operator-only: the problem leaves it out of its params, and carries the step
    // of a reader other than the operator, the one step that names it, so the caller reads no
    // component and learns what to correct from what doctor printed.
    it("names no component on doctor finding issues, its message quoting what doctor printed", async () => {
      execFileAsync.mockRejectedValue(
        Object.assign(new Error("Command failed"), { code: 1, stderr: "Missing API key" }),
      );
      const err = await problemOf(runner.health());
      expect(err.problem.code).toBe("runtime.misconfigured");
      expect(err.problem.params).toEqual({});
      expect(err.problem.next_step).toEqual({
        kind: "report",
        detail: "Report this to whoever runs the runtime.",
      });
      expect(JSON.stringify(err.problem)).not.toContain("'pipelex'");
      expect(err.problem.message).toBe("pipelex doctor found issues:\nMissing API key");
    });
  });

  describe("pipelex-agent failures", () => {
    it("relays the problem pipelex-agent printed on stderr", async () => {
      const printed = {
        type: "https://mthds.ai/errors/model.unknown",
        code: "model.unknown",
        title: "Unknown model",
        detail: "The model 'gpt-9' is not in the model deck.",
        domain: "method",
        retry: "no",
        next_step: { kind: "fix", detail: "Pick a model the deck lists." },
      };
      execFileAsync.mockRejectedValue(
        Object.assign(new Error("Command failed"), { code: 1, stderr: JSON.stringify(printed) }),
      );
      const err = await problemOf(runner.checkModel({ reference: "gpt-9", type: "llm" }));
      expect(err.problem).toEqual(printed);
    });

    it("reads a failure that printed no problem as runtime.unexpected with what it printed", async () => {
      execFileAsync.mockRejectedValue(
        Object.assign(new Error("Command failed"), { code: 1, stderr: "Traceback: boom" }),
      );
      const err = await problemOf(runner.models());
      expect(err.problem.code).toBe("runtime.unexpected");
      expect(err.message).toContain("Traceback: boom");
    });

    it("reads pipelex-agent missing as client.tool_missing", async () => {
      execFileAsync.mockRejectedValue(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" }));
      const err = await problemOf(runner.models());
      expect(err.problem.params).toEqual({ tool: "pipelex-agent" });
    });

    it("reads pipelex missing on --version as client.tool_missing", async () => {
      execFileAsync.mockRejectedValue(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" }));
      const err = await problemOf(runner.version());
      expect(err.problem).toMatchObject({
        code: "client.tool_missing",
        params: { tool: "pipelex" },
      });
    });
  });
});
