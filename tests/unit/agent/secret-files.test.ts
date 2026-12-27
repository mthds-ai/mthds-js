import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Command } from "commander";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerApiRunnerCommands } from "../../../src/agent/commands/api-commands.js";
import { chooseErrorFormat } from "../../../src/agent/output.js";
import { sha256Hex, treeDigest } from "../../../src/method-tree/digest.js";
import { MthdsApiClient } from "../../../src/runners/api/client.js";
import { fake } from "../../support/fake-secrets.js";

// On the API runner, a secret file left in a method's folder stays on the machine, and the agent
// is told its name and the reason: in a warning when the command succeeds, and in the failure's
// own document when it fails, which stays the only one on stderr. A bundle or the manifest is read
// by every run and validation, so one that looks like a secret refuses the command instead.

const BUNDLE = 'domain = "demo"\nmain_pipe = "main"\n';
const MANIFEST = '[package]\nname = "demo"\n';
const HELPER = "def total(items):\n    return sum(items)\n";

const WITHHELD = [
  { path: "credentials.json", reason: "it is named like a credentials file" },
  {
    path: "deploy/signing.key",
    reason: "it is named like a key file (.key), and is no zip archive as a Keynote deck is",
  },
  { path: "funcs/client.py", reason: "it holds an AWS access key id" },
];
const SENT = { "METHODS.toml": MANIFEST, "bundle.mthds": BUNDLE, "funcs/helper.py": HELPER };

