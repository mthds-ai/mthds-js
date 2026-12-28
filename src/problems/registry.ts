/**
 * Lookups over the vendored MTHDS core error registry (mthds/docs/spec/error-registry.md): a
 * code's entry, its family, and the type URI a problem of the code carries.
 */

import { CORE_ERROR_BASE_URL, CORE_REGISTRY, EXTENSION_PREFIXES } from "./registry.generated.js";
import type { CoreErrorCode } from "./registry.generated.js";
import type { RegistryEntry } from "./types.js";

/** A problem code's shape: lowercase and dotted, a core code two segments, an extension code three. */
export const PROBLEM_CODE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,2}$/;

/** Whether `code` is a code the core registry declares. */
export function isCoreErrorCode(code: string): code is CoreErrorCode {
  return Object.prototype.hasOwnProperty.call(CORE_REGISTRY, code);
}

/** The core registry's entry of `code`, or `undefined` for a code it does not declare. */
export function registryEntry(code: string): RegistryEntry | undefined {
  return isCoreErrorCode(code) ? CORE_REGISTRY[code] : undefined;
}

/**
 * The entries of an extension registry by code, as `isTolerableCode` and `isBatchStoppingCode` read
 * them: a generated module's, or those of a registry document, which leaves `tolerable` and
 * `stops_batch` out of an entry they are `false` for.
 */
export type ExtensionEntries = {
  readonly [code: string]: { readonly tolerable?: boolean; readonly stops_batch?: boolean };
};

/**
 * Whether the output marker `??` tolerates a failure with `code`
 * (mthds/docs/spec/error-registry.md, "Tolerable Codes"). The registry that declares the code
 * decides: the core's, or the one an extension prefix's owner publishes, whose entries a runtime
 * passes as `extensionEntries`. A code that neither declares, or whose entry does not say, is not
 * tolerable, so a new code never lets a run go on past a failure nobody considered.
 */
export function isTolerableCode(code: string, extensionEntries: ExtensionEntries = {}): boolean {
  const core = registryEntry(code);
  if (core !== undefined) return core.tolerable;
  return (
    Object.prototype.hasOwnProperty.call(extensionEntries, code) &&
    extensionEntries[code]?.tolerable === true
  );
}

/**
 * Whether a batch starts no other item once one of its items failed with `code`
 * (mthds/docs/spec/error-registry.md, "Codes That Stop a Batch"). The registry that declares the
 * code decides, as for `isTolerableCode`. Only a tolerable code can stop a batch, since any other
 * failure fails the run, so an extension entry that says otherwise answers `false`.
 */
export function isBatchStoppingCode(
  code: string,
  extensionEntries: ExtensionEntries = {},
): boolean {
  if (!isTolerableCode(code, extensionEntries)) return false;
  const entry = registryEntry(code) ?? extensionEntries[code];
  return entry?.stops_batch === true;
}

/** A code's family: the code without its last segment, so `request.blobs_missing` is of `request`. */
export function codeFamily(code: string): string {
  const last = code.lastIndexOf(".");
  return last === -1 ? code : code.slice(0, last);
}

/** The core registry's entries by family, built on the first lookup. */
let entriesByFamily: Map<string, readonly RegistryEntry[]> | undefined;

/** The core registry's entries of every code of `family`, from an index built once. */
export function familyEntries(family: string): RegistryEntry[] {
  if (entriesByFamily === undefined) {
    const index = new Map<string, RegistryEntry[]>();
    for (const entry of Object.values(CORE_REGISTRY)) {
      const name = codeFamily(entry.code);
      index.set(name, [...(index.get(name) ?? []), entry]);
    }
    entriesByFamily = index;
  }
  // A copy, so that a caller changing the list it gets never changes the index.
  return [...(entriesByFamily.get(family) ?? [])];
}

/**
 * The type URI of `code`: its registry's base URL, a slash, then the whole code. A core code
 * joins the core's base URL; an extension code joins the base URL its prefix is registered with.
 * `undefined` for an extension code whose prefix the core registry does not list.
 */
export function typeUriOf(code: string): string | undefined {
  const segments = code.split(".");
  if (segments.length === 2) return `${CORE_ERROR_BASE_URL}/${code}`;
  const prefix = EXTENSION_PREFIXES.find((candidate) => candidate.prefix === segments[0]);
  return prefix === undefined ? undefined : `${prefix.base_url}/${code}`;
}
