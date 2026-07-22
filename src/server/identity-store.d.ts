import { type ProfileInput, type ProfilePatch } from "./identity-validation";
export type UserProfile = {
    avatar_url: string | null;
    created_at_ms: number;
    display_name: string | null;
    updated_at_ms: number;
    username: string;
};
export type MessageAuthor = UserProfile & {
    message_id: string;
    thread_id: string | null;
};
export declare class ProfileNotFoundError extends Error {
    constructor(username: string);
}
export declare function getDefaultIdentityDatabasePath(): string;
export declare class IdentityStore {
    readonly databasePath: string;
    private readonly database;
    private readonly now;
    constructor({ databasePath, now, }?: {
        databasePath?: string;
        now?: () => number;
    });
    close(): void;
    getProfile(usernameValue: unknown): UserProfile | null;
    selectProfile(input: ProfileInput): {
        created: boolean;
        profile: UserProfile;
    };
    updateProfile(usernameValue: unknown, patch: ProfilePatch): UserProfile;
    recordMessageAuthor({ messageId: messageIdValue, threadId: threadIdValue, username: usernameValue, }: {
        messageId: unknown;
        threadId?: unknown;
        username: unknown;
    }): boolean;
    getMessageAuthors(messageIds: string[]): Record<string, MessageAuthor>;
}
//# sourceMappingURL=identity-store.d.ts.map