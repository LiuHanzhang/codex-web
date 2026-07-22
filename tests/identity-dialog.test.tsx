// @vitest-environment jsdom

import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openIdentityDialog } from "../src/browser/identity-dialog";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("identity dialog", () => {
  it("requires a username and normalizes optional empty fields through submit", async () => {
    const submit = vi.fn(async (input) => ({
      ...input,
      username: input.username.toLowerCase(),
      created_at_ms: 1,
      updated_at_ms: 1,
    }));
    const resultPromise = openIdentityDialog({
      mode: "required",
      profile: null,
      submit,
    });
    const user = userEvent.setup();
    const continueButton = await screen.findByRole("button", {
      name: "Continue",
    });
    expect((continueButton as HTMLButtonElement).disabled).toBe(true);
    await user.type(
      screen.getByRole("textbox", { name: /^Username/ }),
      "Alice",
    );
    await user.click(continueButton);
    await expect(resultPromise).resolves.toMatchObject({
      action: "selected",
      profile: { username: "alice" },
    });
    expect(submit).toHaveBeenCalledWith({
      username: "Alice",
      display_name: null,
      avatar_url: null,
    });
  });

  it("can switch users from edit mode", async () => {
    const resultPromise = openIdentityDialog({
      mode: "edit",
      profile: {
        username: "alice",
        display_name: "Alice",
        avatar_url: null,
        created_at_ms: 1,
        updated_at_ms: 1,
      },
      submit: vi.fn(),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Switch user" }));
    await expect(resultPromise).resolves.toEqual({ action: "switch" });
  });

  it("hides an avatar preview after an image load error", async () => {
    const resultPromise = openIdentityDialog({
      mode: "edit",
      profile: {
        username: "alice",
        display_name: null,
        avatar_url: "https://example.com/missing.png",
        created_at_ms: 1,
        updated_at_ms: 1,
      },
      submit: vi.fn(),
    });
    const avatar = await screen.findByAltText("Avatar preview");
    fireEvent.error(avatar);
    expect(screen.queryByAltText("Avatar preview")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(resultPromise).resolves.toBeNull();
  });
});
