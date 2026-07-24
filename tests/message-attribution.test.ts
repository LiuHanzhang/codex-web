import { describe, expect, it } from "vitest";
import { extractMessageAttribution } from "../src/server/message-attribution";

function fetchArgs(url: string, body: unknown): unknown[] {
  return [
    {
      type: "fetch",
      method: "POST",
      requestId: "request-1",
      url,
      body: JSON.stringify(body),
    },
  ];
}

function appServerArgs(
  method: string,
  params: unknown,
  type = "mcp-request",
): unknown[] {
  return [
    {
      type,
      hostId: "local",
      request: {
        id: "request-1",
        method,
        params,
      },
    },
  ];
}

describe("extractMessageAttribution", () => {
  it.each([
    {
      name: "existing conversation turn",
      args: appServerArgs("turn/start", {
        threadId: "thread-1",
        clientUserMessageId: "message-1",
        input: [],
      }),
      expected: { messageId: "message-1", threadId: "thread-1" },
    },
    {
      name: "steering turn",
      args: appServerArgs("turn/steer", {
        threadId: "thread-1",
        clientUserMessageId: "message-2",
        input: [],
      }),
      expected: { messageId: "message-2", threadId: "thread-1" },
    },
    {
      name: "new conversation",
      args: appServerArgs("thread/start", {
        clientUserMessageId: "message-3",
        input: [],
      }),
      expected: { messageId: "message-3", threadId: null },
    },
    {
      name: "prewarmed new conversation",
      args: appServerArgs(
        "thread/start",
        { clientUserMessageId: "message-4", input: [] },
        "thread-prewarm-start",
      ),
      expected: { messageId: "message-4", threadId: null },
    },
  ])("extracts real App Server $name", ({ args, expected }) => {
    expect(
      extractMessageAttribution("codex_desktop:message-from-view", args),
    ).toEqual(expected);
  });

  it.each([
    {
      name: "thread follower turn",
      body: {
        method: "thread-follower-start-turn",
        params: {
          conversationId: "thread-2",
          turnStartParams: { clientUserMessageId: "message-5" },
        },
      },
      expected: { messageId: "message-5", threadId: "thread-2" },
    },
    {
      name: "thread follower steering turn",
      body: {
        method: "thread-follower-steer-turn",
        params: {
          conversationId: "thread-2",
          clientUserMessageId: "message-6",
          restoreMessage: { id: "restore-message" },
        },
      },
      expected: { messageId: "message-6", threadId: "thread-2" },
    },
  ])("extracts real $name IPC forwarding", ({ body, expected }) => {
    expect(
      extractMessageAttribution(
        "codex_desktop:message-from-view",
        fetchArgs("vscode://codex/ipc-request", body),
      ),
    ).toEqual(expected);
  });

  it.each([
    {
      name: "existing conversation turn",
      url: "vscode://codex/start-turn-for-host",
      body: {
        conversationId: "thread-1",
        params: { clientUserMessageId: "message-1", input: [] },
      },
      expected: { messageId: "message-1", threadId: "thread-1" },
    },
    {
      name: "steering turn",
      url: "vscode://codex/steer-turn-for-host",
      body: {
        conversationId: "thread-1",
        restoreMessage: { id: "message-2", context: {} },
      },
      expected: { messageId: "message-2", threadId: "thread-1" },
    },
    {
      name: "new conversation",
      url: "vscode://codex/start-conversation",
      body: { clientUserMessageId: "message-3", input: [] },
      expected: { messageId: "message-3", threadId: null },
    },
    {
      name: "thread follower turn",
      url: "vscode://codex/thread-follower-start-turn-for-host",
      body: {
        conversationId: "thread-2",
        turnStartParams: { clientUserMessageId: "message-4" },
      },
      expected: { messageId: "message-4", threadId: "thread-2" },
    },
    {
      name: "thread follower steering turn",
      url: "vscode://codex/thread-follower-steer-turn-for-host",
      body: {
        conversationId: "thread-2",
        clientUserMessageId: "message-5",
        restoreMessage: { id: "restore-message" },
      },
      expected: { messageId: "message-5", threadId: "thread-2" },
    },
  ])("keeps legacy $name attribution compatible", ({ url, body, expected }) => {
    expect(
      extractMessageAttribution(
        "codex_desktop:message-from-view",
        fetchArgs(url, body),
      ),
    ).toEqual(expected);
  });

  it.each([
    ["other-channel", fetchArgs("vscode://codex/start-conversation", {})],
    ["codex_desktop:message-from-view", [{ type: "open-in-browser" }]],
    [
      "codex_desktop:message-from-view",
      appServerArgs("config/read", { clientUserMessageId: "message-1" }),
    ],
    [
      "codex_desktop:message-from-view",
      appServerArgs("turn/start", { threadId: "thread-1" }),
    ],
    [
      "codex_desktop:message-from-view",
      [
        {
          type: "fetch",
          method: "POST",
          url: "vscode://codex/start-conversation",
          body: "{",
        },
      ],
    ],
    [
      "codex_desktop:message-from-view",
      fetchArgs("vscode://codex/start-conversation", { input: [] }),
    ],
    [
      "codex_desktop:message-from-view",
      [
        {
          type: "fetch",
          method: "GET",
          url: "vscode://codex/start-conversation",
          body: JSON.stringify({ clientUserMessageId: "message-1" }),
        },
      ],
    ],
    [
      "codex_desktop:message-from-view",
      [
        {
          type: "fetch",
          url: "vscode://codex/start-conversation",
          body: JSON.stringify({ clientUserMessageId: "message-1" }),
        },
      ],
    ],
  ])("safely skips unrelated or malformed requests", (channel, args) => {
    expect(
      extractMessageAttribution(channel as string, args as unknown[]),
    ).toBeNull();
  });
});
