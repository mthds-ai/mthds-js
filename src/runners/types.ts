import type { MTHDSProtocol } from "../protocol/protocol.js";
import type { InputForm } from "../protocol/input_form.js";
import type { OutputForm } from "../protocol/output_form.js";
import type { PipeIOContracts } from "../protocol/pipe_io_contracts.js";
import type { MethodFiles, MethodTreeSource } from "../protocol/file_entries.js";
import type { DictPipeOutput } from "./api/models.js";
import type { ProblemItem } from "../problems/types.js";

// ── Runner type ─────────────────────────────────────────────────────

export const Runners = {
  API: "api",
  PIPELEX: "pipelex",
} as const;

export type RunnerType = (typeof Runners)[keyof typeof Runners];

export const RUNNER_NAMES: RunnerType[] = Object.values(Runners);

// ── Method selector of the crate routes (`/v1/pipe-io`) ─────────────

/**
 * The method selector of the crate routes (`/v1/resolve`, `/v1/codegen`,
 * `/v1/pipe-io`), of which this package calls `/v1/pipe-io`: the runner's
 * `MethodTreeRequest`.
 *
 * The method is EITHER its tree OR a `method_ref`. The tree is the MTHDS protocol's
 * map of file entries, which the runner reads exactly as `/v1/validate` and the run
 * routes read it: give it as `files`, posted as given, or as `tree`, which the
 * client sends inline or by hash as it does for a run. `files` and `tree` are two
 * forms of the one tree, so the client refuses them together, and refuses an empty
 * one, before anything is sent.
 *
 * An **address-form** `method_ref` (`github.com/<owner>/<repo>[/<selector>][@<tag>]`)
 * is resolved by the runner, which fetches the package's whole tree at the tag. The
 * **registry form** (any non-address reference) stays reserved and answers `501`
 * until a method registry exists.
 *
 * The tree beside a `method_ref`, neither, `dependencies` or `resources` without the
 * tree: the runner refuses each with a request-shape `422`, which this client
 * surfaces as an `ApiResponseError` rather than checking it first.
 */
export interface CrateRequestBase {
  /**
   * The method's tree as the protocol's map from tree path to file entry: each
   * file's text, `{ base64 }`, or `{ sha256, size }` naming bytes the runner holds
   * in its blob store. Posted as given.
   */
  files?: MethodFiles;
  /**
   * CLIENT-ONLY: the method's tree as the sender holds it, such as the `MethodTree`
   * the lister returns, in place of `files`. Sent as `files`, inline or by hash, as
   * `prepareMethodFiles` decides; never sent as such.
   */
  tree?: MethodTreeSource;
  /** A published method by reference, in place of its tree. */
  method_ref?: string;
  /**
   * PIPELEX-API EXTENSION: the method packages the method calls by address that the
   * runner cannot fetch, each a map of file entries of its own keyed by its address.
   * Posted as given, beside the method's tree.
   */
  dependencies?: Record<string, MethodFiles>;
  /**
   * Files the method's steps read, such as a `PipeDocGen` step's `template_file`,
   * keyed by their path from the tree's root, each in standard Base64, joining the
   * tree. Posted as given, beside the method's tree; a file the tree sent already
   * travels with it.
   */
  resources?: Record<string, string>;
  /**
   * PIPELEX-API EXTENSION: the scope the request reads the method under. A hash
   * entry resolves in that scope's blob store, and the tree read is recorded there.
   */
  read_scope?: string;
}

// ── Request types ───────────────────────────────────────────────────

/**
 * `POST /v1/pipe-io` request — a method's three I/O artifacts, with no dry run.
 *
 * The method selector is the crate routes' tree (`files` or `tree`) XOR
 * `method_ref`, plus a third selector a hosted API accepts: the catalog id
 * `method_id`, which the hosted platform resolves against the caller's organization
 * and forwards as the method's `files` before the runner sees the request. It is
 * posted as given; a bare runner has no catalog and refuses a request whose only
 * selector is a `method_id`. Exactly one of the three, and the server enforces it.
 *
 * There is no `views` field: the valid arm always carries all three artifacts.
 */
export interface PipeIORequest extends CrateRequestBase {
  /** A stored method's catalog id (`mt_…`): resolved by a hosted API only. */
  method_id?: string;
  /**
   * The pipe to describe, as a QUALIFIED `domain.pipe_code` ref. Omit it and the
   * server describes the method's entry pipe, the one a run naming no pipe starts at:
   * in a method with a `METHODS.toml` at the tree's root, the manifest's `main_pipe`, in
   * a domain exporting it, and nothing else; only in a method with no manifest, the one
   * `main_pipe` its bundles declare.
   *
   * A ref that names no pipe, and (without `all_pipes`) an omitted one where the method
   * has no entry pipe, are `422`s and not malformed requests, coded by one of
   * {@link PIPE_SELECTION_CODES}, save where the manifest's own `main_pipe` is at fault:
   * `method.package_invalid` when no domain exports it, `method.pipe_unresolved` when the
   * domains exporting it do not define it, and `method.ref_ambiguous` when several do.
   */
  pipe_ref?: string;
  /**
   * Describe every pipe the method loads instead of the selected one. The maps
   * are then keyed by every pipe, and the route never refuses for want of an entry
   * pipe. Defaults to `false` server-side.
   */
  all_pipes?: boolean;
  /**
   * Echo the text of the method's own `.mthds` bundles on the valid arm as `files`.
   * Defaults to `false` server-side, and the field is then absent from the answer.
   */
  include_files?: boolean;
}

