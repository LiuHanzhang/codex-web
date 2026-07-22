import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerIdentityRoutes } from "../src/server/identity-routes";
import { IdentityStore } from "../src/server/identity-store";

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup();
  }
});

function createApi() {
  const app = Fastify({ bodyLimit: 64 * 1024 });
  const store = new IdentityStore({
    databasePath: ":memory:",
    now: () => 1_000,
  });
  const onProfileUpdated = vi.fn();
  registerIdentityRoutes(app, { identityStore: store, onProfileUpdated });
  cleanups.push(async () => {
    await app.close();
    store.close();
  });
  return { app, onProfileUpdated, store };
}

describe("identity HTTP routes", () => {
  it("selects, restores, and edits a normalized profile", async () => {
    const { app, onProfileUpdated } = createApi();
    const selected = await app.inject({
      method: "POST",
      url: "/__backend/profiles/select",
      payload: {
        username: " Alice.Dev ",
        display_name: " Alice ",
        avatar_url: "https://example.com/alice.png",
      },
    });
    expect(selected.statusCode).toBe(200);
    expect(selected.json()).toMatchObject({
      created: true,
      profile: {
        username: "alice.dev",
        display_name: "Alice",
        avatar_url: "https://example.com/alice.png",
      },
    });

    const restored = await app.inject({
      method: "GET",
      url: "/__backend/profiles/ALICE.DEV",
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json().profile.username).toBe("alice.dev");

    const updated = await app.inject({
      method: "PATCH",
      url: "/__backend/profiles/alice.dev",
      payload: { display_name: "Alice Smith", avatar_url: "" },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().profile).toMatchObject({
      display_name: "Alice Smith",
      avatar_url: null,
    });
    expect(onProfileUpdated).toHaveBeenCalledWith("alice.dev");
  });

  it("returns structured validation and missing-profile errors", async () => {
    const { app } = createApi();
    const invalid = await app.inject({
      method: "POST",
      url: "/__backend/profiles/select",
      payload: { username: "bad user" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({
      error: "invalid_identity_input",
      field: "username",
    });

    const missing = await app.inject({
      method: "GET",
      url: "/__backend/profiles/missing",
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error).toBe("profile_not_found");
  });

  it("returns the author mapping through the batch endpoint", async () => {
    const { app, store } = createApi();
    store.selectProfile({
      username: "alice",
      display_name: "Alice",
      avatar_url: null,
    });
    store.recordMessageAuthor({
      messageId: "message-1",
      threadId: "thread-1",
      username: "alice",
    });

    const response = await app.inject({
      method: "POST",
      url: "/__backend/message-authors/batch",
      payload: { message_ids: ["message-1", "unknown"] },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      authors: {
        "message-1": expect.objectContaining({
          username: "alice",
          message_id: "message-1",
          thread_id: "thread-1",
        }),
      },
    });
  });
});
