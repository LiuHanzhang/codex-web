export type RuntimeConfig = {
  features: {
    sharedIdentity: boolean;
  };
};

export async function loadRuntimeConfig(
  fetcher: typeof fetch = fetch,
): Promise<RuntimeConfig> {
  const response = await fetcher("/__backend/config");
  if (!response.ok) {
    throw new Error(`Runtime config request failed (${response.status})`);
  }
  const payload = (await response.json()) as {
    features?: { sharedIdentity?: unknown };
  };
  if (typeof payload.features?.sharedIdentity !== "boolean") {
    throw new Error("Runtime config is missing features.sharedIdentity");
  }
  return {
    features: {
      sharedIdentity: payload.features.sharedIdentity,
    },
  };
}
