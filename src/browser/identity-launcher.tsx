import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { identityController, type UserProfile } from "./identity";

const LAUNCHER_HOST_ID = "codex-web-identity-launcher";

function IdentityLauncher(): React.ReactElement | null {
  const [profile, setProfile] = useState<UserProfile | null>(() =>
    identityController.getCurrentProfile(),
  );
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => identityController.subscribe(setProfile), []);
  useEffect(() => setAvatarFailed(false), [profile?.avatar_url]);

  if (!profile) {
    return null;
  }
  const label = profile.display_name ?? `@${profile.username}`;
  return (
    <button
      aria-label={`Edit Codex Web identity (@${profile.username})`}
      className="fixed bottom-3 left-3 z-40 flex max-w-48 items-center gap-2 rounded-full bg-token-dropdown-background/90 px-2.5 py-1.5 text-xs text-token-description-foreground shadow-md ring-[0.5px] ring-token-border backdrop-blur-md hover:bg-token-menu-background hover:text-token-foreground focus-visible:ring-2 focus-visible:ring-token-focus-border focus-visible:outline-none"
      onClick={() => {
        void identityController.openProfileDialog();
      }}
      title={`Codex Web identity: ${label} (@${profile.username})`}
      type="button"
    >
      {profile.avatar_url && !avatarFailed ? (
        <img
          alt=""
          className="size-5 shrink-0 rounded-full object-cover"
          onError={() => setAvatarFailed(true)}
          referrerPolicy="no-referrer"
          src={profile.avatar_url}
        />
      ) : null}
      <span className="truncate">{label}</span>
    </button>
  );
}

export async function mountIdentityLauncher(): Promise<void> {
  if (!document.body) {
    await new Promise<void>((resolve) => {
      document.addEventListener("DOMContentLoaded", () => resolve(), {
        once: true,
      });
    });
  }
  let host = document.getElementById(LAUNCHER_HOST_ID);
  if (!host) {
    host = document.createElement("div");
    host.id = LAUNCHER_HOST_ID;
    document.body.append(host);
  }
  createRoot(host).render(<IdentityLauncher />);
}
