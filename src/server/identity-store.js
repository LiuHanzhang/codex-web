"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IdentityStore = exports.ProfileNotFoundError = void 0;
exports.getDefaultIdentityDatabasePath = getDefaultIdentityDatabasePath;
const node_fs_1 = require("node:fs");
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const identity_validation_1 = require("./identity-validation");
class ProfileNotFoundError extends Error {
    constructor(username) {
        super(`profile not found: ${username}`);
        this.name = "ProfileNotFoundError";
    }
}
exports.ProfileNotFoundError = ProfileNotFoundError;
function getDefaultIdentityDatabasePath() {
    const dataDirectory = process.env.CODEX_WEB_DATA_DIR?.trim() ||
        node_path_1.default.join(node_os_1.default.homedir(), ".codex-web");
    return node_path_1.default.join(dataDirectory, "codex-web.sqlite");
}
class IdentityStore {
    databasePath;
    database;
    now;
    constructor({ databasePath = getDefaultIdentityDatabasePath(), now = Date.now, } = {}) {
        this.databasePath = databasePath;
        this.now = now;
        if (databasePath !== ":memory:") {
            (0, node_fs_1.mkdirSync)(node_path_1.default.dirname(databasePath), { recursive: true });
        }
        this.database = new better_sqlite3_1.default(databasePath);
        this.database.pragma("foreign_keys = ON");
        this.database.pragma("journal_mode = WAL");
        this.database.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        username TEXT PRIMARY KEY COLLATE NOCASE,
        display_name TEXT,
        avatar_url TEXT,
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS message_authors (
        message_id TEXT PRIMARY KEY,
        username TEXT NOT NULL REFERENCES profiles(username),
        thread_id TEXT,
        created_at_ms INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS message_authors_thread_id_idx
        ON message_authors(thread_id);
    `);
    }
    close() {
        this.database.close();
    }
    getProfile(usernameValue) {
        const username = (0, identity_validation_1.normalizeUsername)(usernameValue);
        return (this.database
            .prepare(`SELECT username, display_name, avatar_url, created_at_ms, updated_at_ms
           FROM profiles
           WHERE username = ?`)
            .get(username) ?? null);
    }
    selectProfile(input) {
        const timestamp = this.now();
        const result = this.database
            .prepare(`INSERT OR IGNORE INTO profiles
          (username, display_name, avatar_url, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?)`)
            .run(input.username, input.display_name, input.avatar_url, timestamp, timestamp);
        const profile = this.getProfile(input.username);
        if (!profile) {
            throw new Error(`failed to select profile: ${input.username}`);
        }
        return { created: result.changes > 0, profile };
    }
    updateProfile(usernameValue, patch) {
        const username = (0, identity_validation_1.normalizeUsername)(usernameValue);
        const current = this.getProfile(username);
        if (!current) {
            throw new ProfileNotFoundError(username);
        }
        const displayName = Object.hasOwn(patch, "display_name")
            ? (patch.display_name ?? null)
            : current.display_name;
        const avatarUrl = Object.hasOwn(patch, "avatar_url")
            ? (patch.avatar_url ?? null)
            : current.avatar_url;
        this.database
            .prepare(`UPDATE profiles
         SET display_name = ?, avatar_url = ?, updated_at_ms = ?
         WHERE username = ?`)
            .run(displayName, avatarUrl, this.now(), username);
        const updated = this.getProfile(username);
        if (!updated) {
            throw new ProfileNotFoundError(username);
        }
        return updated;
    }
    recordMessageAuthor({ messageId: messageIdValue, threadId: threadIdValue, username: usernameValue, }) {
        const messageId = (0, identity_validation_1.normalizeMessageId)(messageIdValue);
        const threadId = (0, identity_validation_1.normalizeThreadId)(threadIdValue);
        const username = (0, identity_validation_1.normalizeUsername)(usernameValue);
        if (!this.getProfile(username)) {
            throw new ProfileNotFoundError(username);
        }
        const result = this.database
            .prepare(`INSERT OR IGNORE INTO message_authors
          (message_id, username, thread_id, created_at_ms)
         VALUES (?, ?, ?, ?)`)
            .run(messageId, username, threadId, this.now());
        return result.changes > 0;
    }
    getMessageAuthors(messageIds) {
        if (messageIds.length === 0) {
            return {};
        }
        const normalizedIds = Array.from(new Set(messageIds.map((messageId) => (0, identity_validation_1.normalizeMessageId)(messageId))));
        const placeholders = normalizedIds.map(() => "?").join(", ");
        const rows = this.database
            .prepare(`SELECT
           message_authors.message_id,
           message_authors.thread_id,
           profiles.username,
           profiles.display_name,
           profiles.avatar_url,
           profiles.created_at_ms,
           profiles.updated_at_ms
         FROM message_authors
         INNER JOIN profiles ON profiles.username = message_authors.username
         WHERE message_authors.message_id IN (${placeholders})`)
            .all(...normalizedIds);
        return Object.fromEntries(rows.map((row) => [row.message_id, row]));
    }
}
exports.IdentityStore = IdentityStore;
//# sourceMappingURL=identity-store.js.map