const PIPE_IO_ANSWER = {
  is_valid: true,
  pipe_ref: "demo.main",
  pipe_io_contracts: {},
  input_form: { "demo.main": { fields: [] } },
  output_form: {},
  default_pipe_ref: "demo.main",
  pending_signatures: [],
  is_runnable: true,
};
const VALID = { is_valid: true, message: "ok", pending_signatures: [], is_runnable: true };
const INVALID = {
  is_valid: false,
  message: "bad bundle",
  errors: [{ code: "method.concept_unresolved", detail: "The concept is undeclared." }],
  pending_signatures: [],
  is_runnable: false,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("mthds-agent keeps a method's secret files on the machine", () => {
  let method: string;
  let stderrSpy: ReturnType<typeof vi.spyOn>;
  let requests: { url: string; text: string; body: Record<string, unknown> }[];
  let answer: (url: string) => Response;
  let handshake: Record<string, unknown>;

  function write(treePath: string, content: string): void {
    const path = join(method, treePath);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }

  beforeEach(() => {
    method = realpathSync(mkdtempSync(join(tmpdir(), "agent-secret-files-")));
    write("METHODS.toml", MANIFEST);
    write("bundle.mthds", BUNDLE);
    write("funcs/helper.py", HELPER);
    write("funcs/client.py", `KEY = "${fake.aws}"\n`);
    write("credentials.json", '{"password": "hunter2"}\n');
    write("deploy/signing.key", "0123456789\n");

    chooseErrorFormat("json");
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    stderrSpy = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("__exit__");
    }) as never);

    requests = [];
    handshake = { protocol_version: "1.0.0" };
    answer = (url) =>
      url.endsWith("/start")
        ? json({ pipeline_run_id: "run-1", state: "STARTED" }, 202)
        : json(url.endsWith("/pipe-io") ? PIPE_IO_ANSWER : VALID);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/version")) return json(handshake);
      const text = String(init?.body);
      requests.push({ url, text, body: JSON.parse(text) as Record<string, unknown> });
      return answer(url);
    });
  });

  afterEach(() => {
    chooseErrorFormat(undefined);
    vi.restoreAllMocks();
    rmSync(method, { recursive: true, force: true });
  });

  async function agent(...args: string[]): Promise<void> {
    const program = new Command()
      .option(
        "-L, --library-dir <dir>",
        "Additional library directory",
        (value: string, previous: string[]) => [...previous, resolve(value)],
        [] as string[],
      )
      .enablePositionalOptions()
      .exitOverride();
    registerApiRunnerCommands(
      program,
      () => new MthdsApiClient({ baseUrl: "http://localhost:8081", apiKey: "test" }),
    );
    await program.parseAsync(args, { from: "user" });
  }

  function stderrText(): string {
    return stderrSpy.mock.calls.map((call: unknown[]) => String(call[0])).join("");
  }

  function firstStderrJson(): Record<string, unknown> {
    return JSON.parse(String(stderrSpy.mock.calls[0]![0])) as Record<string, unknown>;
  }

  const bundle = (): string => join(method, "bundle.mthds");
  const COMMANDS: [string, () => string[]][] = [
    ["validate bundle", () => ["validate", "bundle", method, "--format", "json"]],
    ["validate pipe", () => ["validate", "pipe", bundle(), "--format", "json"]],
    ["inputs bundle", () => ["inputs", "bundle", method]],
    ["inputs pipe", () => ["inputs", "pipe", bundle()]],
    ["run start", () => ["run", "start", method]],
  ];

  it.each(COMMANDS)("%s sends the tree without them and names each one", async (_name, args) => {
    await agent(...args());

    expect(requests).toHaveLength(1);
    expect(requests[0]!.body.files).toEqual(SENT);
    expect(stderrSpy).toHaveBeenCalledTimes(1);
    const warning = firstStderrJson();
    expect(warning).toMatchObject({ warning: true, withheld_files: WITHHELD });
    for (const file of WITHHELD) {
      expect(String(warning.message)).toContain(`'${file.path}' (${file.reason})`);
    }
    expect(stderrText()).not.toContain(fake.aws);
    expect(stderrText()).not.toContain("hunter2");
  });

  it.each(COMMANDS)("%s names them in its failure's one document", async (_name, args) => {
    answer = () => json({ detail: "boom" }, 500);

    await expect(agent(...args())).rejects.toThrow("__exit__");

    // The stubbed exit throws, so later writes are the stub's echo; the first is the envelope.
    expect(firstStderrJson()).toMatchObject({ withheld_files: WITHHELD });
    expect(firstStderrJson()).toHaveProperty("code");
    expect(stderrText()).not.toContain('"warning"');
  });

  it.each(COMMANDS)("%s refuses a bundle holding a key, sending nothing", async (_name, args) => {
    write("steps/step.mthds", `domain = "demo"\n# ${fake.github}\n`);

    await expect(agent(...args())).rejects.toThrow("__exit__");

    expect(requests).toHaveLength(0);
    const problem = firstStderrJson();
    expect(problem).toMatchObject({
      code: "client.argument_invalid",
      params: { argument: "target", reason: "secret_in_method" },
    });
    expect(String(problem.message)).toContain("'steps/step.mthds' (it holds a GitHub token)");
    expect(stderrText()).not.toContain(fake.github);
  });

  it.each([COMMANDS[0]!, COMMANDS[2]!])(
    "%s names them beside an invalid verdict's items",
    async (_name, args) => {
      answer = () => json(INVALID);

      await expect(agent(...args())).rejects.toThrow("__exit__");

      expect(firstStderrJson()).toMatchObject({
        code: "method.invalid",
        is_valid: false,
        withheld_files: WITHHELD,
      });
    },
  );

  it.each([
    ["the runner rendered", { ...INVALID, rendered_markdown: "# Validation failed\n" }],
    ["this CLI renders", INVALID],
  ])("names them after an invalid verdict %s as Markdown", async (_what, verdict) => {
    answer = () => json(verdict);
    chooseErrorFormat("markdown");

    await expect(agent("validate", "bundle", method, "--error-format", "markdown")).rejects.toThrow(
      "__exit__",
    );

    const written = String(stderrSpy.mock.calls[0]![0]);
    expect(written).toContain("### Files not sent");
    for (const file of WITHHELD) expect(written).toContain(`- \`${file.path}\`: ${file.reason}`);
  });

  it("warns in one Markdown line when the error stream is Markdown", async () => {
    chooseErrorFormat("markdown");
    await agent("validate", "bundle", method, "--error-format", "markdown");

    expect(stderrSpy).toHaveBeenCalledTimes(1);
    expect(stderrText()).toMatch(/^> \*\*Warning\*\*: [^\n]+\n$/);
    expect(stderrText()).toContain("'credentials.json'");
  });

  it("refuses inline --content holding a key, sending nothing", async () => {
    await expect(
      agent("validate", "bundle", "--content", `${BUNDLE}# ${fake.github}\n`),
    ).rejects.toThrow("__exit__");

    expect(requests).toHaveLength(0);
    expect(firstStderrJson()).toMatchObject({ params: { reason: "secret_in_method" } });
    expect(String(firstStderrJson().message)).toContain("--content");
  });

  it("neither offers nor uploads their blobs when the tree travels by hash, under its own digest", async () => {
    const table = `${"row\n".repeat(80_000)}`;
    write("data/table.csv", table);
    handshake = { protocol_version: "1.0.0", blob_store: true };
    answer = (url) => (url.endsWith("/blobs/missing") ? json({ missing: [] }) : json(VALID));

    await agent("validate", "bundle", method, "--format", "json");

    const sent = Object.entries({ ...SENT, "data/table.csv": table }).map(([path, text]) => ({
      path,
      size: Buffer.byteLength(text),
      sha256: sha256Hex(text),
    }));
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
      "/v1/blobs/missing",
      "/v1/validate",
    ]);
    const blobs = requests[0]!.body.blobs as { sha256: string }[];
    expect(requests[0]!.body.digest).toBe(treeDigest(sent));
    expect(blobs.map((blob) => blob.sha256).sort()).toEqual(sent.map((f) => f.sha256).sort());
    expect(requests[1]!.body.files).toEqual(
      Object.fromEntries(sent.map(({ path, size, sha256 }) => [path, { size, sha256 }])),
    );
  });
});
