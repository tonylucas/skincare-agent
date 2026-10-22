import { chatErrorMessage } from "./chatError";

const event = (code: string, context: Record<string, unknown> = {}, message = "Version introuvable.") => ({
  error: new Error(message),
  code,
  context: { agentId: "chat", ...context },
});

test("an API refusal shows its own French message", () => {
  expect(chatErrorMessage(event("agent_run_error_event", { runtimeErrorCode: "not_found" }))).toBe(
    "Version introuvable.",
  );
});

test("any other run error never shows its raw text", () => {
  expect(chatErrorMessage(event("agent_run_error_event", { runtimeErrorCode: "INCOMPLETE_STREAM" }, "HTTP 401"))).toBe(
    "La réponse a échoué. Réessaie dans un instant.",
  );
});

test("a stop and the suggestions agent show nothing", () => {
  expect(chatErrorMessage(event("agent_run_error_event", { runtimeErrorCode: "STOPPED" }))).toBeNull();
  expect(chatErrorMessage(event("agent_run_failed", { agentId: "suggestions" }))).toBeNull();
});

test("an unreachable runtime says so", () => {
  expect(chatErrorMessage(event("agent_connect_failed"))).toBe("Le chat est injoignable. Réessaie dans un instant.");
});
