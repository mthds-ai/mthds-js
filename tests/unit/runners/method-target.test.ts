/**
 * What a `run`, `validate` or `inputs` command line sends: one method tree, and the bundle it named
 * in it (`src/runners/method-target.ts`).
 */

import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  INLINE_CONTENT_TREE_PATH,
  MethodTargetError,
  resolveMethodTarget,
} from "../../../src/runners/method-target.js";
import { TreeLimitExceededError } from "../../../src/method-tree/exceptions.js";
import { listMethodTree } from "../../../src/method-tree/lister.js";
import { ProblemError } from "../../../src/problems/errors.js";
import { fake } from "../../support/fake-secrets.js";

let scratch: string;

function write(relative: string, content: string): string {
  const path = join(scratch, relative);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
  return path;
}

function treePaths(resolved: Awaited<ReturnType<typeof resolveMethodTarget>>): string[] {
  if (!("tree" in resolved.method)) throw new Error("expected a tree");
  return resolved.method.tree.files.map((file) => file.path);
}

beforeEach(() => {
  scratch = realpathSync(mkdtempSync(join(tmpdir(), "mthds-method-target-")));
});

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("resolveMethodTarget", () => {
  it("lists a directory as its tree, with no entry", async () => {
    write("m/bundle.mthds", "domain = 'm'\nmain_pipe = 'run'\n");
    write("m/funcs/f.py", "def f(): ...\n");
    const resolved = await resolveMethodTarget({ path: join(scratch, "m") }, []);
    expect(treePaths(resolved)).toEqual(["bundle.mthds", "funcs/f.py"]);
    expect(resolved.entry).toBeNull();
    expect(resolved.entryMainPipe).toBeUndefined();
    expect(resolved.entryPipeRef).toBeUndefined();
  });

  it("sends a .mthds file alone, with no manifest above it, as a one-file tree", async () => {
    const file = write("m/child.mthds", "domain = 'm'\nmain_pipe = 'child_run'\n");
    write("m/funcs/f.py", "def f(): ...\n");
    const resolved = await resolveMethodTarget({ path: file }, []);
    expect(treePaths(resolved)).toEqual(["child.mthds"]);
    expect(resolved.entry).toBe("child.mthds");
    expect(resolved.entryMainPipe).toBe("child_run");
    expect(resolved.entryPipeRef).toBe("m.child_run");
  });

  it("sends a .mthds file under a METHODS.toml in its manifest's tree, the file as entry", async () => {
    write("pkg/METHODS.toml", "[package]\nname = 'pkg'\n");
    write("pkg/bundle.mthds", "domain = 'pkg'\n");
    const file = write("pkg/steps/step.mthds", "domain = 'pkg'\nmain_pipe = 'step'\n");
    const resolved = await resolveMethodTarget({ path: file }, [join(scratch, "pkg")]);
    expect(treePaths(resolved)).toEqual(["METHODS.toml", "bundle.mthds", "steps/step.mthds"]);
    expect(resolved.entry).toBe("steps/step.mthds");
    expect(resolved.entryMainPipe).toBe("step");
    expect(resolved.entryPipeRef).toBe("pkg.step");
  });

  it("qualifies a named bundle's main_pipe only when it declares both its domain and main_pipe", async () => {
    const noMainPipe = await resolveMethodTarget({ content: "domain = 'x'\n" }, []);
    expect(noMainPipe.entryMainPipe).toBeUndefined();
    expect(noMainPipe.entryPipeRef).toBeUndefined();
    const unreadable = await resolveMethodTarget({ content: "main_pipe = 'go'\n[oops\n" }, []);
    expect(unreadable.entryPipeRef).toBeUndefined();
  });

  it("reads an empty main_pipe as none, and qualifies nothing with an empty domain", async () => {
    const emptyMainPipe = await resolveMethodTarget(
      { content: "domain = 'demo'\nmain_pipe = ''\n" },
      [],
    );
    expect(emptyMainPipe.entryMainPipe).toBeUndefined();
    expect(emptyMainPipe.entryPipeRef).toBeUndefined();
    const emptyDomain = await resolveMethodTarget(
      { content: "domain = ''\nmain_pipe = 'go'\n" },
      [],
    );
    expect(emptyDomain.entryMainPipe).toBe("go");
    expect(emptyDomain.entryPipeRef).toBeUndefined();
  });

  it("roots a lone file at a library directory holding it, so the files beside it travel", async () => {
    const file = write("m/sub/child.mthds", "domain = 'm'\nmain_pipe = 'child_run'\n");
    write("m/root.mthds", "domain = 'm'\n");
    write("m/funcs/f.py", "def f(): ...\n");
    const resolved = await resolveMethodTarget({ path: file }, [join(scratch, "m")]);
    expect(treePaths(resolved)).toEqual(["funcs/f.py", "root.mthds", "sub/child.mthds"]);
    expect(resolved.entry).toBe("sub/child.mthds");
  });

  it("refuses a library directory outside the tree's root", async () => {
    write("m/bundle.mthds", "domain = 'm'\n");
    write("lib/other.mthds", "domain = 'lib'\n");
    await expect(
      resolveMethodTarget({ path: join(scratch, "m") }, [join(scratch, "lib")]),
    ).rejects.toThrow(MethodTargetError);
  });

  it("refuses a library directory that does not hold a lone file", async () => {
    const file = write("m/bundle.mthds", "domain = 'm'\n");
    write("lib/other.mthds", "domain = 'lib'\n");
    await expect(resolveMethodTarget({ path: file }, [join(scratch, "lib")])).rejects.toThrow(
      /named alone/,
    );
  });

  it.each([
    ["outermost first", ["m", "m/sub"]],
    ["outermost last", ["m/sub", "m"]],
  ])(
    "roots a lone file at the outermost library directory holding it, whatever the order (%s)",
    async (_order, dirs) => {
      const file = write("m/sub/child.mthds", "domain = 'm'\nmain_pipe = 'child_run'\n");
      write("m/root.mthds", "domain = 'm'\n");
      write("m/funcs/f.py", "def f(): ...\n");
      const resolved = await resolveMethodTarget(
        { path: file },
        dirs.map((dir) => join(scratch, dir)),
      );
      expect(treePaths(resolved)).toEqual(["funcs/f.py", "root.mthds", "sub/child.mthds"]);
      expect(resolved.entry).toBe("sub/child.mthds");
    },
  );

  it.each([
    ["before", ["lib", "m"]],
    ["after", ["m", "lib"]],
  ])(
    "refuses a library directory outside the tree a lone file is rooted at, given %s it",
    async (_order, dirs) => {
      const file = write("m/bundle.mthds", "domain = 'm'\n");
      write("lib/other.mthds", "domain = 'lib'\n");
      await expect(
        resolveMethodTarget(
          { path: file },
          dirs.map((dir) => join(scratch, dir)),
        ),
      ).rejects.toThrow(/outside that tree/);
    },
  );

  it("stops listing at the first limit passed", async () => {
    write("m/bundle.mthds", "domain = 'm'\n");
    write("m/a.txt", "a");
    write("m/b.txt", "b");
    await expect(
      resolveMethodTarget({ path: join(scratch, "m") }, [], { maxFileCount: 2 }),
    ).rejects.toThrow(TreeLimitExceededError);
  });

  it("refuses a file that is not a .mthds file as the command line's mistake", async () => {
    const notes = write("notes.txt", "not a bundle");
    await expect(resolveMethodTarget({ path: notes }, [])).rejects.toThrow(MethodTargetError);
  });

  it("refuses a tree holding no .mthds file", async () => {
    write("m/README.md", "nothing to run");
    await expect(resolveMethodTarget({ path: join(scratch, "m") }, [])).rejects.toThrow(
      /holds no \.mthds file/,
    );
  });

  it("sends inline content as a one-file tree of its own, library directories not applying to it", async () => {
    const resolved = await resolveMethodTarget({ content: "domain = 'x'\nmain_pipe = 'go'\n" }, []);
    expect(resolved.method).toEqual({
      files: { [INLINE_CONTENT_TREE_PATH]: "domain = 'x'\nmain_pipe = 'go'\n" },
    });
    expect(resolved.entry).toBe(INLINE_CONTENT_TREE_PATH);
    expect(resolved.entryMainPipe).toBe("go");
    expect(resolved.entryPipeRef).toBe("x.go");
    write("lib/other.mthds", "domain = 'lib'\n");
    const withLibrary = await resolveMethodTarget({ content: "domain = 'x'" }, [
      join(scratch, "lib"),
    ]);
    expect(withLibrary.method).toEqual({ files: { [INLINE_CONTENT_TREE_PATH]: "domain = 'x'" } });
  });
});

