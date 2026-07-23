export const SHARED_IDENTITY_ENVIRONMENT_VARIABLE = "CODEX_WEB_SHARED_IDENTITY";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["", "0", "false", "no", "off"]);

export function isSharedIdentityEnabled(
  environment: NodeJS.ProcessEnv = process.env,
): boolean {
  const rawValue =
    environment[SHARED_IDENTITY_ENVIRONMENT_VARIABLE]?.trim().toLowerCase() ??
    "";
  if (TRUE_VALUES.has(rawValue)) {
    return true;
  }
  if (FALSE_VALUES.has(rawValue)) {
    return false;
  }
  throw new Error(
    `Invalid ${SHARED_IDENTITY_ENVIRONMENT_VARIABLE} value: ${JSON.stringify(environment[SHARED_IDENTITY_ENVIRONMENT_VARIABLE])}. ` +
      "Use 1/0, true/false, yes/no, or on/off.",
  );
}
