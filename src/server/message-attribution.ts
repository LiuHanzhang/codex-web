export type MessageAttribution = {
  messageId: string;
  threadId: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseBody(body: unknown): Record<string, unknown> | null {
  if (isRecord(body)) {
    return body;
  }
  if (typeof body !== "string" || !body) {
    return null;
  }
  try {
    const parsed = JSON.parse(body) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function nestedRecord(
  record: Record<string, unknown>,
  key: string,
): Record<string, unknown> | null {
  const value = record[key];
  return isRecord(value) ? value : null;
}

function attribution(
  messageIdValue: unknown,
  threadIdValue: unknown,
): MessageAttribution | null {
  const messageId = nonEmptyString(messageIdValue);
  if (!messageId) {
    return null;
  }
  return {
    messageId,
    threadId: nonEmptyString(threadIdValue),
  };
}

function extractAppServerAttribution(
  message: Record<string, unknown>,
): MessageAttribution | null {
  if (
    message.type !== "mcp-request" &&
    message.type !== "thread-prewarm-start"
  ) {
    return null;
  }
  const request = nestedRecord(message, "request");
  const params = request ? nestedRecord(request, "params") : null;
  if (!request || !params) {
    return null;
  }
  switch (request.method) {
    case "thread/start":
    case "turn/start":
    case "turn/steer":
      return attribution(params.clientUserMessageId, params.threadId);
    default:
      return null;
  }
}

function extractFollowerAttribution(
  body: Record<string, unknown>,
): MessageAttribution | null {
  const params = nestedRecord(body, "params");
  if (!params) {
    return null;
  }
  switch (body.method) {
    case "thread-follower-start-turn": {
      const turnStartParams = nestedRecord(params, "turnStartParams");
      return attribution(
        turnStartParams?.clientUserMessageId,
        params.conversationId,
      );
    }
    case "thread-follower-steer-turn":
      return attribution(
        params.clientUserMessageId ??
          nestedRecord(params, "restoreMessage")?.id,
        params.conversationId,
      );
    default:
      return null;
  }
}

function extractLegacyFetchAttribution(
  message: Record<string, unknown>,
): MessageAttribution | null {
  if (
    message.type !== "fetch" ||
    typeof message.url !== "string" ||
    typeof message.method !== "string" ||
    message.method.toUpperCase() !== "POST"
  ) {
    return null;
  }
  const body = parseBody(message.body);
  if (!body) {
    return null;
  }

  if (message.url === "vscode://codex/ipc-request") {
    return extractFollowerAttribution(body);
  }

  const threadId = body.conversationId;
  switch (message.url) {
    case "vscode://codex/start-conversation":
      return attribution(body.clientUserMessageId, null);
    case "vscode://codex/start-turn-for-host":
      return attribution(
        nestedRecord(body, "params")?.clientUserMessageId,
        threadId,
      );
    case "vscode://codex/steer-turn-for-host":
      return attribution(nestedRecord(body, "restoreMessage")?.id, threadId);
    case "vscode://codex/thread-follower-start-turn-for-host":
      return attribution(
        nestedRecord(body, "turnStartParams")?.clientUserMessageId,
        threadId,
      );
    case "vscode://codex/thread-follower-steer-turn-for-host":
      return attribution(
        nestedRecord(body, "restoreMessage")?.id ?? body.clientUserMessageId,
        threadId,
      );
    default:
      return null;
  }
}

export function extractMessageAttribution(
  channel: string,
  args: unknown[],
): MessageAttribution | null {
  if (channel !== "codex_desktop:message-from-view" || args.length !== 1) {
    return null;
  }
  if (!isRecord(args[0])) {
    return null;
  }
  return (
    extractAppServerAttribution(args[0]) ??
    extractLegacyFetchAttribution(args[0])
  );
}
