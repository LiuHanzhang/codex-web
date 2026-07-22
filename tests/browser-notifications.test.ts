import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BrowserDesktopNotificationService,
  BrowserNotificationController,
  type BrowserNotificationMessage,
  type BrowserNotificationRuntime,
} from "../src/browser/notifications";

type NotificationEvent = "click" | "close";

class NotificationHandleStub {
  private readonly listeners = new Map<NotificationEvent, Set<() => void>>();

  addEventListener(type: NotificationEvent, listener: () => void): void {
    const listeners = this.listeners.get(type) ?? new Set<() => void>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  close = vi.fn(() => {
    this.emit("close");
  });

  emit(type: NotificationEvent): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener();
    }
  }
}

function message(
  overrides: Partial<BrowserNotificationMessage> = {},
): BrowserNotificationMessage {
  return {
    id: "notification-1",
    title: "Turn complete",
    body: "The assistant finished replying.",
    requireInteraction: false,
    silent: false,
    ...overrides,
  };
}

function createRuntime({
  permission = "granted",
}: {
  permission?: NotificationPermission | "unsupported";
} = {}): {
  handle: NotificationHandleStub;
  runtime: BrowserNotificationRuntime;
} {
  const handle = new NotificationHandleStub();
  return {
    handle,
    runtime: {
      create: vi.fn(() => handle),
      focusWindow: vi.fn(),
      getPermission: vi.fn(() => permission),
      requestPermission: vi.fn(async () => "granted"),
    },
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("browser notifications", () => {
  it("exposes the desktop notification service used by the Codex renderer", () => {
    const unhandledAction = vi.fn();
    const { handle, runtime } = createRuntime();
    let service: BrowserDesktopNotificationService;
    const controller = new BrowserNotificationController(
      (notificationId, action) => {
        if (!service.handleAction(notificationId, action)) {
          unhandledAction(notificationId, action);
        }
      },
      runtime,
    );
    service = new BrowserDesktopNotificationService(controller);
    const onAction = vi.fn();

    service.show(
      {
        id: "turn-1",
        kind: "turn-complete",
        title: "Turn complete",
        body: "The assistant finished replying.",
      },
      onAction,
    );
    handle.emit("click");

    expect(onAction).toHaveBeenCalledWith({ type: "open" });
    expect(unhandledAction).not.toHaveBeenCalled();
  });

  it("hides desktop notifications by conversation without firing actions", () => {
    const { handle, runtime } = createRuntime();
    let service: BrowserDesktopNotificationService;
    const controller = new BrowserNotificationController(
      (notificationId, action) => {
        service.handleAction(notificationId, action);
      },
      runtime,
    );
    service = new BrowserDesktopNotificationService(controller);
    const onAction = vi.fn();
    service.show(
      {
        id: "turn-1",
        title: "Turn complete",
        body: "Done",
        conversationId: "conversation-1",
        navigationPath: "/local/conversation-1",
      },
      onAction,
    );

    service.hide({ conversationId: "conversation-1" });

    expect(handle.close).toHaveBeenCalledOnce();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("requests permission from the user turn gesture only while undecided", async () => {
    const sendAction = vi.fn();
    const { runtime } = createRuntime({ permission: "default" });
    const controller = new BrowserNotificationController(sendAction, runtime);

    controller.requestPermission();
    controller.requestPermission();
    await Promise.resolve();
    await Promise.resolve();
    controller.requestPermission();

    expect(runtime.requestPermission).toHaveBeenCalledOnce();
  });

  it("suppresses notifications without browser permission", () => {
    const sendAction = vi.fn();
    const { runtime } = createRuntime({ permission: "denied" });
    const controller = new BrowserNotificationController(sendAction, runtime);

    controller.show(message());

    expect(runtime.create).not.toHaveBeenCalled();
    expect(sendAction).toHaveBeenCalledWith("notification-1", "close");
  });

  it("shows an unfocused notification and forwards click and close actions", () => {
    const sendAction = vi.fn();
    const { handle, runtime } = createRuntime();
    const controller = new BrowserNotificationController(sendAction, runtime);

    controller.show(message());

    expect(runtime.create).toHaveBeenCalledWith("Turn complete", {
      body: "The assistant finished replying.",
      requireInteraction: false,
      silent: false,
      tag: "codex-web-notification-1",
    });
    handle.emit("click");
    expect(runtime.focusWindow).toHaveBeenCalledOnce();
    expect(sendAction.mock.calls).toEqual([
      ["notification-1", "click"],
      ["notification-1", "close"],
    ]);
  });

  it("closes a notification from the server without echoing the close action", () => {
    const sendAction = vi.fn();
    const { handle, runtime } = createRuntime();
    const controller = new BrowserNotificationController(sendAction, runtime);
    controller.show(message());

    controller.close("notification-1");

    expect(handle.close).toHaveBeenCalledOnce();
    expect(sendAction).not.toHaveBeenCalled();
  });
});
