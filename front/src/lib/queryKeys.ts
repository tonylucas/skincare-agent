// Every react-query key lives here, so invalidations cannot drift from the queries.
export const queryKeys = {
  store: ["store"] as const,
  quotas: ["account", "quotas"] as const,
  latestJob: ["analysisJobs", "latest"] as const,
};
