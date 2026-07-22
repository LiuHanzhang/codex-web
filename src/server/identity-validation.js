"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IdentityValidationError = exports.MESSAGE_AUTHOR_BATCH_MAX_SIZE = exports.THREAD_ID_MAX_LENGTH = exports.MESSAGE_ID_MAX_LENGTH = exports.AVATAR_URL_MAX_LENGTH = exports.DISPLAY_NAME_MAX_LENGTH = exports.USERNAME_MAX_LENGTH = exports.USERNAME_MIN_LENGTH = void 0;
exports.normalizeUsername = normalizeUsername;
exports.normalizeDisplayName = normalizeDisplayName;
exports.normalizeAvatarUrl = normalizeAvatarUrl;
exports.normalizeProfileInput = normalizeProfileInput;
exports.normalizeProfilePatch = normalizeProfilePatch;
exports.normalizeMessageId = normalizeMessageId;
exports.normalizeThreadId = normalizeThreadId;
exports.normalizeMessageIdBatch = normalizeMessageIdBatch;
exports.USERNAME_MIN_LENGTH = 2;
exports.USERNAME_MAX_LENGTH = 64;
exports.DISPLAY_NAME_MAX_LENGTH = 80;
exports.AVATAR_URL_MAX_LENGTH = 2_048;
exports.MESSAGE_ID_MAX_LENGTH = 256;
exports.THREAD_ID_MAX_LENGTH = 256;
exports.MESSAGE_AUTHOR_BATCH_MAX_SIZE = 200;
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]+$/;
class IdentityValidationError extends Error {
    field;
    constructor(field, message) {
        super(message);
        this.name = "IdentityValidationError";
        this.field = field;
    }
}
exports.IdentityValidationError = IdentityValidationError;
function requireRecord(value, field = "body") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new IdentityValidationError(field, `${field} must be an object`);
    }
    return value;
}
function normalizeOptionalString(value, field, maxLength) {
    if (value === undefined || value === null) {
        return null;
    }
    if (typeof value !== "string") {
        throw new IdentityValidationError(field, `${field} must be a string`);
    }
    const normalized = value.trim();
    if (!normalized) {
        return null;
    }
    if (normalized.length > maxLength) {
        throw new IdentityValidationError(field, `${field} must be at most ${maxLength} characters`);
    }
    return normalized;
}
function normalizeUsername(value) {
    if (typeof value !== "string") {
        throw new IdentityValidationError("username", "username is required");
    }
    const username = value.trim().toLowerCase();
    if (username.length < exports.USERNAME_MIN_LENGTH ||
        username.length > exports.USERNAME_MAX_LENGTH) {
        throw new IdentityValidationError("username", `username must be ${exports.USERNAME_MIN_LENGTH}-${exports.USERNAME_MAX_LENGTH} characters`);
    }
    if (!USERNAME_PATTERN.test(username)) {
        throw new IdentityValidationError("username", "username may only contain lowercase letters, numbers, dots, underscores, and hyphens, and must start with a letter or number");
    }
    return username;
}
function normalizeDisplayName(value) {
    return normalizeOptionalString(value, "display_name", exports.DISPLAY_NAME_MAX_LENGTH);
}
function normalizeAvatarUrl(value) {
    const avatarUrl = normalizeOptionalString(value, "avatar_url", exports.AVATAR_URL_MAX_LENGTH);
    if (avatarUrl === null) {
        return null;
    }
    let parsed;
    try {
        parsed = new URL(avatarUrl);
    }
    catch {
        throw new IdentityValidationError("avatar_url", "avatar_url must be a valid HTTP or HTTPS URL");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new IdentityValidationError("avatar_url", "avatar_url must use HTTP or HTTPS");
    }
    return avatarUrl;
}
function normalizeProfileInput(value) {
    const input = requireRecord(value);
    return {
        username: normalizeUsername(input.username),
        display_name: normalizeDisplayName(input.display_name),
        avatar_url: normalizeAvatarUrl(input.avatar_url),
    };
}
function normalizeProfilePatch(value) {
    const input = requireRecord(value);
    const patch = {};
    if (Object.hasOwn(input, "display_name")) {
        patch.display_name = normalizeDisplayName(input.display_name);
    }
    if (Object.hasOwn(input, "avatar_url")) {
        patch.avatar_url = normalizeAvatarUrl(input.avatar_url);
    }
    if (Object.keys(patch).length === 0) {
        throw new IdentityValidationError("body", "display_name or avatar_url is required");
    }
    return patch;
}
function normalizeIdentifier(value, field, maxLength) {
    if (typeof value !== "string") {
        throw new IdentityValidationError(field, `${field} must be a string`);
    }
    const normalized = value.trim();
    if (!normalized || normalized.length > maxLength) {
        throw new IdentityValidationError(field, `${field} must be 1-${maxLength} characters`);
    }
    return normalized;
}
function normalizeMessageId(value) {
    return normalizeIdentifier(value, "message_id", exports.MESSAGE_ID_MAX_LENGTH);
}
function normalizeThreadId(value) {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    return normalizeIdentifier(value, "thread_id", exports.THREAD_ID_MAX_LENGTH);
}
function normalizeMessageIdBatch(value) {
    const input = requireRecord(value);
    if (!Array.isArray(input.message_ids)) {
        throw new IdentityValidationError("message_ids", "message_ids must be an array");
    }
    if (input.message_ids.length > exports.MESSAGE_AUTHOR_BATCH_MAX_SIZE) {
        throw new IdentityValidationError("message_ids", `message_ids must contain at most ${exports.MESSAGE_AUTHOR_BATCH_MAX_SIZE} items`);
    }
    return Array.from(new Set(input.message_ids.map((messageId) => normalizeMessageId(messageId))));
}
//# sourceMappingURL=identity-validation.js.map