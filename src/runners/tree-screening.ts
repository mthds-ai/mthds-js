/**
 * Screening a method's tree for secret files before a command sends it to an API runner. A file
 * the rule of `secret-files.ts` finds is left out, and the command names it to the user with the
 * reason, never the matched text.
 *
 * A bundle or the root manifest is read by every run and every validation, so a tree without one
 * is another method: one that looks like a secret refuses the whole tree, and nothing is sent. Any
 * other file is left out and the method sent without it, which only a step reading that file can
 * notice, as a missing file.
 */

import { treeDigest } from "../method-tree/digest.js";
import { MANIFEST_NAME } from "../method-tree/membership.js";
import { argumentInvalid } from "../problems/errors.js";
import type { MethodTreeSource } from "../protocol/file_entries.js";
import { secretFindings, type SecretFinding } from "./secret-files.js";

/** A tree as it may be sent, and the files left out of it. */
export interface ScreenedTree {
  /** The tree handed over when nothing was found in it, else the tree of its other files. */
  readonly tree: MethodTreeSource;
  /** The files left out, in the tree's order. */
  readonly withheld: readonly SecretFinding[];
}

/**
 * Screen a tree, reading each of its files once, one at a time. The tree returned is the listing
 * of the files kept, with the digest of that listing, so nothing it says or serves knows of a file
 * left out. What is sent is what was screened, because a tree checks the bytes it reads against
 * the hash it was listed with, here and again when the client reads them to send.
 *
 * `where` names the tree in the refusal of a bundle or a manifest that looks like a secret, a
 * `client.argument_invalid` whose reason is `secret_in_method`.
 */
export async function screenMethodTree(
  tree: MethodTreeSource,
  where: string,
): Promise<ScreenedTree> {
  const withheld: SecretFinding[] = [];
  for (const file of tree.files) {
    withheld.push(...secretFindings([{ path: file.path, bytes: await tree.readFile(file.path) }]));
  }
  if (withheld.length === 0) return { tree, withheld };
  refuseSecretInMethod(withheld, where);
  const left = new Set(withheld.map((finding) => finding.path));
  const files = tree.files.filter((file) => !left.has(file.path));
  return {
    tree: {
      files,
      digest: treeDigest(files),
      readFile: async (treePath) => {
        if (left.has(treePath)) throw new Error(`'${treePath}' was left out of the tree.`);
        return tree.readFile(treePath);
      },
    },
    withheld,
  };
}

/** Refuse the method when a finding is a file every run and validation reads, naming each. */
export function refuseSecretInMethod(findings: readonly SecretFinding[], where: string): void {
  const read = findings.filter(
    (finding) => finding.path.endsWith(".mthds") || finding.path === MANIFEST_NAME,
  );
  if (read.length === 0) return;
  throw argumentInvalid(
    "target",
    "secret_in_method",
    `${where} was not sent, because every run and validation reads its bundles and its manifest, and these look like they hold a secret: ${inOneLine(read)}. Move the secret out of each file listed, then try again.`,
  );
}

const CONSEQUENCE =
  "A step that reads one of them finds it missing. If a file listed holds no secret, rename it or take out what looks like one.";

/** The files left out, for a person: one per line. */
export function describeWithheldFiles(withheld: readonly SecretFinding[]): string {
  const lines = withheld.map((finding) => `  - ${finding.path}: ${finding.reason}`);
  return ["Files of the method that look like secrets were not sent:", ...lines, CONSEQUENCE].join(
    "\n",
  );
}

/** The files left out, in one line, as a warning of the agent CLI is written. */
export function describeWithheldFilesInline(withheld: readonly SecretFinding[]): string {
  return `Files of the method that look like secrets were not sent: ${inOneLine(withheld)}. ${CONSEQUENCE}`;
}

function inOneLine(findings: readonly SecretFinding[]): string {
  return findings.map((finding) => `'${finding.path}' (${finding.reason})`).join(", ");
}
