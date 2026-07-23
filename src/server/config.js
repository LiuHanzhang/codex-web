"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHARED_IDENTITY_ENVIRONMENT_VARIABLE = void 0;
exports.isSharedIdentityEnabled = isSharedIdentityEnabled;
exports.SHARED_IDENTITY_ENVIRONMENT_VARIABLE = "CODEX_WEB_SHARED_IDENTITY";
const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["", "0", "false", "no", "off"]);
function isSharedIdentityEnabled(environment = process.env) {
    const rawValue = environment[exports.SHARED_IDENTITY_ENVIRONMENT_VARIABLE]?.trim().toLowerCase() ??
        "";
    if (TRUE_VALUES.has(rawValue)) {
        return true;
    }
    if (FALSE_VALUES.has(rawValue)) {
        return false;
    }
    throw new Error(`Invalid ${exports.SHARED_IDENTITY_ENVIRONMENT_VARIABLE} value: ${JSON.stringify(environment[exports.SHARED_IDENTITY_ENVIRONMENT_VARIABLE])}. ` +
        "Use 1/0, true/false, yes/no, or on/off.");
}
//# sourceMappingURL=config.js.map