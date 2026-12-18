/**
 * Public barrel for a method's default readings — the `mthds/readings` subpath export, also
 * re-exported by the top-level `mthds` barrel. Pure: no Node built-in, so a browser bundle can
 * import it (docs/readings.md).
 */

export { defaultReadings, routedPath } from "./readings.js";
export { resolveManifestMainPipe } from "./manifest.js";
export type { ManifestMainPipe } from "./manifest.js";
export { outcomeOrderReader } from "./outcome-order.js";
export type { OutcomeOrderReader } from "./outcome-order.js";
export {
  encodeOutcomeKey,
  privateBindingName,
  READINGS_MAX_DEPTH,
  READINGS_MAX_SITES,
  siteOfInvocation,
  VALUE_KINDS,
} from "./walk.js";
export type { ValueKind } from "./walk.js";
export {
  DEFAULT_READINGS_STANDARD_VERSION,
  FOCUS_RULES,
  READING_RULES,
  ROLE_RULES,
  STAGE_RULES,
  STAKES_RULES,
  STANDING_RULES,
  TASK_RULES,
  THREAD_RULES,
  VALUE_STANDINGS,
} from "./rules.js";
export type {
  FocusRule,
  ReadingRule,
  RoleRule,
  StageRule,
  StakesRule,
  StandingRule,
  TaskRule,
  ThreadRule,
  ValueStanding,
} from "./rules.js";
export type {
  InputReadings,
  MethodReadings,
  MethodSource,
  MthdsBundleText,
  PipeReadings,
  Reading,
  ReadingSource,
  ReadingsDiagnostic,
  ReadingsOptions,
  SiteReadings,
  StepReadings,
  ValueReadings,
} from "./types.js";
