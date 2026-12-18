/**
 * The main pipe a method's manifest (`METHODS.toml`) names, resolved the way a runner resolves
 * it (docs/readings.md, "The main pipe a manifest names"), so that every consumer of the
 * readings starts from the pipe a run would start from.
 */

import { parse as parseToml } from "smol-toml";
import { readMethodDecls } from "./bundles.js";
import type { MthdsBundleText } from "./types.js";

const isTable = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * The domains whose `[exports.<domain>]` table lists a pipe code under `pipes`, a nested table
 * naming the dotted domain path (`[exports.legal.contracts]` is the domain `legal.contracts`).
 */
function exportingDomains(exports: unknown, code: string, prefix = ""): string[] {
  if (!isTable(exports)) return [];
  const domains: string[] = [];
  for (const [key, value] of Object.entries(exports)) {
    if (!isTable(value)) continue;
    const domain = prefix === "" ? key : `${prefix}.${key}`;
    const pipes = value["pipes"];
    if (Array.isArray(pipes) && pipes.includes(code)) domains.push(domain);
    domains.push(...exportingDomains(value, code, domain));
  }
  return domains;
}

/**
 * The main pipe a manifest names, to pass to `defaultReadings` as `mainPipe`.
 *
 * - `null` when the manifest names none, or cannot be read: a runner then has no pipe to start
 *   at, and the bundles' own `main_pipe` does not apply.
 * - `domain.code` for a bare code that exactly one of the domains exporting it defines, as a
 *   runner picks the bundle among the domains whose `[exports.<domain>] pipes` list the code.
 * - The name as written otherwise: a qualified name, or a bare code that no exporting domain, or
 *   several, define, which `defaultReadings` then resolves, or reports, as it does any name.
 *
 * Call it only for a method that has a manifest; without one, leave `mainPipe` undefined so the
 * bundles' own `main_pipe` applies.
 */
export function resolveManifestMainPipe(
  manifestToml: string,
  bundles: readonly MthdsBundleText[],
): string | null {
  let manifest: Record<string, unknown>;
  try {
    manifest = parseToml(manifestToml);
  } catch {
    return null;
  }
  const pkg = manifest["package"];
  const mainPipe = isTable(pkg) ? pkg["main_pipe"] : undefined;
  if (typeof mainPipe !== "string" || mainPipe === "") return null;
  if (mainPipe.includes(".") || mainPipe.includes("->")) return mainPipe;
  // The diagnostics of reading the bundles here are the readings' own to report.
  const decls = readMethodDecls(bundles, []);
  const defining = exportingDomains(manifest["exports"], mainPipe).filter(
    (domain) => decls.domains.get(domain)?.pipes.has(mainPipe) ?? false,
  );
  return defining.length === 1 ? `${defining[0]}.${mainPipe}` : mainPipe;
}
