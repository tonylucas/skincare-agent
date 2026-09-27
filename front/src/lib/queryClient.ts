import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
    // Writes spend quota (analyses, chat): never replay them silently.
    mutations: { retry: false },
  },
});
