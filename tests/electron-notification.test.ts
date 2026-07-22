import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserWindow, Notification } from "../src/server/electron";

type BrowserNotificationAction = "click" | "close";

type BrowserNotificationMessage = {
  id: string;
  title: string;
  body: string;
  requireInteraction: boolean;
  silent: boolean;
};

type NotificationBridgeState = {
  closeBrowserNotification?: (notificationId: string) => void;
  handleBrowserNotificationAction?: (
    notificationId: string,
    action: BrowserNotificationAction,
  ) => void;
  setBrowserWindowFocused?: (focused: boolean) => void;
  showBrowserNotification?: (
    notification: BrowserNotificationMessage,
  ) => boolean;
};

function bridgeState(): NotificationBridgeState {
  return (
    globalThis as typeof globalThis & {
      __codexElectronIpcBridge: NotificationBridgeState;
    }
  ).__codexElectronIpcBridge;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  bridgeState().showBrowserNotification = undefined;
  bridgeState().closeBrowserNotification = undefined;
});

describe("electron notification bridge", () => {
  it("mirrors the real browser focus state into the Electron window", () => {
    const browserWindow = new BrowserWindow();
    const onBlur = vi.fn();
    const onFocus = vi.fn();
    browserWindow.on("blur", onBlur);
    browserWindow.on("focus", onFocus);

    expect(browserWindow.isFocused()).toBe(true);

    bridgeState().setBrowserWindowFocused?.(false);

    expect(browserWindow.isFocused()).toBe(false);
    expect(BrowserWindow.getFocusedWindow()).toBeNull();
    expect(onBlur).toHaveBeenCalledOnce();

    bridgeState().setBrowserWindowFocused?.(true);

    expect(browserWindow.isFocused()).toBe(true);
    expect(BrowserWindow.getFocusedWindow()).toBe(browserWindow);
    expect(onFocus).toHaveBeenCalledOnce();
    browserWindow.destroy();
  });

  it("forwards notification options and browser lifecycle events", () => {
    const showBrowserNotification = vi.fn(() => true);
    const closeBrowserNotification = vi.fn();
    bridgeState().showBrowserNotification = showBrowserNotification;
    bridgeState().closeBrowserNotification = closeBrowserNotification;
    const notification = new Notification({
      title: "Turn complete",
      body: "The assistant finished replying.",
      silent: false,
      timeoutType: "never",
    });
    const onClick = vi.fn();
    const onClose = vi.fn();
    notification.on("click", onClick);
    notification.on("close", onClose);

    notification.show();

    const forwarded = showBrowserNotification.mock.calls[0]?.[0];
    expect(forwarded).toMatchObject({
      title: "Turn complete",
      body: "The assistant finished replying.",
      requireInteraction: true,
      silent: false,
    });
    expect(Notification.isSupported()).toBe(true);
    bridgeState().handleBrowserNotificationAction?.(forwarded!.id, "click");
    expect(onClick).toHaveBeenCalledOnce();
    bridgeState().handleBrowserNotificationAction?.(forwarded!.id, "close");
    expect(onClose).toHaveBeenCalledOnce();
    expect(closeBrowserNotification).not.toHaveBeenCalled();
  });

  it("closes the browser notification when Electron dismisses it", () => {
    bridgeState().showBrowserNotification = vi.fn(() => true);
    const closeBrowserNotification = vi.fn();
    bridgeState().closeBrowserNotification = closeBrowserNotification;
    const notification = new Notification({ title: "Turn complete" });
    const onClose = vi.fn();
    notification.on("close", onClose);
    notification.show();

    notification.close();

    expect(closeBrowserNotification).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