describe("resolveMethodTarget screens the method for secret files", () => {
  /** A method of a manifest, a bundle and a helper, with nothing in it that looks like a secret. */
  function writeMethod(): string {
    write("m/METHODS.toml", "[package]\nname = 'm'\n");
    write("m/funcs/f.py", "def f(): ...\n");
    return write("m/steps/step.mthds", "domain = 'm'\nmain_pipe = 'step'\n");
  }

  it("leaves them out, the tree reading as one that never held them, its entry kept", async () => {
    const file = writeMethod();
    const clean = await listMethodTree(join(scratch, "m"));
    write("m/credentials.json", "{}\n");
    write("m/funcs/client.py", `KEY = "${fake.aws}"\n`);

    const resolved = await resolveMethodTarget({ path: file }, []);

    if (!("tree" in resolved.method)) throw new Error("expected a tree");
    const { tree } = resolved.method;
    expect(tree.files).toEqual(clean.files);
    expect(tree.digest).toBe(clean.digest);
    expect(resolved.withheld).toEqual([
      { path: "credentials.json", reason: "it is named like a credentials file" },
      { path: "funcs/client.py", reason: "it holds an AWS access key id" },
    ]);
    expect(resolved.entry).toBe("steps/step.mthds");
    expect(resolved.entryPipeRef).toBe("m.step");
    expect(Buffer.from(await tree.readFile("funcs/f.py")).toString()).toBe("def f(): ...\n");
    await expect(tree.readFile("credentials.json")).rejects.toThrow(/left out/);
  });

  it("leaves them out of the tree a library directory roots", async () => {
    const file = write("m/sub/child.mthds", "domain = 'm'\nmain_pipe = 'run'\n");
    write("m/id_rsa", "x\n");
    const resolved = await resolveMethodTarget({ path: file }, [join(scratch, "m")]);
    expect(treePaths(resolved)).toEqual(["sub/child.mthds"]);
    expect(resolved.withheld.map((finding) => finding.path)).toEqual(["id_rsa"]);
  });

  it("refuses a file changed after it was screened, rather than send what nobody screened", async () => {
    writeMethod();
    write("m/credentials.json", "{}\n");
    const resolved = await resolveMethodTarget({ path: join(scratch, "m") }, []);
    write("m/funcs/f.py", `KEY = "${fake.aws}"\n`);
    if (!("tree" in resolved.method)) throw new Error("expected a tree");
    await expect(resolved.method.tree.readFile("funcs/f.py")).rejects.toThrow(/changed since/);
  });

  it.each([
    ["the root manifest", "METHODS.toml", "[package]\nname = 'm'\n"],
    ["a bundle the command did not name", "other.mthds", "domain = 'm'\n"],
  ])("refuses the method when %s holds a key, naming the file alone", async (_w, path, text) => {
    const file = writeMethod();
    write("m/credentials.json", "{}\n");
    write(`m/${path}`, `${text}# ${fake.github}\n`);

    const refusal = await resolveMethodTarget({ path: file }, []).catch((err: unknown) => err);

    expect(refusal).toBeInstanceOf(ProblemError);
    const { problem } = refusal as ProblemError;
    expect(problem).toMatchObject({
      code: "client.argument_invalid",
      params: { argument: "target", reason: "secret_in_method" },
    });
    expect(problem.message).toContain(`'${path}' (it holds a GitHub token)`);
    expect(problem.message).not.toContain("credentials.json");
    expect(JSON.stringify(problem)).not.toContain(fake.github);
  });

  it("leaves a method that stays on this machine whole, whatever it holds", async () => {
    writeMethod();
    write("m/credentials.json", "{}\n");
    write("m/other.mthds", `domain = 'm'\n# ${fake.github}\n`);
    const resolved = await resolveMethodTarget(
      { path: join(scratch, "m") },
      [],
      {},
      {
        screenSecrets: false,
      },
    );
    expect(treePaths(resolved)).toContain("credentials.json");
    expect(resolved.withheld).toEqual([]);
  });
});
