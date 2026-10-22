import { asksFullName } from "./fullName";

const call = (id: string, name = "product_sheet") => ({
  role: "assistant",
  content: "",
  toolCalls: [{ id, function: { name } }],
});
const result = (id: string, status: string) => ({
  role: "tool",
  toolCallId: id,
  content: JSON.stringify({ status, name: "crème Nivea" }),
});

test("a vague or unknown product in the last turn asks for the full name", () => {
  const ask = { role: "user", content: "et ma crème Nivea ?" };
  const answer = { role: "assistant", content: "Laquelle ?" };
  expect(asksFullName([ask, call("a"), result("a", "ambiguous"), answer])).toBe(true);
  expect(asksFullName([ask, call("a"), result("a", "not_found"), answer])).toBe(true);
  expect(asksFullName([ask, call("a"), result("a", "found"), answer])).toBe(false);
  // An earlier turn's vague name no longer counts, nor another tool's result.
  expect(asksFullName([ask, call("a"), result("a", "ambiguous"), answer, ask, answer])).toBe(false);
  expect(asksFullName([ask, call("w", "web_search"), result("w", "ambiguous")])).toBe(false);
  expect(asksFullName([])).toBe(false);
});
