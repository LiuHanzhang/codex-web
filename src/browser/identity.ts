import {
  openIdentityDialog,
  showIdentityLoadingGate,
} from "./identity-dialog";

export type UserProfile = {
  avatar_url: string | null;
  created_at_ms: number;
  display_name: string | null;
  updated_at_ms: number;
  username: string;
};

type ProfileFields = {
  avatar_url: string | null;
  display_name: string | null;
  username: string;
};

type IdentityListener = (profile: UserProfile | null) => void;

const STORAGE_KEY = "codex-web.identity.username";
const STORAGE_VERSION = 1;

class IdentityApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "IdentityApiError";
    this.status = status;
  }
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => null)) as {
    message?: unknown;
  } | null;
  if (!response.ok) {
    const message =
      typeof payload?.message === "string"
        ? payload.message
        : `Identity request failed (${response.status})`;
    throw new IdentityApiError(response.status, message);
  }
  return payload as T;
}

async function getProfile(username: string): Promise<UserProfile> {
  const response = await fetch(
    `/__backend/profiles/${encodeURIComponent(username)}`,
  );
  return (await readJson<{ profile: UserProfile }>(response)).profile;
}

async function selectProfile(input: ProfileFields): Promise<UserProfile> {
  const response = await fetch("/__backend/profiles/select", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return (await readJson<{ profile: UserProfile }>(response)).profile;
}

async function updateProfile(input: ProfileFields): Promise<UserProfile> {
  const response = await fetch(
    `/__backend/profiles/${encodeURIComponent(input.username)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        display_name: input.display_name,
        avatar_url: input.avatar_url,
      }),
    },
  );
  return (await readJson<{ profile: UserProfile }>(response)).profile;
}

function readStoredUsername(): string | null {
  try {
    const rawValue = localStorage.getItem(STORAGE_KEY);
    if (!rawValue) {
      return null;
    }
    const parsed = JSON.parse(rawValue) as {
      username?: unknown;
      version?: unknown;
    };
    return parsed.version === STORAGE_VERSION &&
      typeof parsed.username === "string"
      ? parsed.username
      : null;
  } catch {
    return null;
  }
}

function writeStoredUsername(username: string | null): void {
  try {
    if (!username) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: STORAGE_VERSION, username }),
    );
  } catch (error) {
    console.warn("[identity] failed to persist browser identity", error);
  }
}

export class IdentityController {
  private profile: UserProfile | null = null;
  private readonly listeners = new Set<IdentityListener>();
  private initializationPromise: Promise<UserProfile> | null = null;
  private dialogPromise: Promise<void> | null = null;

  getCurrentProfile(): UserProfile | null {
    return this.profile;
  }

  getCurrentUsername(): string | null {
    return this.profile?.username ?? null;
  }

  subscribe(listener: IdentityListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  initialize(): Promise<UserProfile> {
    if (!this.initializationPromise) {
      this.initializationPromise = this.initializeInner();
    }
    return this.initializationPromise;
  }

  async openProfileDialog(): Promise<void> {
    await this.initialize();
    if (this.dialogPromise) {
      return this.dialogPromise;
    }
    this.dialogPromise = this.openEditDialog().finally(() => {
      this.dialogPromise = null;
    });
    return this.dialogPromise;
  }

  async refreshProfile(username: string): Promise<void> {
    if (this.profile?.username !== username) {
      return;
    }
    try {
      this.setProfile(await getProfile(username));
    } catch (error) {
      console.warn("[identity] failed to refresh profile", error);
    }
  }

  private async initializeInner(): Promise<UserProfile> {
    const closeLoadingGate = await showIdentityLoadingGate();
    const storedUsername = readStoredUsername();
    if (storedUsername) {
      try {
        const storedProfile = await getProfile(storedUsername);
        this.setProfile(storedProfile);
        closeLoadingGate();
        return storedProfile;
      } catch (error) {
        if (!(error instanceof IdentityApiError) || error.status !== 404) {
          console.warn("[identity] failed to restore browser identity", error);
        }
        writeStoredUsername(null);
      }
    }
    closeLoadingGate();
    return this.openRequiredDialog();
  }

  private async openRequiredDialog(): Promise<UserProfile> {
    for (;;) {
      const result = await openIdentityDialog({
        mode: "required",
        profile: null,
        submit: selectProfile,
      });
      if (result?.action === "selected") {
        this.setProfile(result.profile);
        return result.profile;
      }
    }
  }

  private async openEditDialog(): Promise<void> {
    if (!this.profile) {
      await this.openRequiredDialog();
      return;
    }
    const result = await openIdentityDialog({
      mode: "edit",
      profile: this.profile,
      submit: updateProfile,
    });
    if (result?.action === "selected") {
      this.setProfile(result.profile);
      return;
    }
    if (result?.action === "switch") {
      this.setProfile(null);
      await this.openRequiredDialog();
    }
  }

  private setProfile(profile: UserProfile | null): void {
    this.profile = profile;
    writeStoredUsername(profile?.username ?? null);
    for (const listener of this.listeners) {
      listener(profile);
    }
  }
}

export const identityController = new IdentityController();
