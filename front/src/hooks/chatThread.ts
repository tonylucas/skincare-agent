import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import type { ChatMessage, StoredAnalysis } from "@/api/types";
import { shortDate } from "@/lib/format";
import { queryKeys } from "@/lib/queryKeys";

/** A conversation the user can open: one per routine version that has an analysis. */
export type ChatThread = {
  version: number;
  /** The analysis the API answers from: the latest one on that version. */
  analysis: StoredAnalysis;
  /** "22 sept.", as in the header chip of the mockup. */
  date: string;
};

export const MAX_QUESTION = 2000;

/** Threads newest first: the first one is the default (the latest analysis overall). */
export function chatThreads(analyses: readonly StoredAnalysis[]): ChatThread[] {
  const latest = new Map<number, StoredAnalysis>();
  for (const analysis of analyses) {
    const known = latest.get(analysis.routine_version);
    if (!known || (analysis.created_at ?? "") > (known.created_at ?? ""))
      latest.set(analysis.routine_version, analysis);
  }
  return [...latest.values()]
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .map((analysis) => ({
      version: analysis.routine_version,
      analysis,
      date: shortDate(analysis.created_at),
    }));
}

/** POST /chat. The exchange lands in the cache as the call returns, so the optimistic bubbles never flicker. */
export function useAskChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { routine_version: number; question: string }) => unwrap(api.POST("/chat", { body })),
    onSuccess: (data, { routine_version, question }) => {
      const key = queryKeys.chat(routine_version);
      // Cached before the refetch, so a billed answer shows even if that refetch fails.
      queryClient.setQueryData<ChatMessage[]>(key, (m) => [...(m ?? []), ...exchange(question, data.reply)]);
      // Not awaited: the cache already holds the exchange, so the pending bubbles can go.
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** A question and its reply, as the API stores them. */
export function exchange(question: string, reply: string): ChatMessage[] {
  const at = new Date().toISOString();
  return [
    { role: "user", content: question, created_at: at },
    { role: "assistant", content: reply, created_at: at },
  ];
}
