// The codes the API sends with RUN_ERROR (api.CodedError / account.Refused codes, chat.FAILED /
// chat.REFUSED), its message already in French.
const API_CODES = new Set([
  "unauthenticated",
  "rate_limited",
  "signup_required",
  "paused",
  "forbidden",
  "not_found",
  "analysis_required",
  "birth_date_required",
  "under_18",
  "quota_exhausted",
  "service_busy",
  "invalid",
  "refused",
  "failed",
]);

const FAILED = "La réponse a échoué. Réessaie dans un instant.";
const UNREACHABLE = "Le chat est injoignable. Réessaie dans un instant.";

type ChatErrorEvent = { error: Error; code: string; context: Record<string, unknown> };

/** What to show for a CopilotKit error, in French; null for none (a stop, the suggestions). */
export function chatErrorMessage({ error, code, context }: ChatErrorEvent): string | null {
  // Follow-up questions are a bonus: without them, the chat still works.
  if (context.agentId === "suggestions") return null;
  if (error.name === "AbortError") return null;
  switch (code) {
    case "agent_run_error_event": {
      const runtimeCode = context.runtimeErrorCode;
      if (runtimeCode === "STOPPED" || runtimeCode === "abort") return null;
      return typeof runtimeCode === "string" && API_CODES.has(runtimeCode) ? error.message : FAILED;
    }
    case "agent_thread_locked":
      return "Une question à la fois : attends la fin de la réponse.";
    case "runtime_info_fetch_failed":
    case "agent_connect_failed":
    case "agent_run_failed":
    case "agent_run_failed_event":
    case "agent_not_found":
      return UNREACHABLE;
    default:
      return null;
  }
}
