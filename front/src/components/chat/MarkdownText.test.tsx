import { render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import { MarkdownText } from "./MarkdownText";

test("renders Markdown and only opens http(s) links", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  await render(<MarkdownText>{"**Céramides** d'abord.\n\n- [INCI](https://incidecoder.com)\n- [piège](javascript:alert(1))"}</MarkdownText>);
  expect(screen.getByText("Céramides")).toHaveStyle({ fontWeight: "600" });
  expect(screen.queryByText(/\*\*/)).toBeNull();
  await screen.getByText("INCI").props.onPress();
  expect(open).toHaveBeenCalledWith("https://incidecoder.com");
  expect(screen.getByText("piège").props.onPress).toBeUndefined();
});

test("links are upright, and an unsafe link with formatting reads as plain text", async () => {
  await render(<MarkdownText>{"[INCI](https://incidecoder.com) et [**clique**](javascript:alert(1))"}</MarkdownText>);
  expect(screen.getByText("INCI")).toHaveStyle({ fontStyle: "normal", textDecorationLine: "underline" });
  expect(screen.getByText("clique")).not.toHaveStyle({ textDecorationLine: "underline" });
  expect(screen.getByText("clique").props.onPress).toBeUndefined();
});
