import { isServerCode, serverCodeText, type ServerParams } from "@/api/errors";
import i18n from "@/i18n";

type ChatErrorEvent = { error: Error; code: string; context: Record<string, unknown> };

/** What to show for a CopilotKit error, in the app's language; null for none (a stop, the suggestions). */
export function chatErrorMessage({ error, code, context }: ChatErrorEvent): string | null {
  // Follow-up questions are a bonus: without them, the chat still works.
  if (context.agentId === "suggestions") return null;
  if (error.name === "AbortError") return null;
  switch (code) {
    case "agent_run_error_event": {
      const runtimeCode = context.runtimeErrorCode;
      if (runtimeCode === "STOPPED" || runtimeCode === "abort") return null;
      // A code of the API's (api.CodedError, account.Refused, chat.FAILED / REFUSED): its text
      // here, or the server's French message when a blank's params did not come through.
      if (typeof runtimeCode !== "string" || !isServerCode(runtimeCode)) return i18n.t("chat.errors.failed");
      const params = (context.event as { params?: ServerParams } | undefined)?.params;
      return serverCodeText(runtimeCode, params) ?? error.message;
    }
    case "agent_thread_locked":
      return i18n.t("chat.errors.oneAtATime");
    case "runtime_info_fetch_failed":
    case "agent_connect_failed":
    case "agent_run_failed":
    case "agent_run_failed_event":
    case "agent_not_found":
      return i18n.t("chat.errors.unreachable");
    default:
      return null;
  }
}
