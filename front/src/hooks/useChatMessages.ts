import { useQuery } from "@tanstack/react-query";

import type { ChatMessage } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

/** The conversation of one routine version, oldest first. */
// ponytail: the whole thread; page it if conversations ever run to hundreds of messages.
export function useChatMessages(version: number | undefined) {
  return useQuery({
    queryKey: queryKeys.chat(version ?? 0),
    enabled: version !== undefined,
    queryFn: async (): Promise<ChatMessage[]> => {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("role, content, products, created_at")
        .eq("routine_version", version!)
        .order("created_at")
        .order("id");
      if (error) throw readError();
      return data;
    },
  });
}
