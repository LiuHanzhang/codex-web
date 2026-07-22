export const USERNAME_MIN_LENGTH = 2;
export const USERNAME_MAX_LENGTH = 64;
export const DISPLAY_NAME_MAX_LENGTH = 80;
export const AVATAR_URL_MAX_LENGTH = 2_048;
export const MESSAGE_ID_MAX_LENGTH = 256;
export const THREAD_ID_MAX_LENGTH = 256;
export const MESSAGE_AUTHOR_BATCH_MAX_SIZE = 200;

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]+$/;

export class IdentityValidationError extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(message);
    this.name = "IdentityValidationError";
    this.field = field;
  }
}

export type ProfileInput = {
  avatar_url: string | null;
  display_name: string | null;
  username: string;
};

export type ProfilePatch = {
  avatar_url?: string | null;
  display_name?: string | null;
};

function requireRecord(
  value: unknown,
  field = "body",
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new IdentityValidationError(field, `${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

function normalizeOptionalString(
  value: unknown,
  field: string,
  maxLength: number,
): string | null {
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
    throw new IdentityValidationError(
      field,
      `${field} must be at most ${maxLength} characters`,
    );
  }
  return normalized;
}

export function normalizeUsername(value: unknown): string {
  if (typeof value !== "string") {
    throw new IdentityValidationError("username", "username is required");
  }
  const username = value.trim().toLowerCase();
  if (
    username.length < USERNAME_MIN_LENGTH ||
    username.length > USERNAME_MAX_LENGTH
  ) {
    throw new IdentityValidationError(
      "username",
      `username must be ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} characters`,
    );
  }
  if (!USERNAME_PATTERN.test(username)) {
    throw new IdentityValidationError(
      "username",
      "username may only contain lowercase letters, numbers, dots, underscores, and hyphens, and must start with a letter or number",
    );
  }
  return username;
}

export function normalizeDisplayName(value: unknown): string | null {
  return normalizeOptionalString(
    value,
    "display_name",
    DISPLAY_NAME_MAX_LENGTH,
  );
}

export function normalizeAvatarUrl(value: unknown): string | null {
  const avatarUrl = normalizeOptionalString(
    value,
    "avatar_url",
    AVATAR_URL_MAX_LENGTH,
  );
  if (avatarUrl === null) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(avatarUrl);
  } catch {
    throw new IdentityValidationError(
      "avatar_url",
      "avatar_url must be a valid HTTP or HTTPS URL",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new IdentityValidationError(
      "avatar_url",
      "avatar_url must use HTTP or HTTPS",
    );
  }
  return avatarUrl;
}

export function normalizeProfileInput(value: unknown): ProfileInput {
  const input = requireRecord(value);
  return {
    username: normalizeUsername(input.username),
    display_name: normalizeDisplayName(input.display_name),
    avatar_url: normalizeAvatarUrl(input.avatar_url),
  };
}

export function normalizeProfilePatch(value: unknown): ProfilePatch {
  const input = requireRecord(value);
  const patch: ProfilePatch = {};
  if (Object.hasOwn(input, "display_name")) {
    patch.display_name = normalizeDisplayName(input.display_name);
  }
  if (Object.hasOwn(input, "avatar_url")) {
    patch.avatar_url = normalizeAvatarUrl(input.avatar_url);
  }
  if (Object.keys(patch).length === 0) {
    throw new IdentityValidationError(
      "body",
      "display_name or avatar_url is required",
    );
  }
  return patch;
}

function normalizeIdentifier(
  value: unknown,
  field: string,
  maxLength: number,
): string {
  if (typeof value !== "string") {
    throw new IdentityValidationError(field, `${field} must be a string`);
  }
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new IdentityValidationError(
      field,
      `${field} must be 1-${maxLength} characters`,
    );
  }
  return normalized;
}

export function normalizeMessageId(value: unknown): string {
  return normalizeIdentifier(value, "message_id", MESSAGE_ID_MAX_LENGTH);
}

export function normalizeThreadId(value: unknown): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  return normalizeIdentifier(value, "thread_id", THREAD_ID_MAX_LENGTH);
}

export function normalizeMessageIdBatch(value: unknown): string[] {
  const input = requireRecord(value);
  if (!Array.isArray(input.message_ids)) {
    throw new IdentityValidationError(
      "message_ids",
      "message_ids must be an array",
    );
  }
  if (input.message_ids.length > MESSAGE_AUTHOR_BATCH_MAX_SIZE) {
    throw new IdentityValidationError(
      "message_ids",
      `message_ids must contain at most ${MESSAGE_AUTHOR_BATCH_MAX_SIZE} items`,
    );
  }
  return Array.from(
    new Set(input.message_ids.map((messageId) => normalizeMessageId(messageId))),
  );
}
