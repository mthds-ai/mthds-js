/**
 * Agent config commands — manage configuration with JSON output.
 *
 * A value is answered as `shownConfigValue` shows it: the API key masked and a URL's credentials
 * hidden, with `masked: true` beside a value that is not the one set, so an agent session never
 * copies a secret into its transcript. No command answers the API key whole.
 */

import { agentSuccess, agentError, agentProblem } from "../output.js";
import {
  VALID_KEYS,
  resolveKey,
  getConfigValue,
  setConfigValue,
  listConfig,
  isValidBaseUrl,
  isValidTelemetryValue,
  TELEMETRY_VALUE_HINT,
} from "../../config/config.js";
import { maskUrlCredentials, shownConfigValue } from "../../config/secrets.js";
import type { ShownConfigValue } from "../../config/secrets.js";
import { RUNNER_NAMES } from "../../runners/types.js";
import type { RunnerType } from "../../runners/types.js";
import { NO_BASE_URL_FOR_KEY_MESSAGE } from "../../runners/api/client.js";
import { readConfigFile } from "../../config/config-file.js";
import type { ConfigKey } from "../../config/config.js";

/** A shown value's members: `value`, and `masked: true` only when a secret of it was hidden. */
function shownMembers(shown: ShownConfigValue): { value: string; masked?: true } {
  return shown.masked ? { value: shown.value, masked: true } : { value: shown.value };
}

/** The key `config set` writes for `cliKey`, after refusing an unknown key or an invalid value. */
function checkedConfigKey(cliKey: string, value: string): ConfigKey {
  const configKey = resolveKey(cliKey);
  if (!configKey) {
    agentError(
      agentProblem(
        "client.argument_invalid",
        { argument: "key", reason: "unknown_key" },
        `Unknown config key: ${cliKey}. Valid keys: ${VALID_KEYS.join(", ")}`,
      ),
    );
  }

  if (configKey === "runner" && !RUNNER_NAMES.includes(value as RunnerType)) {
    agentError(
      agentProblem(
        "client.argument_invalid",
        { argument: "value", reason: "unknown_runner" },
        `Invalid runner: ${value}. Valid runners: ${RUNNER_NAMES.join(", ")}`,
      ),
    );
  }

  if (configKey === "baseUrl" && !isValidBaseUrl(value)) {
    agentError(
      agentProblem(
        "client.argument_invalid",
        { argument: "value", reason: "invalid_base_url" },
        `Invalid URL: ${maskUrlCredentials(value)}`,
      ),
    );
  }

  if (configKey === "telemetry" && !isValidTelemetryValue(value)) {
    agentError(
      agentProblem(
        "client.argument_invalid",
        { argument: "value", reason: "unknown_value" },
        `Invalid value for telemetry: ${value}. ${TELEMETRY_VALUE_HINT}`,
      ),
    );
  }

  return configKey;
}

export async function agentConfigSet(cliKey: string, value: string): Promise<void> {
  const configKey = checkedConfigKey(cliKey, value);
  setConfigValue(configKey, value);
  agentSuccess({ success: true, key: cliKey, ...shownMembers(shownConfigValue(configKey, value)) });
}

/**
 * `mthds-agent runner setup api`: save the API key, and the base URL when one is given, then
 * answer once with both settings as `config list` shows them. Nothing is written when the base URL
 * is invalid, or when none is given and the config file holds none, since the API runner never
 * sends a key to the default base URL. A shell's `MTHDS_BASE_URL` does not count: it is not saved,
 * as the interactive `mthds runner setup api` holds too.
 */
export async function agentRunnerSetupApi(apiKey: string, baseUrl?: string): Promise<void> {
  if (baseUrl === undefined) {
    if (!("MTHDS_BASE_URL" in readConfigFile())) {
      agentError(
        agentProblem(
          "client.not_configured",
          { setting: "base_url" },
          `${NO_BASE_URL_FOR_KEY_MESSAGE} Pass it here with --base-url.`,
        ),
      );
    }
  } else {
    checkedConfigKey("base-url", baseUrl);
    setConfigValue("baseUrl", baseUrl);
  }
  setConfigValue("apiKey", apiKey);
  agentSuccess({
    success: true,
    config: (["baseUrl", "apiKey"] as const).map((key) => {
      const { value, source } = getConfigValue(key);
      return {
        key: key === "baseUrl" ? "base-url" : "api-key",
        ...shownMembers(shownConfigValue(key, value)),
        source,
      };
    }),
  });
}

export async function agentConfigGet(cliKey: string): Promise<void> {
  const configKey = resolveKey(cliKey);
  if (!configKey) {
    agentError(
      agentProblem(
        "client.argument_invalid",
        { argument: "key", reason: "unknown_key" },
        `Unknown config key: ${cliKey}. Valid keys: ${VALID_KEYS.join(", ")}`,
      ),
    );
  }

  const { value, source } = getConfigValue(configKey);
  agentSuccess({ key: cliKey, ...shownMembers(shownConfigValue(configKey, value)), source });
}

export async function agentConfigList(): Promise<void> {
  const entries = listConfig();
  agentSuccess({
    config: entries.map((e) => ({
      key: e.cliKey,
      ...shownMembers(shownConfigValue(e.key, e.value)),
      source: e.source,
    })),
  });
}
