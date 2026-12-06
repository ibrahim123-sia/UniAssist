import React, { useEffect, useRef, useState } from "react";
import { View, Text, FlatList, TextInput, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { Send, Sparkles } from "lucide-react-native";
import { useTheme } from "../../hooks/useTheme";
import { radius } from "../../theme/palette";
import { FilterChip } from "../../components/FilterChip";
import { openLink, isHttpUrl } from "../../components/ListingParts";
import {
  apiAskAssistant, apiSaveListing, apiSaveApplication, apiAssist, apiGetListing, plainText,
  type AssistantAction, type AssistantMode,
} from "../../api/career";
import { errorMessage } from "../../api/client";
import { toast } from "../../utils/toast";

// Career Assistant (same as the web drawer): finds, prepares (plans, mock
// interviews, reviews) and suggests actions that run only when tapped.

interface Msg {
  role: "user" | "assistant";
  content: string;
  actions?: AssistantAction[];
  error?: boolean;
}

const MODES: { value: AssistantMode; label: string }[] = [
  { value: "chat", label: "Find & decide" },
  { value: "prepare", label: "Prepare me" },
  { value: "interview", label: "Mock interview" },
  { value: "review", label: "Review my text" },
];

const STARTERS: Record<string, string[]> = {
  job: ["Which jobs or internships fit me best?", "Karachi mein meri skills ke hisaab se internship batao"],
  scholarship: ["Which scholarships should I go for?", "Make my IELTS + SOP timeline"],
  event: ["Which events should I attend?", "How should I prepare for the job fair?"],
};

export default function CareerAssistantScreen({ route, navigation }: any) {
  const { C } = useTheme();
  const tab: "job" | "scholarship" | "event" = route.params?.tab || "job";
  const [listing, setListing] = useState<{ id: string; title: string } | null>(route.params?.listing || null);
  const [mode, setMode] = useState<AssistantMode>(route.params?.mode || "chat");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const listRef = useRef<FlatList>(null);

  // "Prepare me" / "Mock interview" from a listing. navigate() reuses this
  // screen if it is already open, so each request (its `at`) runs once.
  const handledRef = useRef<number | null>(null);
  const p = route.params || {};
  useEffect(() => {
    navigation.setOptions({ title: "Career Assistant" });
    if (!p.at || handledRef.current === p.at) return;
    handledRef.current = p.at;
    if (p.mode) setMode(p.mode);
    if (p.listing) setListing(p.listing);
    const start = p.mode === "interview" ? "Start the mock interview" : p.mode === "prepare" ? "Make me a plan to get ready for this" : null;
    if (start && p.listing) send(start, p.mode, p.listing, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.at]);

  const send = async (text: string, modeArg = mode, listingArg = listing, fresh = false) => {
    const content = text.trim();
    if (!content || busy) return;
    const next: Msg[] = [...(fresh ? [] : messages), { role: "user", content }];
    if (fresh) setDone({});
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const { data } = await apiAskAssistant({
        tab, mode: modeArg, listingId: listingArg?.id, scholarshipType: route.params?.scholarshipType || undefined,
        messages: next.map((m) => ({ role: m.role, content: m.content })),
      });
      setMessages([...next, { role: "assistant", content: plainText(data.reply), actions: data.actions || [] }]);
    } catch (e) {
      setMessages([...next, { role: "assistant", content: errorMessage(e, "The assistant couldn't answer right now"), error: true }]);
    } finally {
      setBusy(false);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  const run = async (a: AssistantAction, key: string) => {
    const id = a.listingId as string;
    try {
      if (a.type === "open_listing") {
        const { data } = await apiGetListing(id);
        return navigation.navigate("ListingDetail", { listing: data.listing });
      }
      if (a.type === "start_interview") {
        const l = { id, title: a.listingTitle || "" };
        setMode("interview");
        setListing(l);
        return send("Start the mock interview", "interview", l, true);
      }
      if (a.type === "save") await apiSaveListing(id, true);
      else if (a.type === "track") await apiSaveApplication(id, { status: a.status || "preparing" });
      else if (a.type === "apply_link" || a.type === "calendar") {
        const { data } = await apiGetListing(id);
        const url = data.listing?.applyUrl || data.listing?.sourceUrl;
        if (isHttpUrl(url)) openLink(url);
      } else if (a.type === "draft") {
        setBusy(true);
        const { data } = await apiAssist(id, a.task || "cover_letter");
        setBusy(false);
        setMessages((m) => [...m, { role: "assistant", content: plainText(data.text) }]);
      }
      setDone((d) => ({ ...d, [key]: true }));
      if (a.type === "save") toast("Saved");
      if (a.type === "track") toast("Added to My Applications");
    } catch (e) {
      setBusy(false);
      toast(errorMessage(e, "That didn't work"));
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {MODES.map((m) => (
            <FilterChip key={m.value} label={m.label} active={mode === m.value} onPress={() => setMode(m.value)} />
          ))}
        </View>
        {listing ? (
          <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>
            About: {listing.title}{"  "}
            <Text style={{ color: C.link }} onPress={() => setListing(null)}>clear</Text>
          </Text>
        ) : null}
      </View>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(_, i) => String(i)}
        contentContainerStyle={{ padding: 12, paddingBottom: 20 }}
        ListEmptyComponent={
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <Sparkles color={C.primary} size={16} />
              <Text style={{ color: C.text, fontSize: 13, flex: 1 }}>
                I use your career profile and the listings here to recommend, prepare you and run mock interviews. You stay in control.
              </Text>
            </View>
            {(STARTERS[tab] || []).map((s) => (
              <Pressable key={s} onPress={() => send(s)} style={{ borderWidth: 1, borderColor: C.borderStrong, borderRadius: 12, padding: 10 }}>
                <Text style={{ color: C.label, fontSize: 13 }}>{s}</Text>
              </Pressable>
            ))}
          </View>
        }
        renderItem={({ item, index }) => {
          const mine = item.role === "user";
          return (
            <View style={{ alignItems: mine ? "flex-end" : "flex-start", marginBottom: 10 }}>
              <View style={{ maxWidth: "92%", padding: 10, borderRadius: 16, backgroundColor: mine ? C.primary : item.error ? C.dangerBg : C.aiBubble }}>
                <Text selectable style={{ color: mine ? C.onPrimary : item.error ? C.danger : C.aiBubbleText, fontSize: 14, lineHeight: 20 }}>{item.content}</Text>
                {item.actions?.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {/* Calendar files need the web app; the rest work here. */}
                    {item.actions.filter((a) => a.type !== "calendar").map((a, j) => {
                      const key = `${index}-${j}`;
                      return (
                        <Pressable key={key} disabled={done[key] || busy} onPress={() => run(a, key)}
                          style={{ borderWidth: 1, borderColor: C.primary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, opacity: done[key] ? 0.6 : 1, backgroundColor: C.surface }}>
                          <Text style={{ color: C.primary, fontSize: 12, fontWeight: "600" }}>{done[key] ? "✓ " : ""}{a.label || a.type}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </View>
          );
        }}
        ListFooterComponent={busy ? <ActivityIndicator color={C.muted} style={{ marginTop: 6 }} /> : null}
      />
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, borderTopWidth: 1, borderColor: C.border, backgroundColor: C.surface }}>
        <TextInput value={input} onChangeText={setInput} multiline maxLength={4000}
          placeholder={mode === "interview" ? "Type your answer…" : mode === "review" ? "Paste your text…" : "Ask in English or Roman Urdu…"}
          placeholderTextColor={C.placeholder}
          style={{ flex: 1, maxHeight: 120, color: C.text, backgroundColor: C.inputBg, borderColor: C.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 }} />
        <Pressable onPress={() => send(input)} disabled={busy || !input.trim()} accessibilityRole="button" accessibilityLabel="Send"
          style={{ padding: 11, borderRadius: 12, backgroundColor: C.primary, opacity: busy || !input.trim() ? 0.5 : 1 }}>
          <Send color={C.onPrimary} size={16} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
