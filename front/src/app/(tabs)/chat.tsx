import "@copilotkit/react-core/v2/styles.css";

import {
  CopilotChat,
  CopilotChatView,
  CopilotKitProvider,
  useAgent,
  useConfigureSuggestions,
  useCopilotKit,
  type CopilotChatLabels,
  type CopilotChatViewProps,
} from "@copilotkit/react-core/v2";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/Button";
import { AnalysisPicker } from "@/components/chat/AnalysisPicker";
import { ChatEmpty } from "@/components/chat/ChatEmpty";
import { ChatWelcome } from "@/components/chat/ChatWelcome";
import { chatErrorMessage } from "@/components/chat/chatError";
import { RunStops, useChatTools } from "@/components/chat/ChatTools";
import { asksFullName } from "@/components/chat/fullName";
import { Header } from "@/components/Header";
import { Note } from "@/components/Note";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { chatThreads, type ChatThread } from "@/hooks/chatThread";
import { useRoutineState } from "@/hooks/routineState";
import { env } from "@/lib/env";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

// The chat is CopilotKit's web components (CopilotChat): the one web-only screen of the
// app; @copilotkit/react-native is its native counterpart if the app ever ships to stores.

// CopilotChat's labels, in the app's language.
const chatLabels = (t: TFunction): Partial<CopilotChatLabels> => ({
  chatInputPlaceholder: t("chat.labels.inputPlaceholder"),
  chatInputToolbarStartTranscribeButtonLabel: t("chat.labels.dictate"),
  chatInputToolbarCancelTranscribeButtonLabel: t("chat.labels.cancelDictation"),
  chatInputToolbarFinishTranscribeButtonLabel: t("chat.labels.finishDictation"),
  chatInputToolbarAddButtonLabel: t("chat.labels.addFile"),
  chatInputToolbarToolsButtonLabel: t("chat.labels.tools"),
  assistantMessageToolbarCopyCodeLabel: t("chat.labels.copyCode"),
  assistantMessageToolbarCopyCodeCopiedLabel: t("chat.labels.codeCopied"),
  assistantMessageToolbarCopyMessageLabel: t("chat.labels.copyAnswer"),
  assistantMessageToolbarThumbsUpLabel: t("chat.labels.helpful"),
  assistantMessageToolbarThumbsDownLabel: t("chat.labels.notHelpful"),
  assistantMessageToolbarReadAloudLabel: t("chat.labels.readAloud"),
  assistantMessageToolbarRegenerateLabel: t("chat.labels.regenerate"),
  userMessageToolbarCopyMessageLabel: t("chat.labels.copyQuestion"),
  userMessageToolbarEditMessageLabel: t("chat.labels.editQuestion"),
  chatDisclaimerText: "",
  welcomeMessageText: t("chat.labels.welcome"),
});

// ponytail: fixed openers for a new thread (the mockup's "Pourquoi les céramides ?" is
// sample data); generate them with the analysis if wanted.
const openers = (t: TFunction) =>
  [t("chat.openers.whereToStart"), t("chat.openers.inSummer")].map((q) => ({
    title: q,
    message: q,
  }));

// The server owns the request, the rules (Langfuse prompt skincare/chat-suggestions) and
// the conversation (the thread named by the `chatThread` property): this text is not used.
const SUGGESTIONS = {
  instructions: "Deux questions de relance.",
  minSuggestions: 2,
  maxSuggestions: 2,
  available: "after-first-message",
  providerAgentId: "suggestions",
  consumerAgentId: "chat",
} as const;

// The Supabase access token, read per request: supabase-js refreshes it when it expires.
async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// The server keeps the history (LangGraph checkpointer): only the new question goes up.
const lastMessageOnly = <T,>(messages: T[]) => messages.slice(-1);

const Nothing = () => null;

// CopilotChat hides its welcome screen whenever a threadId is passed (a resumed thread);
// ours always is, so the view gets it back. `isConnecting` still holds it until the
// history is loaded: a thread with messages never flashes it.
const ChatView = (props: CopilotChatViewProps) => (
  <CopilotChatView {...props} hasExplicitThreadId={false} welcomeScreen={ChatWelcome} />
);

