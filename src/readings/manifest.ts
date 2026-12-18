/**
 * The main pipe a method's manifest (`METHODS.toml`) names, resolved as a runner resolves it
 * (docs/readings.md, "The main pipe a manifest names"), so that the readings start from the pipe
 * a run would start from, and from no pipe where a run would be refused.
 */

import { parse as parseToml } from "smol-toml";
import { readMethodDecls, tomlErrorSummary, type MethodDecls } from "./bundles.js";
import type { MthdsBundleText, ReadingsDiagnostic } from "./types.js";

const MANIFEST = "METHODS.toml";

/** The main pipe a manifest names, and what reading it met. */
export interface ManifestMainPipe {
  /** The main pipe as `domain.code`, or `null` where a run would have none: no entry. */
  mainPipe: string | null;
  /** Why there is no entry, when there is none. */
  diagnostics: ReadingsDiagnostic[];
}

const isTable = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * The domains whose `[exports.<domain>]` table lists a pipe code under `pipes`, a nested table
 * naming the dotted domain path (`[exports.legal.contracts]` is the domain `legal.contracts`),
 * in the order the tables are written. Iterative, so no depth of nesting exhausts the stack.
 */
function exportingDomains(exports: unknown, code: string): string[] {
  const domains: string[] = [];
  const pending: { table: unknown; prefix: string }[] = [{ table: exports, prefix: "" }];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!isTable(next.table)) continue;
    const children: { table: unknown; prefix: string }[] = [];
    for (const [key, value] of Object.entries(next.table)) {
      if (!isTable(value)) continue;
      const domain = next.prefix === "" ? key : `${next.prefix}.${key}`;
      const pipes = value["pipes"];
      if (Array.isArray(pipes) && pipes.includes(code)) domains.push(domain);
      children.push({ table: value, prefix: domain });
    }
    // Popped in written order.
    for (let index = children.length - 1; index >= 0; index -= 1) pending.push(children[index]);
  }
  return domains;
}

const noEntry = (
  severity: ReadingsDiagnostic["severity"],
  code: string,
  message: string,
): ManifestMainPipe => ({ mainPipe: null, diagnostics: [{ severity, code, message }] });

/** The main pipe a manifest names, against a method's declarations already read. */
export function manifestMainPipe(manifestToml: string, decls: MethodDecls): ManifestMainPipe {
  let manifest: Record<string, unknown>;
  try {
    manifest = parseToml(manifestToml);
  } catch (error) {
    return noEntry(
      "error",
      "invalid-manifest",
      `${MANIFEST} cannot be read: ${tomlErrorSummary(error)}; the method has no main pipe`,
    );
  }
  const pkg = manifest["package"];
  if (pkg !== undefined && !isTable(pkg))
    return noEntry(
      "error",
      "invalid-manifest",
      `${MANIFEST}'s [package] is not a table; the method has no main pipe`,
    );
  const mainPipe = pkg?.["main_pipe"];
  if (mainPipe === undefined)
    return noEntry(
      "warning",
      "missing-main-pipe",
      `${MANIFEST} declares no main_pipe, so the method has no pipe to start at; every pipe reads as the main pipe of a method of its own`,
    );
  if (typeof mainPipe !== "string")
    return noEntry(
      "error",
      "invalid-manifest",
      `${MANIFEST}'s main_pipe is not a string; the method has no main pipe`,
    );
  const exporting = exportingDomains(manifest["exports"], mainPipe);
  if (exporting.length === 0)
    return noEntry(
      "error",
      "main-pipe-not-exported",
      `${MANIFEST} declares the main_pipe "${mainPipe}", which no domain exports under [exports]; the method has no main pipe`,
    );
  // Domains, not bundles: a signature and its definition in two bundles of one domain are one pipe,
  // which `readMethodDecls` reads from the definition.
  const definingDomains = new Set(
    decls.bundles
      .filter((bundle) => exporting.includes(bundle.domain) && bundle.pipeCodes.has(mainPipe))
      .map((bundle) => bundle.domain),
  );
  const [domain] = definingDomains;
  if (domain === undefined)
    return noEntry(
      "error",
      "unresolved-pipe-ref",
      `${MANIFEST} declares the main_pipe "${mainPipe}", exported by ${exporting.join(", ")}, which no bundle defines in that domain; the method has no main pipe`,
    );
  if (definingDomains.size > 1)
    return noEntry(
      "error",
      "ambiguous-main-pipe",
      `${MANIFEST} declares the main_pipe "${mainPipe}", which bundles of several domains exporting it define (${[...definingDomains].map((defining) => `${defining}.${mainPipe}`).join(", ")}); the method has no main pipe`,
    );
  return { mainPipe: `${domain}.${mainPipe}`, diagnostics: [] };
}

/**
 * The main pipe a manifest names, resolved as a runner resolves it: among the domains whose
 * `[exports.<domain>] pipes` list the `main_pipe` code, the one domain whose bundles define it
 * gives `domain.code`, a signature in one bundle and its definition in another being one pipe.
 * Where a run would be refused, because the manifest cannot be read, names no main pipe, or
 * names one that no domain exports, that no exporting domain defines or that several of them
 * define, `mainPipe` is `null` and a diagnostic says why.
 *
 * `defaultReadings({ bundles, manifest })` resolves the main pipe this way by itself; call this
 * to know the main pipe without the readings.
 */
export function resolveManifestMainPipe(
  manifestToml: string,
  bundles: readonly MthdsBundleText[],
): ManifestMainPipe {
  // The diagnostics of reading the bundles are the readings' own to report.
  return manifestMainPipe(manifestToml, readMethodDecls(bundles, []));
}
