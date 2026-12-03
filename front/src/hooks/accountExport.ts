import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import i18n from "@/i18n";

/** GDPR portability: the whole account (GET /export) as JSON, downloaded on web, shared on native. */
export async function exportAccount(): Promise<void> {
  const json = JSON.stringify(await unwrap(api.GET("/export")), null, 2);
  const name = `skincare-${new Date().toISOString().slice(0, 10)}.json`;
  if (Platform.OS === "web") {
    // No native equivalent needed here: this branch only runs in a browser.
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(json);
  await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: i18n.t("account.data.export") });
}