function ChatPanel({ threadId }: { threadId: string }) {
  const { t } = useTranslation();
  // Rebuilt on a language change only: CopilotChat and the suggestions get stable objects.
  const labels = useMemo(() => chatLabels(t), [t]);
  const openerSuggestions = useMemo(() => openers(t), [t]);
  const [error, setError] = useState<string | null>(null);
  // A new thread starts without the previous one's error.
  const [errorThread, setErrorThread] = useState(threadId);
  if (errorThread !== threadId) {
    setErrorThread(threadId);
    setError(null);
  }
  // A new question clears the last error.
  const { agent } = useAgent({ agentId: "chat" });
  useEffect(() => {
    const { unsubscribe } = agent.subscribe({ onRunInitialized: () => setError(null) });
    return unsubscribe;
  }, [agent]);
  // CopilotChat's own stop, counted for the tool bubbles (RunStops).
  const { copilotkit } = useCopilotKit();
  const [stops, setStops] = useState(0);
  const stop = () => {
    copilotkit.stopAgent({ agent });
    setStops((n) => n + 1);
  };
  useChatTools();
  useConfigureSuggestions({ suggestions: openerSuggestions, available: "before-first-message", consumerAgentId: "chat" });
  useConfigureSuggestions(SUGGESTIONS);

  return (
    <View className="-mx-5 flex-1">
      {error ? (
        <View className="px-5 pt-2">
          <Note>{error}</Note>
        </View>
      ) : null}
      {/* Its own box: CopilotChat fills its parent's height, the error note sits above. */}
      <View className="min-h-0 flex-1">
        <RunStops.Provider value={stops}>
          <CopilotChat
            agentId="chat"
            chatView={ChatView}
            onStop={stop}
            threadId={threadId}
            labels={labels}
            className="h-full"
            // CopilotChat's own input, with the mockup's wait placeholder and no attachment menu.
            input={{
              addMenuButton: Nothing,
              sendButton: { "aria-label": agent.isRunning ? t("chat.stopAnswer") : t("chat.send") },
              textArea: {
                maxLength: 2000,
                "aria-label": t("chat.labels.inputPlaceholder"),
                // RC-6: after a vague product name, the field asks for the full one.
                placeholder: agent.isRunning
                  ? t("chat.searching")
                  : asksFullName(agent.messages)
                    ? t("chat.fullProductName")
                    : undefined,
              },
            }}
            scrollView={{ scrollToBottomButton: { "aria-label": t("chat.scrollToBottom") } }}
            disclaimer={Nothing}
            messageView={{
              userMessage: { messageRenderer: "chat-me" },
              assistantMessage: { markdownRenderer: "chat-ai" },
            }}
            onError={(event) => {
              const message = "code" in event ? chatErrorMessage(event) : null;
              if (message) setError(message);
            }}
          />
        </RunStops.Provider>
      </View>
    </View>
  );
}

export default function Chat() {
  const { t } = useTranslation();
  const routine = useRoutineState();
  const { analyses } = routine.queries;
  const userId = useSession().session?.user.id;
  // /chat?version=N (from an analysis) opens that routine version's thread.
  const { version } = useLocalSearchParams<{ version?: string }>();
  const [picked, setPicked] = useState<number | null>(version ? Number(version) : null);
  // The tab stays mounted, so follow each new param rather than reading it once.
  const [seenVersion, setSeenVersion] = useState(version);
  if (version !== seenVersion) {
    setSeenVersion(version);
    if (version) setPicked(Number(version));
  }

  // A deleted trial's conversation goes with it (`routine.analyses`).
  const threads: ChatThread[] = analyses.data ? chatThreads(routine.analyses) : [];
  const thread = threads.find((t) => t.version === picked) ?? threads[0];
  const threadId = thread && userId ? `${userId}:${thread.version}` : null;
  // Sent with every request: the suggestions route reads this thread, checked server-side.
  const properties = useMemo(() => ({ chatThread: threadId }), [threadId]);

  const header = (
    <Header right={thread ? <AnalysisPicker threads={threads} selected={thread} onSelect={setPicked} /> : null}>
      <Text variant="title">{t("chat.title")}</Text>
    </Header>
  );

  if (!thread || !threadId) {
    return (
      <Screen
        bottomInset={false}
        header={header}
        footer={
          analyses.data ? (
            <Button label={t("chat.goToMySkin")} icon="skin" onPress={() => router.navigate("/")} />
          ) : undefined
        }
      >
        {analyses.isPending ? (
          <ActivityIndicator className="mt-10 text-ink2" accessibilityLabel={t("chat.loading")} />
        ) : analyses.error ? (
          <View className="pt-4">
            <Note>{analyses.error.message}</Note>
          </View>
        ) : (
          <ChatEmpty />
        )}
      </Screen>
    );
  }

  return (
    <Screen bottomInset={false} scroll={false} header={header}>
      <CopilotKitProvider
        runtimeUrl={env.copilotUrl}
        headers={authHeaders}
        messageFilter={lastMessageOnly}
        properties={properties}
        enableInspector={false}
        showIntelligenceIndicator={false}
      >
        {/* The server checks this thread id against the token: one thread per routine version. */}
        <ChatPanel threadId={threadId} />
      </CopilotKitProvider>
    </Screen>
  );
}
