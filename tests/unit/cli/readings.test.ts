import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { printReadings } from "../../../src/cli/commands/readings.js";
import type { MethodReadings } from "../../../src/readings/index.js";

let workspace: string;
let written: string;

const PIPES = `
domain = "t"
main_pipe = "a"
[pipe.a]
type = "PipeLLM"
description = "A"
inputs = { topic = "Text" }
output = "Text"
prompt = "@topic"
`;

const MORE_PIPES = `
domain = "t"
[pipe.b]
type = "PipeLLM"
description = "B"
inputs = { topic = "Text" }
output = "Text"
prompt = "@topic"
`;

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "mthds-readings-"));
  written = "";
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    written += String(chunk);
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(workspace, { recursive: true, force: true });
});

describe("mthds readings", () => {
  it("prints the readings of a lone .mthds file as JSON", async () => {
    writeFileSync(join(workspace, "a.mthds"), PIPES);
    await printReadings(join(workspace, "a.mthds"), {});
    const readings = JSON.parse(written) as MethodReadings;
    expect(readings.standardVersion).toBe("13.0.0");
    expect(readings.mainPipe).toBe("t.a");
    expect(readings.sites["t.a"].stage).toEqual({
      value: "drafting",
      source: { from: "derived", rule: "stage.writes-main-output" },
    });
    expect(readings.inputs[0].role.source).toEqual({ from: "derived", rule: "role.first-input" });
  });

  it("reads every bundle of a method directory, from the main pipe its manifest names", async () => {
    writeFileSync(join(workspace, "METHODS.toml"), '[package]\nmain_pipe = "b"\n');
    writeFileSync(join(workspace, "a.mthds"), PIPES);
    writeFileSync(join(workspace, "b.mthds"), MORE_PIPES);
    await printReadings(workspace, {});
    const readings = JSON.parse(written) as MethodReadings;
    expect(readings.mainPipe).toBe("t.b");
    expect(Object.keys(readings.pipes).sort()).toEqual(["t.a", "t.b"]);
  });

  it("finds a bare main pipe the manifest names in another bundle's domain", async () => {
    writeFileSync(join(workspace, "METHODS.toml"), '[package]\nmain_pipe = "entry"\n');
    writeFileSync(join(workspace, "a.mthds"), PIPES);
    writeFileSync(
      join(workspace, "b.mthds"),
      'domain = "other"\n[pipe.entry]\ntype = "PipeLLM"\ndescription = "E"\ninputs = { doc = "Document" }\noutput = "Text"\nprompt = "@doc"\n',
    );
    await printReadings(workspace, {});
    const readings = JSON.parse(written) as MethodReadings;
    expect(readings.mainPipe).toBe("other.entry");
    expect(readings.diagnostics).toEqual([]);
  });

  it("reads from the main pipe the caller names", async () => {
    writeFileSync(join(workspace, "a.mthds"), PIPES + MORE_PIPES.replace('domain = "t"', ""));
    await printReadings(join(workspace, "a.mthds"), { mainPipe: "b" });
    expect((JSON.parse(written) as MethodReadings).mainPipe).toBe("t.b");
  });
});
