import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import type { Analysis, ChatMessage, Store } from "@/api/types";
import { shortDate } from "@/lib/format";
import { queryKeys } from "@/lib/queryKeys";

/** A conversation the user can open: one per routine version that has an analysis. */
export type ChatThread = {
  version: number;
  /** The analysis the API answers from: the latest one on that version. */
  analysis: Analysis;
  /** "22 sept.", as in the header chip of the mockup. */
  date: string;
};

export const MAX_QUESTION = 2000;

/** Threads newest first: the first one is the default (the latest analysis overall). */
export function chatThreads(store: Store): ChatThread[] {
  const latest = new Map<number, Analysis>();
  for (const analysis of store.analyses ?? []) {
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

/** Messages of one version, as store.messages_for does on the server. */
export function messagesFor(store: Store, version: number): ChatMessage[] {
  return store.conversations?.find((c) => c.routine_version === version)?.messages ?? [];
}

/** POST /chat. The exchange lands in the cache as the call returns, so the optimistic bubbles never flicker. */
export function useAskChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { routine_version: number; question: string }) => unwrap(api.POST("/chat", { body })),
    onSuccess: (data, { routine_version, question }) => {
      // Cached before the refetch, so a billed answer shows even if that refetch fails.
      queryClient.setQueryData<Store>(queryKeys.store, (s) => s && withExchange(s, routine_version, question, data.reply));
      // Not awaited: the cache already holds the exchange, so the pending bubbles can go.
      void queryClient.invalidateQueries({ queryKey: queryKeys.store });
    },
  });
}

/** The store with a question and its reply appended, as the API's add_message does. */
export function withExchange(store: Store, version: number, question: string, reply: string): Store {
  const at = new Date().toISOString();
  const added: ChatMessage[] = [
    { role: "user", content: question, created_at: at },
    { role: "assistant", content: reply, created_at: at },
  ];
  const conversations = store.conversations ?? [];
  const known = conversations.some((c) => c.routine_version === version);
  return {
    ...store,
    conversations: known
      ? conversations.map((c) =>
          c.routine_version === version ? { ...c, messages: [...(c.messages ?? []), ...added] } : c,
        )
      : [...conversations, { routine_version: version, messages: added }],
  };
}
