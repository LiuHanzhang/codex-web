import type { UserProfile } from "./identity";

export type MessageAuthor = UserProfile & {
  message_id: string;
  thread_id: string | null;
};

type AuthorListener = (author: MessageAuthor | null) => void;
type PendingRequest = {
  promise: Promise<MessageAuthor | null>;
  resolve: (author: MessageAuthor | null) => void;
};

export class MessageAuthorsService {
  private readonly cache = new Map<string, MessageAuthor | null>();
  private readonly listeners = new Map<string, Set<AuthorListener>>();
  private readonly pending = new Map<string, PendingRequest>();
  private readonly inFlight = new Map<string, Promise<MessageAuthor | null>>();
  private readonly invalidatedDuringRequest = new Set<string>();
  private flushScheduled = false;

  getCached(messageId: string): MessageAuthor | null | undefined {
    return this.cache.get(messageId);
  }

  get(messageId: string): Promise<MessageAuthor | null> {
    if (this.cache.has(messageId)) {
      return Promise.resolve(this.cache.get(messageId) ?? null);
    }
    const existing =
      this.pending.get(messageId)?.promise ?? this.inFlight.get(messageId);
    if (existing) {
      return existing;
    }
    let resolve!: (author: MessageAuthor | null) => void;
    const promise = new Promise<MessageAuthor | null>((nextResolve) => {
      resolve = nextResolve;
    });
    this.pending.set(messageId, { promise, resolve });
    this.scheduleFlush();
    return promise;
  }

  subscribe(messageId: string, listener: AuthorListener): () => void {
    const listeners = this.listeners.get(messageId) ?? new Set();
    listeners.add(listener);
    this.listeners.set(messageId, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        this.listeners.delete(messageId);
      }
    };
  }

  invalidateMessage(messageId: string): void {
    this.cache.delete(messageId);
    if (this.pending.has(messageId) || this.inFlight.has(messageId)) {
      this.invalidatedDuringRequest.add(messageId);
      return;
    }
    if (this.listeners.has(messageId)) {
      void this.get(messageId).then((author) => this.emit(messageId, author));
    }
  }

  invalidateProfile(username: string): void {
    const affectedMessageIds: string[] = [];
    for (const [messageId, author] of this.cache) {
      if (author?.username === username) {
        this.cache.delete(messageId);
        affectedMessageIds.push(messageId);
      }
    }
    for (const messageId of affectedMessageIds) {
      if (this.listeners.has(messageId)) {
        void this.get(messageId).then((author) => this.emit(messageId, author));
      }
    }
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) {
      return;
    }
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      void this.flush();
    });
  }

  private async flush(): Promise<void> {
    const messageIds = Array.from(this.pending.keys()).slice(0, 200);
    if (messageIds.length === 0) {
      return;
    }
    const requests = new Map(
      messageIds.map((messageId) => [messageId, this.pending.get(messageId)!]),
    );
    for (const messageId of messageIds) {
      this.pending.delete(messageId);
      this.inFlight.set(messageId, requests.get(messageId)!.promise);
    }
    try {
      const response = await fetch("/__backend/message-authors/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message_ids: messageIds }),
      });
      if (!response.ok) {
        throw new Error(`Author lookup failed (${response.status})`);
      }
      const payload = (await response.json()) as {
        authors?: Record<string, MessageAuthor>;
      };
      for (const messageId of messageIds) {
        const author = payload.authors?.[messageId] ?? null;
        this.cache.set(messageId, author);
        requests.get(messageId)?.resolve(author);
      }
    } catch (error) {
      console.warn("[identity] failed to load message authors", error);
      for (const messageId of messageIds) {
        requests.get(messageId)?.resolve(null);
      }
    } finally {
      for (const messageId of messageIds) {
        this.inFlight.delete(messageId);
        if (this.invalidatedDuringRequest.delete(messageId)) {
          this.cache.delete(messageId);
          if (this.listeners.has(messageId)) {
            void this.get(messageId).then((author) =>
              this.emit(messageId, author),
            );
          }
        }
      }
    }
    if (this.pending.size > 0) {
      this.scheduleFlush();
    }
  }

  private emit(messageId: string, author: MessageAuthor | null): void {
    for (const listener of this.listeners.get(messageId) ?? []) {
      listener(author);
    }
  }
}

export const messageAuthorsService = new MessageAuthorsService();
