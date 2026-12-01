import { chatErrorMessage } from "./chatError";

const event = (code: string, context: Record<string, unknown> = {}, message = "Version introuvable.") => ({
  error: new Error(message),
  code,
  context: { agentId: "chat", ...context },
});

test("an API refusal shows the text of its code", () => {
  expect(chatErrorMessage(event("agent_run_error_event", { runtimeErrorCode: "not_found" }, "Not found"))).toBe(
    "Version introuvable.",
  );
  expect(chatErrorMessage(event("agent_run_error_event", { runtimeErrorCode: "session_expired" }, "x"))).toBe(
    "Session expirée, reconnecte-toi.",
  );
});

test("a refusal's blanks come from the event, else its message is the server's", () => {
  const quota = (event_: Record<string, unknown>) =>
    chatErrorMessage(event("agent_run_error_event", { runtimeErrorCode: "quota_exhausted", event: event_ }, "Serveur"));
  expect(quota({ params: { limit: 20 } })).toBe("Limite de 20 messages par jour atteinte. Reviens demain.");
  expect(quota({})).toBe("Serveur");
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
