// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const dialogMocks = vi.hoisted(() => ({
  closeLoadingGate: vi.fn(),
  openIdentityDialog: vi.fn(),
  showIdentityLoadingGate: vi.fn(),
}));

vi.mock("../src/browser/identity-dialog", () => ({
  openIdentityDialog: dialogMocks.openIdentityDialog,
  showIdentityLoadingGate: dialogMocks.showIdentityLoadingGate,
}));

import { IdentityController, type UserProfile } from "../src/browser/identity";

const STORAGE_KEY = "codex-web.identity.username";

function profile(username: string): UserProfile {
  return {
    username,
    display_name: username === "alice" ? "Alice" : null,
    avatar_url: null,
    created_at_ms: 1,
    updated_at_ms: 1,
  };
}

beforeEach(() => {
  localStorage.clear();
  dialogMocks.closeLoadingGate.mockReset();
  dialogMocks.openIdentityDialog.mockReset();
  dialogMocks.showIdentityLoadingGate.mockReset();
  dialogMocks.showIdentityLoadingGate.mockResolvedValue(
    dialogMocks.closeLoadingGate,
  );
  vi.unstubAllGlobals();
});

describe("IdentityController", () => {
  it("restores a versioned local username from the backend", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, username: "alice" }),
    );
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ profile: profile("alice") }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new IdentityController();
    await expect(controller.initialize()).resolves.toMatchObject({
      username: "alice",
    });
    expect(controller.getCurrentUsername()).toBe("alice");
    expect(fetchMock).toHaveBeenCalledWith("/__backend/profiles/alice");
    expect(dialogMocks.openIdentityDialog).not.toHaveBeenCalled();
    expect(dialogMocks.closeLoadingGate).toHaveBeenCalledOnce();
  });

  it("reopens required selection when the stored profile is missing", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, username: "deleted" }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "profile not found" }), {
            status: 404,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    dialogMocks.openIdentityDialog.mockResolvedValue({
      action: "selected",
      profile: profile("bob"),
    });

    const controller = new IdentityController();
    await expect(controller.initialize()).resolves.toMatchObject({
      username: "bob",
    });
    expect(dialogMocks.openIdentityDialog).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "required", profile: null }),
    );
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null")).toEqual({
      version: 1,
      username: "bob",
    });
  });

  it("switches identity without changing the previous profile", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, username: "alice" }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ profile: profile("alice") }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    dialogMocks.openIdentityDialog
      .mockResolvedValueOnce({ action: "switch" })
      .mockResolvedValueOnce({
        action: "selected",
        profile: profile("bob"),
      });

    const controller = new IdentityController();
    await controller.initialize();
    await controller.openProfileDialog();
    expect(controller.getCurrentUsername()).toBe("bob");
    expect(dialogMocks.openIdentityDialog).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ mode: "edit", profile: profile("alice") }),
    );
    expect(dialogMocks.openIdentityDialog).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ mode: "required", profile: null }),
    );
  });
});
