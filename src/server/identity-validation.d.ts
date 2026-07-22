export declare const USERNAME_MIN_LENGTH = 2;
export declare const USERNAME_MAX_LENGTH = 64;
export declare const DISPLAY_NAME_MAX_LENGTH = 80;
export declare const AVATAR_URL_MAX_LENGTH = 2048;
export declare const MESSAGE_ID_MAX_LENGTH = 256;
export declare const THREAD_ID_MAX_LENGTH = 256;
export declare const MESSAGE_AUTHOR_BATCH_MAX_SIZE = 200;
export declare class IdentityValidationError extends Error {
    readonly field: string;
    constructor(field: string, message: string);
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
export declare function normalizeUsername(value: unknown): string;
export declare function normalizeDisplayName(value: unknown): string | null;
export declare function normalizeAvatarUrl(value: unknown): string | null;
export declare function normalizeProfileInput(value: unknown): ProfileInput;
export declare function normalizeProfilePatch(value: unknown): ProfilePatch;
export declare function normalizeMessageId(value: unknown): string;
export declare function normalizeThreadId(value: unknown): string | null;
export declare function normalizeMessageIdBatch(value: unknown): string[];
//# sourceMappingURL=identity-validation.d.ts.map