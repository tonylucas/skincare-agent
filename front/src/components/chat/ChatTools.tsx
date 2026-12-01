import { useAgent, useRenderTool } from "@copilotkit/react-core/v2";
import { router } from "expo-router";
import { createContext, useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import { z } from "zod";

import { Fine } from "@/components/Fine";
import { Icon, type IconName } from "@/components/Icon";
import { Plate } from "@/components/Plate";
import { PlateItem } from "@/components/PlateItem";
import { Text } from "@/components/Text";
import i18n from "@/i18n";

// The chat agent's tool calls, drawn inside CopilotChat (RC-1 to RC-6). A tool result is
// the JSON string the server sends in TOOL_CALL_RESULT.

type SheetResult = { status: "found" | "ambiguous" | "not_found"; name: string };
type Proposed = { name: string; reason: string; owned: boolean };

function parseResult<T>(result: string | undefined): T | undefined {
  if (!result) return undefined;
  try {
    return JSON.parse(result) as T;
  } catch {
    return undefined;
  }
}

/** The mockup's .src: a one-line step above the answer. */
function StepLine({ icon, iconClassName, children }: { icon: IconName; iconClassName: string; children: string }) {
  return (
    <View className="flex-row items-center gap-1.5 self-start py-1 pl-1">
      {/* A long web search query wraps: the icon keeps its size. */}
      <Icon name={icon} size={16} className={`shrink-0 ${iconClassName}`} />
      <Text variant="cap" className="shrink font-sans-semibold">
        {children}
      </Text>
    </View>
  );
}

/** How many runs the person stopped: provided by the chat screen around CopilotChat. */
export const RunStops = createContext(0);

/** The mockup's .seek: the bubble shown while a product sheet is looked up (RC-1). A
 * stopped run never completes the call (the server drops it): the bubble goes with it. */
function Seeking({ name }: { name?: string }) {
  const { t } = useTranslation();
  const { agent } = useAgent({ agentId: "chat" });
  // A stopped run sends its agent's subscribers nothing (CopilotKit 1.79), so the stop
  // count is what re-renders this bubble; a failed run does notify (isRunning).
  const stops = useContext(RunStops);
  const [stopsAtStart] = useState(stops);
  if (!agent.isRunning || stops !== stopsAtStart) return null;
  return (
    // A polite live region (the mockup's role="status"): its text is announced.
    <View
      role="status"
      aria-live="polite"
      className="max-w-[320px] flex-row items-center gap-3 self-start rounded-[20px] rounded-bl-md bg-surface py-2.5 pl-2.5 pr-4"
    >
      <View className="h-9 w-9 items-center justify-center rounded-full bg-accent-soft">
        <Icon name="search" size={18} className="text-accent" />
      </View>
      <View className="shrink gap-0.5">
        <Text variant="callout" strong>
          {t("chat.tools.seeking")}
        </Text>
        {name ? <Text variant="cap">{name}</Text> : null}
      </View>
    </View>
  );
}

/** The verified products the answer proposes (RC-4, RC-5): "Ajouter" opens the add sheet. */
function Proposals({ products }: { products: Proposed[] }) {
  const { t } = useTranslation();
  if (!products.length) return null;
  return (
    <View className="gap-3 self-stretch">
      <Plate>
        {products.map((product) => (
          <PlateItem key={product.name} className="gap-1.5 px-4 py-3.5">
            <View className="flex-row items-center justify-between gap-2">
              <View className="shrink gap-0.5">
                <Text className="font-sans-semibold text-[16px] leading-[21px]">{product.name}</Text>
                {product.owned ? <Text variant="cap">{t("chat.tools.owned")}</Text> : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("chat.tools.addLabel", { name: product.name })}
                onPress={() => router.push({ pathname: "/add-product", params: { name: product.name } })}
                className="min-h-11 shrink-0 flex-row items-center gap-1.5 rounded-[22px] bg-sunken px-3.5 active:opacity-70"
              >
                <Icon name="plus" size={16} />
                <Text className="font-sans-semibold text-[15px] leading-5">{t("chat.tools.add")}</Text>
              </Pressable>
            </View>
            <Text variant="callout" tone="ink2">
              {product.reason}
            </Text>
          </PlateItem>
        ))}
      </Plate>
      {/* RC-4: new products found on the web only; RC-5 (hers alone) has no such line. */}
      {products.some((p) => !p.owned) ? <Fine>{t("chat.tools.noCommercialLink")}</Fine> : null}
    </View>
  );
}

/** Registers the renderers of the chat agent's tools; call it under CopilotKitProvider. */
export function useChatTools() {
  useRenderTool(
    {
      name: "product_sheet",
      agentId: "chat",
      parameters: z.object({ name: z.string() }),
      render: ({ status, parameters, result }) => {
        if (status !== "complete") return <Seeking name={parameters.name} />;
        const sheet = parseResult<SheetResult>(result);
        if (sheet?.status === "found") {
          return (
            <StepLine icon="check" iconClassName="text-high">
              {i18n.t("chat.tools.sheetRead", { name: sheet.name })}
            </StepLine>
          );
        }
        // RC-6: nothing is guessed, the answer asks for the full name.
        return (
          <StepLine icon="help" iconClassName="text-mid">
            {sheet?.status === "ambiguous"
              ? i18n.t("chat.tools.nameTooVague", { name: sheet.name })
              : i18n.t("chat.tools.sheetNotFound", { name: sheet?.name ?? parameters.name })}
          </StepLine>
        );
      },
    },
    [],
  );

  // Azure's own web search, surfaced by the server as a tool call once it is done (RC-3).
  useRenderTool(
    {
      name: "web_search",
      agentId: "chat",
      parameters: z.object({ query: z.string() }),
      render: ({ parameters }) => (
        <StepLine icon="search" iconClassName="text-high">
          {parameters.query
            ? i18n.t("chat.tools.webSearchQuery", { query: parameters.query })
            : i18n.t("chat.tools.webSearch")}
        </StepLine>
      ),
    },
    [],
  );

  useRenderTool(
    {
      name: "propose_products",
      agentId: "chat",
      parameters: z.object({ products: z.array(z.object({ name: z.string(), reason: z.string() })) }),
      // The arguments may name unverified products: only the result's are shown.
      render: ({ status, result }) =>
        status === "complete" ? (
          <Proposals products={parseResult<{ products: Proposed[] }>(result)?.products ?? []} />
        ) : null,
    },
    [],
  );
}
