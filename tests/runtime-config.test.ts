import { describe, expect, it, vi } from "vitest";
import { loadRuntimeConfig } from "../src/browser/runtime-config";

describe("browser runtime configuration", () => {
  it.each([true, false])(
    "loads sharedIdentity=%s from the backend",
    async (sharedIdentity) => {
      const fetcher = vi.fn(
        async () =>
          new Response(JSON.stringify({ features: { sharedIdentity } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      );
      await expect(loadRuntimeConfig(fetcher)).resolves.toEqual({
        features: { sharedIdentity },
      });
      expect(fetcher).toHaveBeenCalledWith("/__backend/config");
    },
  );

  it("rejects malformed configuration", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ features: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    await expect(loadRuntimeConfig(fetcher)).rejects.toThrow(
      "features.sharedIdentity",
    );
  });
});
