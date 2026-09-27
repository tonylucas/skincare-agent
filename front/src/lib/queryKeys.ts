// Every react-query key lives here, so invalidations cannot drift from the queries.
export const queryKeys = {
  profile: ["profile"] as const,
  versions: ["routine", "versions"] as const,
  analyses: ["analyses"] as const,
  analysis: (id: string) => ["analysis", id] as const,
  chat: (version: number) => ["chat", version] as const,
  quotas: ["account", "quotas"] as const,
  ownedProducts: ["products", "owned"] as const,
  productInfo: (name: string) => ["products", "info", name] as const,
  latestJob: ["analysisJobs", "latest"] as const,
};
