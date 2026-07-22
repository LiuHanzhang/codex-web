import React, { FormEvent, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CloseIcon } from "./icons";
import type { UserProfile } from "./identity";

const DIALOG_HOST_ID = "codex-web-identity-dialog";
const TITLE_ID = "codex-web-identity-dialog-title";
const DESCRIPTION_ID = "codex-web-identity-dialog-description";

export type IdentityDialogResult =
  | { action: "selected"; profile: UserProfile }
  | { action: "switch" }
  | null;

type IdentityDialogOptions = {
  mode: "required" | "edit";
  profile: UserProfile | null;
  submit: (input: {
    avatar_url: string | null;
    display_name: string | null;
    username: string;
  }) => Promise<UserProfile>;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function optionalValue(value: string): string | null {
  const normalized = value.trim();
  return normalized || null;
}

function inputClasses(): string {
  return [
    "w-full",
    "rounded-lg",
    "border",
    "border-token-input-border",
    "bg-token-input-background",
    "px-3",
    "py-2",
    "text-sm",
    "text-token-input-foreground",
    "outline-none",
    "focus:ring-1",
    "focus:ring-token-focus-border",
    "disabled:cursor-not-allowed",
    "disabled:opacity-60",
  ].join(" ");
}

function IdentityDialog({
  mode,
  profile,
  submit,
  onComplete,
}: IdentityDialogOptions & {
  onComplete: (result: IdentityDialogResult) => void;
}): React.ReactElement {
  const [username, setUsername] = useState(profile?.username ?? "");
  const [displayName, setDisplayName] = useState(
    profile?.display_name ?? "",
  );
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url ?? "");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const canClose = mode === "edit";

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

  useEffect(() => {
    if (!canClose) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.preventDefault();
        onComplete(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canClose, onComplete]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const selectedProfile = await submit({
        username,
        display_name: optionalValue(displayName),
        avatar_url: optionalValue(avatarUrl),
      });
      onComplete({ action: "selected", profile: selectedProfile });
    } catch (submitError) {
      setError(errorMessage(submitError));
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <div
        aria-hidden="true"
        className={[
          "extension:bg-token-editor-background/80",
          "electron:bg-[#00000044]",
          "fixed",
          "inset-0",
          "z-[100]",
          "backdrop-blur-sm",
        ].join(" ")}
        onClick={canClose ? () => onComplete(null) : undefined}
        style={{ pointerEvents: "auto" }}
      />
      <div
        aria-describedby={DESCRIPTION_ID}
        aria-labelledby={TITLE_ID}
        aria-modal="true"
        className={[
          "fixed",
          "left-1/2",
          "top-1/2",
          "z-[101]",
          "w-[480px]",
          "max-w-[92vw]",
          "-translate-x-1/2",
          "-translate-y-1/2",
          "rounded-3xl",
          "bg-token-dropdown-background/95",
          "text-token-foreground",
          "shadow-xl",
          "ring-[0.5px]",
          "ring-token-border",
          "backdrop-blur-xl",
          "outline-none",
        ].join(" ")}
        ref={dialogRef}
        role="dialog"
        style={{ pointerEvents: "auto" }}
        tabIndex={-1}
      >
        <form className="flex flex-col gap-5 p-6" onSubmit={handleSubmit}>
          <div className="flex flex-col gap-1 pr-8">
            <h2 className="heading-dialog font-semibold" id={TITLE_ID}>
              {mode === "required" ? "Choose your identity" : "Edit identity"}
            </h2>
            <p
              className="text-sm text-token-description-foreground"
              id={DESCRIPTION_ID}
            >
              Your identity is shown next to messages sent from this browser.
            </p>
          </div>

          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Username
              <input
                autoCapitalize="none"
                autoComplete="username"
                autoFocus={mode === "required"}
                className={inputClasses()}
                disabled={mode === "edit" || isSubmitting}
                maxLength={64}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="e.g. zhangsan"
                required
                spellCheck={false}
                value={username}
              />
              <span className="text-xs font-normal text-token-description-foreground">
                Required, unique, 2–64 lowercase letters, numbers, dots, dashes,
                or underscores.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Display name
              <input
                autoComplete="name"
                className={inputClasses()}
                disabled={isSubmitting}
                maxLength={80}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Optional"
                value={displayName}
              />
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Avatar URL
              <div className="flex items-center gap-3">
                {avatarUrl.trim() && !avatarFailed ? (
                  <img
                    alt="Avatar preview"
                    className="size-9 shrink-0 rounded-full object-cover"
                    onError={() => setAvatarFailed(true)}
                    referrerPolicy="no-referrer"
                    src={avatarUrl.trim()}
                  />
                ) : null}
                <input
                  autoComplete="url"
                  className={inputClasses()}
                  disabled={isSubmitting}
                  maxLength={2048}
                  onChange={(event) => setAvatarUrl(event.target.value)}
                  placeholder="Optional HTTPS URL"
                  type="url"
                  value={avatarUrl}
                />
              </div>
            </label>
          </div>

          {error ? (
            <div
              className="rounded-lg bg-token-foreground/5 px-3 py-2 text-sm text-token-text-error"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <div>
              {mode === "edit" ? (
                <button
                  className="rounded-lg px-3 py-1.5 text-sm text-token-description-foreground hover:bg-token-list-hover-background"
                  disabled={isSubmitting}
                  onClick={() => onComplete({ action: "switch" })}
                  type="button"
                >
                  Switch user
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {canClose ? (
                <button
                  className="rounded-lg px-4 py-1.5 text-sm text-token-description-foreground hover:bg-token-list-hover-background"
                  disabled={isSubmitting}
                  onClick={() => onComplete(null)}
                  type="button"
                >
                  Cancel
                </button>
              ) : null}
              <button
                className="rounded-lg bg-token-foreground px-4 py-1.5 text-sm text-token-dropdown-background hover:bg-token-foreground/80 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={isSubmitting || !username.trim()}
                type="submit"
              >
                {isSubmitting
                  ? "Saving…"
                  : mode === "required"
                    ? "Continue"
                    : "Save"}
              </button>
            </div>
          </div>
        </form>

        {canClose ? (
          <button
            aria-label="Close"
            className="absolute right-4 top-4 rounded p-1 text-token-foreground/80 hover:bg-token-toolbar-hover-background"
            onClick={() => onComplete(null)}
            type="button"
          >
            <CloseIcon />
          </button>
        ) : null}
      </div>
    </>
  );
}

async function ensureHost(): Promise<HTMLElement> {
  if (!document.body) {
    await new Promise<void>((resolve) => {
      document.addEventListener("DOMContentLoaded", () => resolve(), {
        once: true,
      });
    });
  }
  let host = document.getElementById(DIALOG_HOST_ID);
  if (!host) {
    host = document.createElement("div");
    host.id = DIALOG_HOST_ID;
    document.body.append(host);
  }
  return host;
}

export async function showIdentityLoadingGate(): Promise<() => void> {
  const root = createRoot(await ensureHost());
  root.render(
    <>
      <div className="fixed inset-0 z-[100] bg-token-editor-background/80 backdrop-blur-sm" />
      <div className="fixed left-1/2 top-1/2 z-[101] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-token-dropdown-background px-5 py-3 text-sm text-token-description-foreground shadow-lg ring-[0.5px] ring-token-border">
        Loading identity…
      </div>
    </>,
  );
  return () => root.unmount();
}

export async function openIdentityDialog(
  options: IdentityDialogOptions,
): Promise<IdentityDialogResult> {
  const activeElement = document.activeElement;
  const root = createRoot(await ensureHost());
  let resolveResult!: (result: IdentityDialogResult) => void;
  const resultPromise = new Promise<IdentityDialogResult>((resolve) => {
    resolveResult = resolve;
  });
  root.render(<IdentityDialog {...options} onComplete={resolveResult} />);
  const result = await resultPromise;
  root.unmount();
  if (activeElement instanceof HTMLElement) {
    activeElement.focus();
  }
  return result;
}
