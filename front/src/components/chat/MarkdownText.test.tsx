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
