/** How the `mthds` CLI tells a person which secret files of a method it did not send. */

import * as p from "@clack/prompts";
import type { SecretFinding } from "../../runners/secret-files.js";
import { describeWithheldFiles } from "../../runners/tree-screening.js";

/** Warn on stderr that these files were left out of the method sent; nothing when there is none. */
export function warnWithheldFiles(withheld: readonly SecretFinding[]): void {
  if (withheld.length === 0) return;
  p.log.warning(describeWithheldFiles(withheld), { output: process.stderr });
}
