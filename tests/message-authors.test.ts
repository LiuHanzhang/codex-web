import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageAuthorsService } from "../src/browser/message-authors";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MessageAuthorsService", () => {
  it("batches and deduplicates requests made in the same microtask", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { message_ids: string[] };
      return new Response(
        JSON.stringify({
          authors: Object.fromEntries(
            body.message_ids.map((messageId) => [
              messageId,
              {
                message_id: messageId,
                thread_id: "thread-1",
                username: "alice",
                display_name: null,
                avatar_url: null,
                created_at_ms: 1,
                updated_at_ms: 1,
              },
            ]),
          ),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const service = new MessageAuthorsService();
    const [first, duplicate, second] = await Promise.all([
      service.get("message-1"),
      service.get("message-1"),
      service.get("message-2"),
    ]);
    expect(first?.username).toBe("alice");
    expect(duplicate).toEqual(first);
    expect(second?.message_id).toBe("message-2");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      message_ids: ["message-1", "message-2"],
    });
    await service.get("message-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns null without caching transport failures", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authors: {} }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const service = new MessageAuthorsService();
    expect(await service.get("message-1")).toBeNull();
    expect(await service.get("message-1")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("deduplicates lookups while a batch request is in flight", async () => {
    let finishRequest!: () => void;
    const requestGate = new Promise<void>((resolve) => {
      finishRequest = resolve;
    });
    const fetchMock = vi.fn(async () => {
      await requestGate;
      return new Response(JSON.stringify({ authors: {} }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const service = new MessageAuthorsService();
    const first = service.get("message-1");
    await Promise.resolve();
    const duplicate = service.get("message-1");
    expect(duplicate).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finishRequest();
    await expect(first).resolves.toBeNull();
    await expect(duplicate).resolves.toBeNull();
  });

  it("refetches when an author update arrives during an in-flight lookup", async () => {
    let finishStaleRequest!: () => void;
    const staleRequestGate = new Promise<void>((resolve) => {
      finishStaleRequest = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => {
        await staleRequestGate;
        return new Response(JSON.stringify({ authors: {} }), { status: 200 });
      })
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            authors: {
              "message-1": {
                message_id: "message-1",
                thread_id: "thread-1",
                username: "alice",
                display_name: "Alice",
                avatar_url: null,
                created_at_ms: 1,
                updated_at_ms: 1,
              },
            },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const service = new MessageAuthorsService();
    const listener = vi.fn();
    service.subscribe("message-1", listener);

    const initialLookup = service.get("message-1");
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    service.invalidateMessage("message-1");
    finishStaleRequest();

    await expect(initialLookup).resolves.toBeNull();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await vi.waitFor(() =>
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({ username: "alice" }),
      ),
    );
    await expect(service.get("message-1")).resolves.toMatchObject({
      username: "alice",
    });
  });

  it("does not retain a stale null after an in-flight lookup is invalidated", async () => {
    let finishStaleRequest!: () => void;
    const staleRequestGate = new Promise<void>((resolve) => {
      finishStaleRequest = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => {
        await staleRequestGate;
        return new Response(JSON.stringify({ authors: {} }), { status: 200 });
      })
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            authors: {
              "message-1": {
                message_id: "message-1",
                thread_id: "thread-1",
                username: "alice",
                display_name: null,
                avatar_url: null,
                created_at_ms: 1,
                updated_at_ms: 1,
              },
            },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const service = new MessageAuthorsService();

    const initialLookup = service.get("message-1");
    await Promise.resolve();
    service.invalidateMessage("message-1");
    finishStaleRequest();
    await expect(initialLookup).resolves.toBeNull();

    await expect(service.get("message-1")).resolves.toMatchObject({
      username: "alice",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
