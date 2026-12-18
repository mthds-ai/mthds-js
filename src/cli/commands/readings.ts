/**
 * `mthds readings [path]`: a method's default readings, as JSON, from its method directory or
 * one `.mthds` file (docs/readings.md). It reads nothing beyond the file system and runs nothing:
 * the readings are derived from the method as written.
 */

import { listMethodTree, MethodTreeError, type MethodTree } from "../../method-tree/index.js";
import {
  defaultReadings,
  type MethodReadings,
  type MethodSource,
  type MthdsBundleText,
} from "../../readings/index.js";
import { noteErrorDomain } from "../../usage-stats/outcome.js";

const MANIFEST_NAME = "METHODS.toml";

/**
 * The `.mthds` bundles of a method tree, the entry first when one `.mthds` file was handed over,
 * then the rest in tree order, and its manifest's text when it has one, from which the readings
 * take the main pipe as a runner would.
 */
export async function methodSourceOfTree(tree: MethodTree): Promise<MethodSource> {
  const paths = tree.files.map((file) => file.path).filter((path) => path.endsWith(".mthds"));
  if (tree.entry !== null)
    paths.sort((a, b) => Number(b === tree.entry) - Number(a === tree.entry));
  const bundles: MthdsBundleText[] = [];
  for (const path of paths)
    bundles.push({ name: path, content: (await tree.readFile(path)).toString("utf-8") });
  const manifest = tree.files.find((file) => file.path === MANIFEST_NAME);
  if (manifest === undefined) return { bundles };
  return { bundles, manifest: (await tree.readFile(MANIFEST_NAME)).toString("utf-8") };
}

export async function printReadings(path: string, options: { mainPipe?: string }): Promise<void> {
  let tree: MethodTree;
  try {
    tree = await listMethodTree(path);
  } catch (err) {
    // A tree the standard refuses is the author's to fix.
    if (err instanceof MethodTreeError) noteErrorDomain("input");
    throw err;
  }
  const source = await methodSourceOfTree(tree);
  const readings: MethodReadings = defaultReadings(
    options.mainPipe === undefined ? source : { ...source, mainPipe: options.mainPipe },
  );
  process.stdout.write(`${JSON.stringify(readings, null, 2)}\n`);
}
