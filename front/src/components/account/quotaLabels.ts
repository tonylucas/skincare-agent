import type { Quota, Quotas } from "@/hooks/accountQuotas";
import i18n from "@/i18n";

export const analysesLabel = ({ remaining, limit }: Quota) =>
  i18n.t("account.quotas.analysesLeft", { count: remaining, limit });

export const messagesLabel = ({ remaining, limit }: Quota) =>
  i18n.t("account.quotas.messagesLeft", { count: remaining, limit });

/** "0", "2 analyses", or "2 analyses · 10 messages". */
export function creditsLabel({ analyses, chat_messages }: Quotas): string {
  const parts = [
    analyses.credits ? i18n.t("account.quotas.analyses", { count: analyses.credits }) : "",
    chat_messages.credits ? i18n.t("account.quotas.messages", { count: chat_messages.credits }) : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "0";
}
