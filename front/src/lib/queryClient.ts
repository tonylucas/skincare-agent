import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
    // Writes spend quota (analyses): never replay them silently. The chat goes through
    // CopilotKit, not react-query.
    mutations: { retry: false },
  },
});
