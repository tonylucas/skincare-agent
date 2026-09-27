import type { Quota, Quotas } from "@/hooks/accountQuotas";

export const analysesLabel = ({ remaining, limit }: Quota) =>
  `${remaining} sur ${limit} restante${remaining > 1 ? "s" : ""}`;

export const messagesLabel = ({ remaining, limit }: Quota) =>
  `${remaining} sur ${limit} restant${remaining > 1 ? "s" : ""}`;

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/** "0", "2 analyses", or "2 analyses · 10 messages". */
export function creditsLabel({ analyses, chat_messages }: Quotas): string {
  const parts = [
    analyses.credits ? plural(analyses.credits, "analyse") : "",
    chat_messages.credits ? plural(chat_messages.credits, "message") : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "0";
}
