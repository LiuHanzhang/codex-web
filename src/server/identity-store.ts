import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import {
  normalizeMessageId,
  normalizeThreadId,
  normalizeUsername,
  type ProfileInput,
  type ProfilePatch,
} from "./identity-validation";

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

type ProfileRow = UserProfile;
type MessageAuthorRow = MessageAuthor;

export class ProfileNotFoundError extends Error {
  constructor(username: string) {
    super(`profile not found: ${username}`);
    this.name = "ProfileNotFoundError";
  }
}

export function getDefaultIdentityDatabasePath(): string {
  const dataDirectory =
    process.env.CODEX_WEB_DATA_DIR?.trim() ||
    path.join(os.homedir(), ".codex-web");
  return path.join(dataDirectory, "codex-web.sqlite");
}

export class IdentityStore {
  readonly databasePath: string;
  private readonly database: Database.Database;
  private readonly now: () => number;

  constructor({
    databasePath = getDefaultIdentityDatabasePath(),
    now = Date.now,
  }: {
    databasePath?: string;
    now?: () => number;
  } = {}) {
    this.databasePath = databasePath;
    this.now = now;
    if (databasePath !== ":memory:") {
      mkdirSync(path.dirname(databasePath), { recursive: true });
    }
    this.database = new Database(databasePath);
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

  close(): void {
    this.database.close();
  }

  getProfile(usernameValue: unknown): UserProfile | null {
    const username = normalizeUsername(usernameValue);
    return (
      (this.database
        .prepare(
          `SELECT username, display_name, avatar_url, created_at_ms, updated_at_ms
           FROM profiles
           WHERE username = ?`,
        )
        .get(username) as ProfileRow | undefined) ?? null
    );
  }

  selectProfile(input: ProfileInput): {
    created: boolean;
    profile: UserProfile;
  } {
    const timestamp = this.now();
    const result = this.database
      .prepare(
        `INSERT OR IGNORE INTO profiles
          (username, display_name, avatar_url, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        input.username,
        input.display_name,
        input.avatar_url,
        timestamp,
        timestamp,
      );
    const profile = this.getProfile(input.username);
    if (!profile) {
      throw new Error(`failed to select profile: ${input.username}`);
    }
    return { created: result.changes > 0, profile };
  }

  updateProfile(usernameValue: unknown, patch: ProfilePatch): UserProfile {
    const username = normalizeUsername(usernameValue);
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
      .prepare(
        `UPDATE profiles
         SET display_name = ?, avatar_url = ?, updated_at_ms = ?
         WHERE username = ?`,
      )
      .run(displayName, avatarUrl, this.now(), username);
    const updated = this.getProfile(username);
    if (!updated) {
      throw new ProfileNotFoundError(username);
    }
    return updated;
  }

  recordMessageAuthor({
    messageId: messageIdValue,
    threadId: threadIdValue,
    username: usernameValue,
  }: {
    messageId: unknown;
    threadId?: unknown;
    username: unknown;
  }): boolean {
    const messageId = normalizeMessageId(messageIdValue);
    const threadId = normalizeThreadId(threadIdValue);
    const username = normalizeUsername(usernameValue);
    if (!this.getProfile(username)) {
      throw new ProfileNotFoundError(username);
    }
    const result = this.database
      .prepare(
        `INSERT OR IGNORE INTO message_authors
          (message_id, username, thread_id, created_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
      .run(messageId, username, threadId, this.now());
    return result.changes > 0;
  }

  getMessageAuthors(messageIds: string[]): Record<string, MessageAuthor> {
    if (messageIds.length === 0) {
      return {};
    }
    const normalizedIds = Array.from(
      new Set(messageIds.map((messageId) => normalizeMessageId(messageId))),
    );
    const placeholders = normalizedIds.map(() => "?").join(", ");
    const rows = this.database
      .prepare(
        `SELECT
           message_authors.message_id,
           message_authors.thread_id,
           profiles.username,
           profiles.display_name,
           profiles.avatar_url,
           profiles.created_at_ms,
           profiles.updated_at_ms
         FROM message_authors
         INNER JOIN profiles ON profiles.username = message_authors.username
         WHERE message_authors.message_id IN (${placeholders})`,
      )
      .all(...normalizedIds) as MessageAuthorRow[];
    return Object.fromEntries(rows.map((row) => [row.message_id, row]));
  }
}
