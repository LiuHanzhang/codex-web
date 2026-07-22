import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { IdentityStore, ProfileNotFoundError } from "../src/server/identity-store";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function createStore(now = () => 1_000): IdentityStore {
  return new IdentityStore({ databasePath: ":memory:", now });
}

describe("IdentityStore", () => {
  it("creates one case-insensitive profile without overwriting it on select", () => {
    const store = createStore();
    const first = store.selectProfile({
      username: "alice",
      display_name: "Alice",
      avatar_url: null,
    });
    const second = store.selectProfile({
      username: "ALICE",
      display_name: "Replacement",
      avatar_url: "https://example.com/replacement.png",
    });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.profile).toMatchObject({
      username: "alice",
      display_name: "Alice",
      avatar_url: null,
    });
    store.close();
  });

  it("edits optional profile fields without changing username", () => {
    let timestamp = 1_000;
    const store = createStore(() => timestamp++);
    store.selectProfile({
      username: "alice",
      display_name: null,
      avatar_url: null,
    });
    expect(
      store.updateProfile("Alice", {
        display_name: "Alice Smith",
        avatar_url: "https://example.com/alice.png",
      }),
    ).toMatchObject({
      username: "alice",
      display_name: "Alice Smith",
      avatar_url: "https://example.com/alice.png",
    });
    expect(() => store.updateProfile("missing", { display_name: null })).toThrow(
      ProfileNotFoundError,
    );
    store.close();
  });

  it("keeps the first author when a message is recorded more than once", () => {
    const store = createStore();
    for (const username of ["alice", "bob"]) {
      store.selectProfile({ username, display_name: null, avatar_url: null });
    }
    expect(
      store.recordMessageAuthor({
        messageId: "message-1",
        threadId: "thread-1",
        username: "alice",
      }),
    ).toBe(true);
    expect(
      store.recordMessageAuthor({
        messageId: "message-1",
        threadId: "thread-1",
        username: "bob",
      }),
    ).toBe(false);
    expect(store.getMessageAuthors(["message-1", "missing"])).toEqual({
      "message-1": expect.objectContaining({
        message_id: "message-1",
        thread_id: "thread-1",
        username: "alice",
      }),
    });
    store.close();
  });

  it("persists profiles and author mappings across database reopen", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "codex-web-test-"));
    temporaryDirectories.push(directory);
    const databasePath = path.join(directory, "identity.sqlite");
    const firstStore = new IdentityStore({ databasePath });
    firstStore.selectProfile({
      username: "alice",
      display_name: null,
      avatar_url: null,
    });
    firstStore.recordMessageAuthor({
      messageId: "message-1",
      username: "alice",
    });
    firstStore.close();

    const reopenedStore = new IdentityStore({ databasePath });
    expect(reopenedStore.getProfile("alice")?.username).toBe("alice");
    expect(reopenedStore.getMessageAuthors(["message-1"])["message-1"])
      .toMatchObject({ username: "alice", thread_id: null });
    reopenedStore.close();
  });
});
