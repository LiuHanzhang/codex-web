import { describe, expect, it } from "vitest";
import {
  IdentityValidationError,
  normalizeAvatarUrl,
  normalizeMessageIdBatch,
  normalizeProfileInput,
  normalizeProfilePatch,
  normalizeUsername,
} from "../src/server/identity-validation";

describe("identity validation", () => {
  it("normalizes usernames and optional fields", () => {
    expect(normalizeProfileInput({ username: "  Alice.Smith  " })).toEqual({
      username: "alice.smith",
      display_name: null,
      avatar_url: null,
    });
    expect(
      normalizeProfileInput({
        username: "alice",
        display_name: "  Alice Smith  ",
        avatar_url: " https://example.com/alice.png ",
      }),
    ).toEqual({
      username: "alice",
      display_name: "Alice Smith",
      avatar_url: "https://example.com/alice.png",
    });
  });

  it.each(["a", "_alice", "alice space", "Alice!", "a".repeat(65)])(
    "rejects invalid username %s",
    (username) => {
      expect(() => normalizeUsername(username)).toThrow(
        IdentityValidationError,
      );
    },
  );

  it("only accepts HTTP avatar URLs", () => {
    expect(normalizeAvatarUrl("http://example.com/a.png")).toBe(
      "http://example.com/a.png",
    );
    expect(() => normalizeAvatarUrl("data:image/png;base64,abc")).toThrow(
      /HTTP or HTTPS/,
    );
    expect(() => normalizeAvatarUrl("javascript:alert(1)")).toThrow(
      /HTTP or HTTPS/,
    );
  });

  it("supports partial profile edits and rejects empty patches", () => {
    expect(normalizeProfilePatch({ display_name: " " })).toEqual({
      display_name: null,
    });
    expect(() => normalizeProfilePatch({})).toThrow(/is required/);
  });

  it("deduplicates bounded message id batches", () => {
    expect(
      normalizeMessageIdBatch({ message_ids: ["message-1", "message-1"] }),
    ).toEqual(["message-1"]);
    expect(() =>
      normalizeMessageIdBatch({
        message_ids: Array.from({ length: 201 }, (_, index) => `m-${index}`),
      }),
    ).toThrow(/at most 200/);
  });
});
