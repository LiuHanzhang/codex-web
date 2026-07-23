import { describe, expect, it } from "vitest";
import {
  isSharedIdentityEnabled,
  SHARED_IDENTITY_ENVIRONMENT_VARIABLE,
} from "../src/server/config";

describe("server configuration", () => {
  it("disables shared identity by default", () => {
    expect(isSharedIdentityEnabled({})).toBe(false);
  });

  it.each(["1", "true", "TRUE", "yes", "on"])(
    "enables shared identity for %s",
    (value) => {
      expect(
        isSharedIdentityEnabled({
          [SHARED_IDENTITY_ENVIRONMENT_VARIABLE]: value,
        }),
      ).toBe(true);
    },
  );

  it.each(["", "0", "false", "FALSE", "no", "off"])(
    "disables shared identity for %s",
    (value) => {
      expect(
        isSharedIdentityEnabled({
          [SHARED_IDENTITY_ENVIRONMENT_VARIABLE]: value,
        }),
      ).toBe(false);
    },
  );

  it("rejects ambiguous values", () => {
    expect(() =>
      isSharedIdentityEnabled({
        [SHARED_IDENTITY_ENVIRONMENT_VARIABLE]: "enabled",
      }),
    ).toThrow(`Invalid ${SHARED_IDENTITY_ENVIRONMENT_VARIABLE} value`);
  });
});
