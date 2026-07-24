// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { bindMessageAuthorElement } from "../src/browser/message-author-renderer";
import type { MessageAuthor } from "../src/browser/message-authors";

afterEach(() => {
  document.body.innerHTML = "";
});

function author(
  overrides: Partial<MessageAuthor> = {},
): MessageAuthor {
  return {
    message_id: "message-1",
    thread_id: "thread-1",
    username: "alice",
    display_name: null,
    avatar_url: null,
    created_at_ms: 1,
    updated_at_ms: 1,
    ...overrides,
  };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("message author element", () => {
  it("stays hidden when no author mapping exists", async () => {
    const element = document.createElement("codex-web-message-author");
    document.body.append(element);
    const service = {
      get: vi.fn(async () => null),
      subscribe: vi.fn(() => () => undefined),
    };
    const unbind = bindMessageAuthorElement(element, "unknown", service);
    await flush();
    expect(element.style.display).toBe("none");
    expect(element.childElementCount).toBe(0);
    unbind();
  });

  it("renders an author and removes a failed optional avatar", async () => {
    const element = document.createElement("codex-web-message-author");
    element.style.display = "none";
    document.body.append(element);
    const service = {
      get: vi.fn(async () =>
        author({
          display_name: "Alice Smith",
          avatar_url: "https://example.com/missing.png",
        }),
      ),
      subscribe: vi.fn(() => () => undefined),
    };
    const unbind = bindMessageAuthorElement(element, "message-1", service);
    await flush();
    expect(element.textContent).toBe("Alice Smith · @alice");
    expect(element.style.display).toBe("flex");
    const avatar = element.querySelector("img");
    expect(avatar).not.toBeNull();
    avatar?.dispatchEvent(new Event("error"));
    expect(element.querySelector("img")).toBeNull();
    unbind();
  });

  it("renders the preview variant as right-aligned small text without an avatar", async () => {
    const element = document.createElement("codex-web-message-author");
    element.setAttribute("variant", "preview");
    document.body.append(element);
    const service = {
      get: vi.fn(async () =>
        author({
          display_name: "Alice Smith",
          avatar_url: "https://example.com/alice.png",
        }),
      ),
      subscribe: vi.fn(() => () => undefined),
    };
    const unbind = bindMessageAuthorElement(element, "message-1", service);
    await flush();
    expect(element.textContent).toBe("Alice Smith · @alice");
    expect(element.className).toContain("w-full");
    expect(element.className).toContain("text-right");
    expect(element.className).toContain("text-[11px]");
    expect(element.className).toContain(
      "text-token-description-foreground",
    );
    expect(element.querySelector("img")).toBeNull();
    unbind();
  });

  it("reacts to profile updates and unsubscribes on cleanup", async () => {
    const element = document.createElement("codex-web-message-author");
    document.body.append(element);
    let listener: ((author: MessageAuthor | null) => void) | null = null;
    const unsubscribe = vi.fn();
    const service = {
      get: vi.fn(async () => null),
      subscribe: vi.fn(
        (_messageId: string, nextListener: (author: MessageAuthor | null) => void) => {
          listener = nextListener;
          return unsubscribe;
        },
      ),
    };
    const unbind = bindMessageAuthorElement(element, "message-1", service);
    await flush();
    (listener as ((author: MessageAuthor | null) => void) | null)?.(
      author({ display_name: "Alice" }),
    );
    expect(element.textContent).toBe("Alice · @alice");
    unbind();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(element.style.display).toBe("none");
  });
});
