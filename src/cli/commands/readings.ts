/**
 * `mthds readings [path]`: a method's default readings, as JSON, from its method directory or
 * one `.mthds` file (docs/readings.md). It reads nothing beyond the file system and runs nothing:
 * the readings are derived from the method as written.
 */

import { parse as parseToml } from "smol-toml";
import { listMethodTree, MethodTreeError, type MethodTree } from "../../method-tree/index.js";
import {
  defaultReadings,
  type MethodReadings,
  type MthdsBundleText,
} from "../../readings/index.js";
import { noteErrorDomain } from "../../usage-stats/outcome.js";

const MANIFEST_NAME = "METHODS.toml";

/** The `main_pipe` a method tree's manifest names, if it has a manifest that names one. */
function manifestMainPipe(text: string): string | undefined {
  try {
    const raw = parseToml(text) as Record<string, unknown>;
    const pkg = raw["package"];
    if (pkg !== null && typeof pkg === "object" && !Array.isArray(pkg)) {
      const mainPipe = (pkg as Record<string, unknown>)["main_pipe"];
      if (typeof mainPipe === "string") return mainPipe;
    }
  } catch {
    // A manifest that cannot be read names no main pipe; the bundles' own `main_pipe` applies.
  }
  return undefined;
}

/**
 * The `.mthds` bundles of a method tree, the entry first when one `.mthds` file was handed over,
 * then the rest in tree order, and the main pipe its manifest names.
 */
export async function methodSourceOfTree(
  tree: MethodTree,
): Promise<{ bundles: MthdsBundleText[]; mainPipe?: string }> {
  const paths = tree.files.map((file) => file.path).filter((path) => path.endsWith(".mthds"));
  if (tree.entry !== null)
    paths.sort((a, b) => Number(b === tree.entry) - Number(a === tree.entry));
  const bundles: MthdsBundleText[] = [];
  for (const path of paths)
    bundles.push({ name: path, content: (await tree.readFile(path)).toString("utf-8") });
  const manifest = tree.files.find((file) => file.path === MANIFEST_NAME);
  const mainPipe = manifest
    ? manifestMainPipe((await tree.readFile(MANIFEST_NAME)).toString("utf-8"))
    : undefined;
  return mainPipe === undefined ? { bundles } : { bundles, mainPipe };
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
  const readings: MethodReadings = defaultReadings({
    bundles: source.bundles,
    mainPipe: options.mainPipe ?? source.mainPipe,
  });
  process.stdout.write(`${JSON.stringify(readings, null, 2)}\n`);
}
