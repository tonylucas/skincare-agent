// RC-6: after a product name too vague (or not found), the field asks for the full name.

type Message = {
  role: string;
  content?: unknown;
  toolCallId?: string;
  toolCalls?: { id: string; function: { name: string } }[];
};

/** Whether the last turn's last product sheet came back "ambiguous" or "not_found". */
export function asksFullName(messages: readonly Message[]): boolean {
  const asked = messages.findLastIndex((m) => m.role === "user");
  const turn = messages.slice(asked + 1);
  const sheetCalls = new Set(
    turn.flatMap((m) => (m.toolCalls ?? []).filter((c) => c.function.name === "product_sheet").map((c) => c.id)),
  );
  const last = turn.findLast((m) => m.role === "tool" && sheetCalls.has(m.toolCallId ?? ""));
  if (typeof last?.content !== "string") return false;
  try {
    const status = (JSON.parse(last.content) as { status?: string }).status;
    return status === "ambiguous" || status === "not_found";
  } catch {
    return false;
  }
}
