import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import { Bubble } from "@/components/Bubble";
import { Button } from "@/components/Button";
import { AnalysisPicker } from "@/components/chat/AnalysisPicker";
import { ChatEmpty } from "@/components/chat/ChatEmpty";
import { Composer } from "@/components/chat/Composer";
import { PendingBubble } from "@/components/chat/PendingBubble";
import { Chip } from "@/components/Chip";
import { Header } from "@/components/Header";
import { Note } from "@/components/Note";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { chatThreads, messagesFor, useAskChat } from "@/hooks/chatThread";
import { useStore } from "@/hooks/useStore";

// ponytail: fixed suggestions for a new thread (the mockup's "Pourquoi les céramides ?" is
// sample data); generate them with the analysis if wanted.
const SUGGESTIONS = ["Par où je commence ?", "Et en été ?"];

export default function Chat() {
  const store = useStore();
  // /chat?version=N (from an analysis) opens that routine version's thread.
  const { version } = useLocalSearchParams<{ version?: string }>();
  const ask = useAskChat();
  const [picked, setPicked] = useState<number | null>(version ? Number(version) : null);
  // The tab stays mounted, so follow each new param rather than reading it once.
  const [seenVersion, setSeenVersion] = useState(version);
  if (version !== seenVersion) {
    setSeenVersion(version);
    if (version) setPicked(Number(version));
  }
  const [draft, setDraft] = useState("");
  const scroll = useRef<ScrollView>(null);

  const threads = store.data ? chatThreads(store.data) : [];
  const thread = threads.find((t) => t.version === picked) ?? threads[0];
  const messages = store.data && thread ? messagesFor(store.data, thread.version) : [];
  // The question in flight, shown before the store has it.
  const pending = ask.isPending && ask.variables?.routine_version === thread?.version ? ask.variables : undefined;

  const send = (question: string) => {
    if (!thread || ask.isPending) return;
    setDraft("");
    ask.mutate({ routine_version: thread.version, question: question.trim() }, { onError: () => setDraft(question) });
  };

  const header = (
    <Header
      right={
        thread ? (
          <AnalysisPicker
            threads={threads}
            selected={thread}
            onSelect={(version) => {
              setPicked(version);
              ask.reset();
            }}
          />
        ) : null
      }
    >
      <Text variant="title">Chat</Text>
    </Header>
  );

  if (!thread) {
    return (
      <Screen
        bottomInset={false}
        header={header}
        footer={
          store.data ? <Button label="Aller à Ma peau" icon="skin" onPress={() => router.navigate("/")} /> : undefined
        }
      >
        {store.isPending ? (
          <ActivityIndicator className="mt-10 text-ink2" accessibilityLabel="Chargement" />
        ) : store.error ? (
          <View className="pt-4">
            <Note>{store.error.message}</Note>
          </View>
        ) : (
          <ChatEmpty />
        )}
      </Screen>
    );
  }

  return (
    <Screen
      bottomInset={false}
      scroll={false}
      header={header}
      footer={<Composer value={draft} onChange={setDraft} busy={ask.isPending} onSend={() => send(draft)} />}
    >
      <ScrollView
        ref={scroll}
        className="-mx-5 flex-1"
        contentContainerClassName="grow justify-end gap-3 px-5 pb-3 pt-4"
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((message, index) => (
          <Bubble key={`${message.created_at ?? ""}-${index}`} from={message.role === "user" ? "me" : "ai"}>
            {message.content}
          </Bubble>
        ))}
        {pending ? <Bubble from="me">{pending.question}</Bubble> : null}
        {pending ? <PendingBubble /> : null}
        {ask.error ? <Note>{ask.error.message}</Note> : null}
        {ask.isPending || ask.error || messages.length ? null : (
          <View className="flex-row flex-wrap gap-2 pt-1">
            {SUGGESTIONS.map((question) => (
              <Chip key={question} label={question} onPress={() => send(question)} />
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
