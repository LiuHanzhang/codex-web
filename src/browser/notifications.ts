export type BrowserNotificationAction = "click" | "close";

export type BrowserNotificationMessage = {
  id: string;
  title: string;
  body: string;
  requireInteraction: boolean;
  silent: boolean;
};

export type DesktopNotification = {
  body: string;
  conversationId?: string | null;
  id: string;
  kind?: string;
  navigationPath?: string | null;
  title: string;
};

export type DesktopNotificationFilter = {
  conversationId?: string;
  navigationPath?: string;
  notificationId?: string;
};

export type DesktopNotificationResult = {
  type: "open";
};

type BrowserNotificationHandle = {
  addEventListener: (type: "click" | "close", listener: () => void) => void;
  close: () => void;
};

export type BrowserNotificationRuntime = {
  create: (
    title: string,
    options: NotificationOptions,
  ) => BrowserNotificationHandle;
  focusWindow: () => void;
  getPermission: () => NotificationPermission | "unsupported";
  requestPermission: () => Promise<NotificationPermission>;
};

type ActiveBrowserNotification = {
  handle: BrowserNotificationHandle;
  suppressCloseAction: boolean;
};

function createBrowserNotificationRuntime(): BrowserNotificationRuntime {
  return {
    create: (title, options) => new Notification(title, options),
    focusWindow: () => window.focus(),
    getPermission: () =>
      typeof Notification === "undefined"
        ? "unsupported"
        : Notification.permission,
    requestPermission: () => Notification.requestPermission(),
  };
}

export class BrowserNotificationController {
  private readonly activeNotifications = new Map<
    string,
    ActiveBrowserNotification
  >();
  private permissionRequest: Promise<NotificationPermission> | null = null;
  private permissionRequestAttempted = false;

  constructor(
    private readonly sendAction: (
      notificationId: string,
      action: BrowserNotificationAction,
    ) => void,
    private readonly runtime = createBrowserNotificationRuntime(),
  ) {}

  requestPermission(): void {
    if (
      this.runtime.getPermission() !== "default" ||
      this.permissionRequest !== null ||
      this.permissionRequestAttempted
    ) {
      return;
    }
    this.permissionRequestAttempted = true;
    this.permissionRequest = this.runtime
      .requestPermission()
      .catch((error) => {
        console.error(
          "[browser-notifications] failed to request permission",
          error,
        );
        return "denied" as const;
      })
      .finally(() => {
        this.permissionRequest = null;
      });
  }

  show(message: BrowserNotificationMessage): void {
    this.close(message.id);

    const permission = this.runtime.getPermission();
    if (permission !== "granted") {
      console.info("[browser-notifications] notification suppressed", {
        permission,
      });
      this.sendAction(message.id, "close");
      return;
    }

    let handle: BrowserNotificationHandle;
    try {
      handle = this.runtime.create(message.title, {
        body: message.body,
        requireInteraction: message.requireInteraction,
        silent: message.silent,
        tag: `codex-web-${message.id}`,
      });
    } catch (error) {
      console.error(
        "[browser-notifications] failed to show notification",
        error,
      );
      this.sendAction(message.id, "close");
      return;
    }

    console.info("[browser-notifications] notification shown", {
      notificationId: message.id,
    });

    const activeNotification: ActiveBrowserNotification = {
      handle,
      suppressCloseAction: false,
    };
    this.activeNotifications.set(message.id, activeNotification);

    handle.addEventListener("click", () => {
      this.runtime.focusWindow();
      this.sendAction(message.id, "click");
      handle.close();
    });
    handle.addEventListener("close", () => {
      if (this.activeNotifications.get(message.id) !== activeNotification) {
        return;
      }
      this.activeNotifications.delete(message.id);
      if (!activeNotification.suppressCloseAction) {
        this.sendAction(message.id, "close");
      }
    });
  }

  close(notificationId: string): void {
    const activeNotification = this.activeNotifications.get(notificationId);
    if (!activeNotification) {
      return;
    }
    activeNotification.suppressCloseAction = true;
    this.activeNotifications.delete(notificationId);
    activeNotification.handle.close();
  }
}

export class BrowserDesktopNotificationService {
  private readonly activeNotifications = new Map<
    string,
    {
      notification: DesktopNotification;
      onAction: (result: DesktopNotificationResult) => void;
    }
  >();

  constructor(
    private readonly notificationController: BrowserNotificationController,
  ) {}

  handleAction(
    notificationId: string,
    action: BrowserNotificationAction,
  ): boolean {
    const activeNotification = this.activeNotifications.get(notificationId);
    if (!activeNotification) {
      return false;
    }
    if (action === "click") {
      activeNotification.onAction({ type: "open" });
    } else {
      this.activeNotifications.delete(notificationId);
    }
    return true;
  }

  hide(filter: DesktopNotificationFilter): void {
    for (const [notificationId, activeNotification] of this
      .activeNotifications) {
      const notification = activeNotification.notification;
      if (
        (filter.notificationId != null &&
          filter.notificationId !== notificationId) ||
        (filter.conversationId != null &&
          filter.conversationId !== notification.conversationId) ||
        (filter.navigationPath != null &&
          filter.navigationPath !== notification.navigationPath)
      ) {
        continue;
      }
      this.activeNotifications.delete(notificationId);
      this.notificationController.close(notificationId);
    }
  }

  show(
    notification: DesktopNotification,
    onAction: (result: DesktopNotificationResult) => void,
  ): void {
    this.activeNotifications.set(notification.id, { notification, onAction });
    this.notificationController.show({
      id: notification.id,
      title: notification.title,
      body: notification.body,
      requireInteraction:
        notification.kind === "permission" || notification.kind === "question",
      silent: false,
    });
  }
}