/**
 * The codes of a refused pipe selection: the selected pipe is not in the method, the bare code
 * selected matches pipes of several domains, or the request selects none and the method declares
 * no single pipe to start at (its manifest declares no `main_pipe`, or, with no manifest, its
 * bundles declare none or several). Each is the caller's to fix, by selecting another pipe.
 * Branch on these codes, never on the message: the problem's parameters list the candidates.
 *
 * A manifest's `main_pipe` that gives no single pipe is the method's fault rather than the
 * selection's, so a request selecting none is then refused under a code outside this set:
 * `method.package_invalid`, `method.pipe_unresolved` or `method.ref_ambiguous`.
 */
export const PIPE_SELECTION_CODES: ReadonlySet<string> = new Set([
  "request.pipe_not_found",
  "request.pipe_ambiguous",
  "request.pipe_unspecified",
]);

/** Request for `PipelexRunner.checkModel` — a LOCAL CLI capability only (no API route). */
export interface CheckModelRequest {
  reference: string;
  type: string;
  format?: string;
}

// ── Response types ──────────────────────────────────────────────────

/**
 * The `is_valid: false` arm of `/v1/pipe-io`, which the crate-family routes share.
 *
 * They follow `/validate`'s discipline: a method that does not resolve is
 * the *successful product* of the call (the request was well-formed, the method
 * was not), so it rides a **200** discriminated on `is_valid` — never a 4xx.
 * Only a no-verdict condition (an unknown `pipe_ref`, auth, a server fault)
 * throws. Branch on `is_valid`, never on the transport. Its faults are problem
 * items, as the invalid arm of `/validate` lists them.
 */
export interface CrateInvalidReport {
  is_valid: false;
  /** One problem item per fault, non-empty. */
  errors: ProblemItem[];
  /** Advisory findings in the same item schema. */
  warnings?: ProblemItem[];
  message?: string;
  [extension: string]: unknown;
}

/**
 * The `/v1/pipe-io` valid arm — a method's three I/O artifacts, with the selection
 * and the runnability facts beside them.
 *
 * The artifacts are the MTHDS standard's own types from `mthds/protocol`, carried
 * here by a Pipelex API extension route. The three maps share one key set: the
 * resolved `pipe_ref` alone by default, every pipe the method loads under
 * `all_pipes`. `is_valid: true` means the method parsed, loaded and passed static
 * validation; no dry run ran, so that verdict stays `validate`'s.
 */
export interface PipeIOValidReport {
  is_valid: true;
  /**
   * The qualified ref the selection resolved, read off the resolved pipe and never
   * echoed from the request. `null` only under `all_pipes` when no pipe was
   * requested and the method has no entry pipe.
   */
  pipe_ref: string | null;
  /** The standard's pipe I/O contracts, keyed by qualified `pipe_ref`. */
  pipe_io_contracts: PipeIOContracts;
  /** The standard's input-form descriptors, keyed by qualified `pipe_ref`. */
  input_form: InputForm;
  /** The standard's output-form descriptors, keyed by qualified `pipe_ref`. */
  output_form: OutputForm;
  /**
   * The method's own entry pipe, the one a run naming no pipe starts at, whatever
   * `pipe_ref` the request named: the `main_pipe` of the `METHODS.toml` at the tree's
   * root, in a domain exporting it, or, in a method with no manifest, the one
   * `main_pipe` its bundles declare. A request that omits `pipe_ref` answers
   * `pipe_ref === default_pipe_ref`. A stated `null` when the method has no entry pipe,
   * such as one whose manifest declares no `main_pipe`, whatever its bundles declare,
   * and beside a named `pipe_ref` when the manifest cannot be read. `validate`'s field
   * of the same name follows the same rule for a method tree, and is absent where this
   * one is `null`.
   */
  default_pipe_ref: string | null;
  /** Qualified refs of every pipe of the method still declared as a signature. */
  pending_signatures: string[];
  /** `pending_signatures` is empty. No dry run backs it. */
  is_runnable: boolean;
  /**
   * The method's own `.mthds` bundles, each tree path to its text: the bundles of
   * the tree the request sent, whatever entry carried them, or those of the fetched
   * package for a `method_ref`. Its other files and its dependencies are not
   * echoed. Present only when the request passed `include_files: true`.
   */
  files?: Record<string, string>;
}

/** The `POST /v1/pipe-io` 200 response — pattern-match `is_valid` before reading the arm. */
export type PipeIOResponse = PipeIOValidReport | CrateInvalidReport;

/** Response of `PipelexRunner.checkModel` — a LOCAL CLI capability only (no API route). */
export interface CheckModelResponse {
  success: boolean;
  valid: boolean;
  reference: string;
  suggestions?: string[];
  [key: string]: unknown;
}

// ── Runner interface ────────────────────────────────────────────────
// Every runtime (API, local pipelex CLI, …) implements the MTHDS Protocol
// (execute / start / validate / models / version) plus `health`. The durable
// run-lifecycle (poll a run by id) is NOT part of this interface — it now lives
// in the Pipelex runtime SDK (`@pipelex/sdk`).

export interface Runner extends MTHDSProtocol<DictPipeOutput> {
  readonly type: RunnerType;

  // Health — origin-level `/health` on the API runner, local doctor on pipelex.
  health(): Promise<Record<string, unknown>>;
}
