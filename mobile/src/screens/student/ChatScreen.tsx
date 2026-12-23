import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, TextInput, FlatList, KeyboardAvoidingView, Platform, Pressable, Alert,
  ActivityIndicator,
} from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { useHeaderHeight } from "@react-navigation/elements";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowUp, Mic, X, Check, Flag, Info, ThumbsUp, ThumbsDown, Landmark, Mail,
  Wallet, Building, BookOpen, Briefcase,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import moment from "moment";
import { useTheme } from "../../hooks/useTheme";
import { useElapsed } from "../../hooks/useElapsed";
import {
  loadChat, sendMessage, messageKey, isEscalated, patchMessage, type ChatMessage,
} from "../../redux/slices/chatSlice";
import { apiTranscribe, VoiceLanguage } from "../../api/chat";
import { errorMessage } from "../../api/client";
import { apiRateReply } from "../../api/question";
import { TypingIndicator } from "../../components/TypingIndicator";
import { BotAvatar } from "../../components/Brand";
import { ComplaintSheet, type ComplaintResult } from "../../components/ComplaintSheet";
import { SourceList } from "../../components/SourceList";
import { MarkdownText } from "../../components/MarkdownText";
import { ChatListingCards } from "../../components/ChatListingCards";
import { fetchMyIssues } from "../../redux/slices/issueSlice";
import { toast } from "../../utils/toast";
import { radius, type Palette } from "../../theme/palette";
import type { AppDispatch, RootState } from "../../redux/store";

const MAX_PROMPT_CHARS = 4000;
const MAX_RECORDING_SECONDS = 30;
const MIN_RECORDING_SECONDS = 2;
const VOICE_LANGUAGES: [VoiceLanguage, string][] = [["auto", "Auto"], ["en", "English"], ["ur", "Urdu"]];
// The spoken language picked last, kept while the app is open.
let lastVoiceLanguage: VoiceLanguage = "auto";
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

// Starter questions on an empty chat: the same four as the web's student chat.
const SUGGESTIONS: { text: string; icon: LucideIcon }[] = [
  { text: "What is the fee structure for the Bachelor programs?", icon: Wallet },
  { text: "Is MAJU recognized by H.E.C?", icon: Building },
  { text: "In which areas MAJU offer degrees?", icon: BookOpen },
  { text: "Show me jobs that match my profile", icon: Briefcase },
];

type RecState = "idle" | "recording" | "transcribing";

// The user question an assistant reply at `index` answered.
const precedingQuestion = (messages: ChatMessage[], index: number): string | null => {
  for (let i = index - 1; i >= 0; i--) {
    if (messages[i].role === "user") return messages[i].content?.trim() || null;
  }
  return null;
};

// With cards under the reply, its bullet list of the same listings (kept for
// other clients) is left out, as on the web.
const botText = (m: ChatMessage) =>
  m.listings?.length ? m.content.split("\n").filter((line) => !line.startsWith("- **")).join("\n") : m.content;

// Recording off again (iOS keeps the session in record mode otherwise).
const recordingModeOff = () => setAudioModeAsync({ allowsRecording: false }).catch(() => {});

const deleteFile = (uri?: string | null) => {
  if (uri) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
};

// Info note inside a bot bubble (sent to the admin, thanks for the rating).
const Note = ({ text, C }: { text: string; C: Palette }) => (
  <View style={{
    flexDirection: "row", gap: 6, marginTop: 10, padding: 9, borderRadius: radius.control,
    backgroundColor: C.infoBg, borderWidth: 1, borderColor: C.infoBorder,
  }}>
    <Info color={C.info} size={15} style={{ marginTop: 1 }} />
    <Text style={{ color: C.info, fontSize: 13, flex: 1, lineHeight: 18 }}>{text}</Text>
  </View>
);

// Small icon button under a reply (thumbs up / down).
const RateButton = ({ icon: Icon, on, onColor, onBg, label, disabled, onPress, C }: {
  icon: LucideIcon; on: boolean; onColor: string; onBg: string; label: string;
  disabled: boolean; onPress: () => void; C: Palette;
}) => (
  <Pressable onPress={onPress} disabled={disabled} hitSlop={6}
    accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on, disabled }}
    style={({ pressed }) => ({
      width: 30, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center",
      backgroundColor: on ? onBg : pressed ? C.navHover : "transparent",
    })}>
    <Icon color={on ? onColor : C.label} size={15} fill={on ? onColor : "transparent"} />
  </Pressable>
);

export default function ChatScreen({ route, navigation }: any) {
  const chatId: string = route.params?.id;
  const { C, isDark } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const chat = useSelector((s: RootState) => s.chat.chats.find((c) => c._id === chatId));
  // When this chat's reply wait started; other chats can be waiting too.
  const pendingSince = useSelector((s: RootState) => s.chat.pending[chatId]);
  const pending = !!pendingSince;
  const firstName = useSelector((s: RootState) => s.auth.user?.name?.trim().split(/\s+/)[0]);

  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recState, setRecState] = useState<RecState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [transcribeStart, setTranscribeStart] = useState<number | null>(null);
  const transcribeSeconds = useElapsed(transcribeStart);
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguage>(lastVoiceLanguage);
  // Read when the recording stops (also by the 30 s auto-stop timer).
  const voiceLanguageRef = useRef(voiceLanguage);
  const chooseVoiceLanguage = (value: VoiceLanguage) => {
    lastVoiceLanguage = value;
    voiceLanguageRef.current = value;
    setVoiceLanguage(value);
  };
  // Thumbs being saved, by message index.
  const [rating, setRating] = useState<Record<number, "up" | "down">>({});
  // "Register a complaint": the message whose sheet is open, and the outcome
  // per assistant message.
  const [complaintFor, setComplaintFor] = useState<{ key: string; question: string | null } | null>(null);
  const [complaints, setComplaints] = useState<Record<string, ComplaintResult>>({});
  const listExtra = useMemo(() => ({ rating, complaints }), [rating, complaints]);
  // HIGH_QUALITY: AAC in an .m4a file on Android and iOS.
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  // True while a recording is running (the recorder itself lives for the screen).
  const recordingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const reload = () => {
    setLoadError(null);
    dispatch(loadChat(chatId)).then((r) => {
      if (loadChat.rejected.match(r) && mountedRef.current) setLoadError(r.payload as string);
    });
  };

  useEffect(() => { if (chatId) reload(); /* eslint-disable-next-line */ }, [chatId]);

  useEffect(() => {
    navigation.setOptions({ title: chat?.name || "New chat" });
  }, [navigation, chat?.name]);

  const clearTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  // Leaving the screen mid-recording must release the microphone.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
      if (recordingRef.current) {
        recordingRef.current = false;
        recorder.stop().catch(() => {}).then(() => { deleteFile(recorder.uri); recordingModeOff(); });
      }
    };
  }, []);

  const startRec = async () => {
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) return Alert.alert("Microphone permission is required");
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!mountedRef.current) {
        await recordingModeOff();
        return;
      }
      recorder.record();
      recordingRef.current = true;
      setSeconds(0);
      setRecState("recording");
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (e: any) {
      await recordingModeOff();
      Alert.alert("Couldn't start recording", e?.message || "Try again");
    }
  };

  // Transcribe-only, like the web app: the text is added to the input so the
  // user can review/edit it before sending.
  const stopRec = async (transcribe: boolean) => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    clearTimer();
    const duration = seconds;
    setRecState(transcribe ? "transcribing" : "idle");
    try { await recorder.stop(); } catch { /* already stopped */ }
    await recordingModeOff();
    const uri = recorder.uri;
    if (!transcribe || !uri) {
      deleteFile(uri);
      return;
    }
    try {
      if (duration < MIN_RECORDING_SECONDS) {
        Alert.alert("Recording too short", `Speak for at least ${MIN_RECORDING_SECONDS} seconds.`);
        return;
      }
      const info = await FileSystem.getInfoAsync(uri);
      if (info.exists && info.size > MAX_AUDIO_BYTES) {
        Alert.alert("Recording too large", "Voice messages can be at most 5MB.");
        return;
      }
      const b64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      setTranscribeStart(Date.now());
      // The HIGH_QUALITY preset records AAC in an .m4a container on both platforms.
      const size = info.exists ? info.size : Math.floor((b64.length * 3) / 4);
      const { data } = await apiTranscribe(`data:audio/m4a;base64,${b64}`, duration, size, voiceLanguageRef.current, chatId);
      if (!mountedRef.current) return;
      const heard = String(data?.transcription || "").trim();
      if (heard) {
        // Added after anything already typed instead of replacing it.
        setText((t) => (t.trim() ? `${t.trimEnd()} ${heard}` : heard).slice(0, MAX_PROMPT_CHARS));
      } else {
        Alert.alert("No speech detected", "Please speak clearly and try again.");
      }
    } catch (e) {
      if (mountedRef.current) Alert.alert("Transcription failed", errorMessage(e, "Try again or type your message."));
    } finally {
      deleteFile(uri);
      if (mountedRef.current) {
        setTranscribeStart(null);
        setRecState("idle");
      }
    }
  };

  useEffect(() => {
    if (recState === "recording" && seconds >= MAX_RECORDING_SECONDS) {
      stopRec(true);
      Alert.alert("Recording stopped", `Voice messages are limited to ${MAX_RECORDING_SECONDS} seconds.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, recState]);

  const onSend = async (override?: string) => {
    const prompt = (override ?? text).trim();
    if (!prompt || !chat || pending) return;
    if (prompt.length > MAX_PROMPT_CHARS) {
      return Alert.alert(`Message is too long (max ${MAX_PROMPT_CHARS} characters)`);
    }
    setText("");
    const r = await dispatch(sendMessage({ chatId, prompt, mode: "text", localId: `local-${Date.now()}` }));
    if (sendMessage.rejected.match(r)) {
      Alert.alert("Message not sent", (r.payload as string) || "Try again");
      if (mountedRef.current) setText((t) => t || prompt);
    }
  };

  // 👍 / 👎 on a reply. 👎 sends the question to the university admin; their
  // answer is added to this chat later.
  const rate = async (index: number, value: "up" | "down") => {
    if (rating[index]) return;
    setRating((r) => ({ ...r, [index]: value }));
    try {
      const { data } = await apiRateReply(chatId, index, value);
      dispatch(patchMessage({
        chatId, index,
        patch: { feedback: data.feedback, ...(data.questionId ? { questionId: String(data.questionId) } : {}) },
      }));
      if (data.feedback === "down") toast("Sent to the university admin");
    } catch (e: any) {
      toast(e?.response?.status === 429
        ? "Too many ratings. Please try again later."
        : errorMessage(e, "Couldn't save your rating"));
    } finally {
      if (mountedRef.current) {
        setRating((r) => {
          const { [index]: _done, ...rest } = r;
          return rest;
        });
      }
    }
  };

  const onComplaintDone = (r: ComplaintResult) => {
    const key = complaintFor?.key;
    setComplaintFor(null);
    if (key) setComplaints((c) => ({ ...c, [key]: r }));
    if (r.status === "filed") dispatch(fetchMyIssues());
  };

  const openMyIssues = () => navigation.popTo("StudentTabs", { screen: "Issues" });

  if (!chat) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg, padding: 24 }}>
        {loadError ? (
          <>
            <Text style={{ color: C.text, marginBottom: 12, textAlign: "center" }}>{loadError}</Text>
            <Pressable onPress={reload}><Text style={{ color: C.link, fontWeight: "700" }}>Retry</Text></Pressable>
          </>
        ) : (
          <ActivityIndicator color={C.primary} />
        )}
      </View>
    );
  }

  const busy = recState !== "idle";
  const canSend = !!text.trim() && !pending && !busy;
  const bubbleShadow = isDark ? {} : {
    shadowColor: C.shadow, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 1,
  };

  const renderMessage = ({ item, index }: { item: ChatMessage; index: number }) => {
    const mine = item.role === "user";
    const key = messageKey(item, index);
    const fromAdmin = !mine && !!item.fromAdmin;
    const escalated = isEscalated(item);
    const question = !mine && !fromAdmin ? precedingQuestion(chat.messages, index) : null;
    const isListingReply = !mine && !!item.listings?.length;
    const feedback = rating[index] || item.feedback;
    const disliked = item.feedback === "down";
    const showRating = !mine && !fromAdmin && !escalated && !item.sending;
    const complaint = complaints[key];
    const showComplaint = !!question && !isListingReply;
    const promptComplaint = showComplaint && item.suggestComplaint === true && !complaint;
    const time = item.timestamp ? moment(item.timestamp).format("h:mm A") : null;

    return (
      <View style={{
        flexDirection: "row", alignItems: "flex-end", gap: 8, marginHorizontal: 14, marginVertical: 7,
        justifyContent: mine ? "flex-end" : "flex-start",
      }}>
        {mine ? null : fromAdmin ? (
          <View style={{
            width: 30, height: 30, borderRadius: 15, marginBottom: 24, alignItems: "center", justifyContent: "center",
            backgroundColor: C.infoBg, borderWidth: 1, borderColor: C.infoBorder,
          }}>
            <Landmark color={C.info} size={15} />
          </View>
        ) : (
          <View style={{ marginBottom: 24 }}><BotAvatar size={30} /></View>
        )}

        <View style={{ maxWidth: "84%", flexShrink: 1, alignItems: mine ? "flex-end" : "flex-start", ...(isListingReply ? { width: "84%" as const } : {}) }}>
          <View style={{
            paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18,
            ...(mine
              ? { backgroundColor: C.primary, borderBottomRightRadius: 6 }
              : { backgroundColor: C.surface, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: fromAdmin ? C.infoBorder : C.border }),
            ...(isListingReply ? { alignSelf: "stretch" as const } : {}),
            opacity: item.sending ? 0.7 : 1,
            ...bubbleShadow,
          }}>
            {fromAdmin ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 6 }}>
                <Landmark color={C.info} size={13} />
                <Text style={{ color: C.info, fontSize: 12, fontWeight: "800" }}>
                  {item.fromAdmin === "update" ? "Updated answer from the university" : "Answer from the university"}
                </Text>
              </View>
            ) : null}
            {item.type === "voice" || item.type === "email" ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4 }}>
                {item.type === "voice"
                  ? <Mic color={mine ? C.onPrimary : C.muted} size={12} />
                  : <Mail color={mine ? C.onPrimary : C.muted} size={12} />}
                <Text style={{ color: mine ? C.onPrimary : C.muted, fontSize: 11, opacity: 0.85 }}>
                  {item.type === "voice" ? "Voice message" : "Email draft"}
                </Text>
              </View>
            ) : null}
            {mine ? (
              <Text selectable style={{ color: C.onPrimary, fontSize: 15, lineHeight: 22 }}>{item.content}</Text>
            ) : (
              <MarkdownText content={botText(item)} />
            )}
            {isListingReply ? <ChatListingCards listings={item.listings} navigation={navigation} /> : null}
            {!mine && item.answered !== false ? <SourceList sources={item.sources} /> : null}
            {escalated ? (
              <Note C={C} text="I couldn't answer this, so it has gone to the university admin. Their answer will appear here in this chat." />
            ) : disliked ? (
              <Note C={C} text="Thanks. Your question has gone to the university admin; their answer will appear here in this chat." />
            ) : null}
            {promptComplaint ? (
              <View style={{
                marginTop: 10, padding: 10, borderRadius: radius.control, gap: 8,
                backgroundColor: C.surfaceMuted, borderWidth: 1, borderColor: C.border,
              }}>
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                  <Flag color={C.navActiveText} size={14} />
                  <Text style={{ color: C.text, fontSize: 13, flex: 1 }}>Is this a complaint? Register it with the department.</Text>
                </View>
                <Pressable onPress={() => setComplaintFor({ key, question })}
                  accessibilityRole="button" accessibilityLabel="Register a complaint"
                  style={({ pressed }) => ({
                    alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.control,
                    backgroundColor: pressed ? C.primaryHover : C.primary,
                  })}>
                  <Text style={{ color: C.onPrimary, fontSize: 13, fontWeight: "700" }}>Register a complaint</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {/* Who / when, and actions on replies */}
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 2, marginTop: 3, paddingHorizontal: 2 }}>
            <Text style={{ color: C.muted, fontSize: 11, marginRight: 4 }}>
              {mine ? "You" : fromAdmin ? "University admin" : "UniAssist"}{time ? ` · ${time}` : ""}
            </Text>
            {showRating ? (
              <>
                <RateButton icon={ThumbsUp} label="Helpful" on={feedback === "up"} onColor={C.navActiveText} onBg={C.navActiveBg}
                  disabled={!!rating[index] || disliked || feedback === "up"} onPress={() => rate(index, "up")} C={C} />
                <RateButton icon={ThumbsDown} label="Not helpful: send to the university admin" on={feedback === "down"}
                  onColor={C.info} onBg={C.infoBg}
                  disabled={!!rating[index] || disliked} onPress={() => rate(index, "down")} C={C} />
              </>
            ) : null}
            {showComplaint && !promptComplaint ? (
              complaint?.status === "filed" ? (
                <Pressable onPress={openMyIssues} hitSlop={6} accessibilityRole="button"
                  style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6 }}>
                  <Check color={C.success} size={13} />
                  <Text style={{ color: C.success, fontSize: 11.5, fontWeight: "700" }}>Complaint registered</Text>
                </Pressable>
              ) : complaint ? (
                <Pressable hitSlop={6} accessibilityRole="button"
                  onPress={() => complaint.issueId ? navigation.navigate("IssueDetail", { id: complaint.issueId }) : openMyIssues()}
                  style={{ paddingHorizontal: 6, flexShrink: 1 }}>
                  <Text style={{ color: C.warning, fontSize: 11.5 }}>
                    {complaint.message} <Text style={{ color: C.link, fontWeight: "700" }}>View issue</Text>
                  </Text>
                </Pressable>
              ) : (
                <Pressable onPress={() => setComplaintFor({ key, question })} hitSlop={6}
                  accessibilityRole="button" accessibilityLabel="Register a complaint"
                  style={({ pressed }) => ({
                    flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, height: 28, borderRadius: 8,
                    backgroundColor: pressed ? C.navHover : "transparent",
                  })}>
                  <Flag color={C.label} size={13} />
                  <Text style={{ color: C.label, fontSize: 11.5, fontWeight: "600" }}>Register a complaint</Text>
                </Pressable>
              )
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
      style={{ flex: 1, backgroundColor: C.bg }}
    >
      <FlatList
        ref={listRef}
        data={chat.messages}
        keyExtractor={messageKey}
        extraData={listExtra}
        onContentSizeChange={() => { if (chat.messages.length) listRef.current?.scrollToEnd({ animated: true }); }}
        renderItem={renderMessage}
        ListEmptyComponent={
          <View style={{ paddingHorizontal: 18, paddingTop: 28, alignItems: "center" }}>
            <BotAvatar size={56} />
            <Text style={{ color: C.heading, fontSize: 22, fontWeight: "800", marginTop: 14, textAlign: "center" }}>
              {firstName ? `Hi ${firstName}, how can I help?` : "How can I help?"}
            </Text>
            <Text style={{ color: C.muted, fontSize: 14, textAlign: "center", marginTop: 6, lineHeight: 20, maxWidth: 330 }}>
              Ask about admissions, fees, exams and campus life, or find jobs and scholarships that fit you. You can also use your voice.
            </Text>
            <View style={{ alignSelf: "stretch", gap: 10, marginTop: 22 }}>
              {SUGGESTIONS.map(({ text: s, icon: Icon }) => (
                <Pressable key={s} onPress={() => onSend(s)} disabled={pending}
                  accessibilityRole="button" accessibilityLabel={s}
                  style={({ pressed }) => ({
                    flexDirection: "row", alignItems: "center", gap: 12, padding: 12,
                    borderRadius: radius.card, borderWidth: 1, borderColor: C.border,
                    backgroundColor: pressed ? C.navHover : C.surface,
                  })}>
                  <View style={{
                    width: 34, height: 34, borderRadius: 10, backgroundColor: C.iconBox,
                    alignItems: "center", justifyContent: "center",
                  }}>
                    <Icon color={C.navActiveText} size={17} />
                  </View>
                  <Text style={{ color: C.text, fontSize: 14, fontWeight: "600", flex: 1 }}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        ListFooterComponent={pendingSince ? <TypingIndicator startedAt={pendingSince} /> : null}
        contentContainerStyle={{ paddingVertical: 10 }}
      />

      {/* Composer: one rounded field with the mic and send buttons inside. */}
      <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8 + insets.bottom, backgroundColor: C.bg }}>
        {recState === "recording" ? (
          <>
            <View style={{
              flexDirection: "row", alignItems: "center", gap: 10, padding: 6, paddingLeft: 14,
              borderRadius: 28, borderWidth: 1, borderColor: C.dangerBorder, backgroundColor: C.surface,
            }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.danger }} />
              <Text style={{ color: C.heading, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                0:{String(seconds).padStart(2, "0")}
              </Text>
              <Text style={{ color: C.muted, fontSize: 12.5, flex: 1 }} numberOfLines={1}>Recording… (up to 30 s)</Text>
              <Pressable onPress={() => stopRec(false)} accessibilityRole="button" accessibilityLabel="Cancel recording"
                style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }}>
                <X color={C.label} size={19} />
              </Pressable>
              <Pressable onPress={() => stopRec(true)} accessibilityRole="button" accessibilityLabel="Stop and transcribe"
                style={{ height: 40, paddingHorizontal: 16, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.primary }}>
                <Text style={{ color: C.onPrimary, fontWeight: "800", fontSize: 13 }}>Done</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 8 }}>
              <Text style={{ color: C.muted, fontSize: 11.5 }}>Spoken language</Text>
              <View accessibilityRole="radiogroup" style={{ flexDirection: "row", padding: 2, borderRadius: 14, backgroundColor: C.navHover }}>
                {VOICE_LANGUAGES.map(([value, label]) => {
                  const on = voiceLanguage === value;
                  return (
                    <Pressable key={value} onPress={() => chooseVoiceLanguage(value)}
                      accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`Spoken language: ${label}`}
                      hitSlop={6}
                      style={{ height: 26, paddingHorizontal: 11, borderRadius: 12, justifyContent: "center", backgroundColor: on ? C.surface : "transparent" }}>
                      <Text style={{ color: on ? C.heading : C.muted, fontSize: 11.5, fontWeight: "700" }}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </>
        ) : (
          <View style={{
            flexDirection: "row", alignItems: "flex-end", gap: 4, padding: 5, paddingLeft: 16,
            borderRadius: 26, borderWidth: 1, borderColor: focused ? C.primary : C.border, backgroundColor: C.surface,
            ...(isDark ? {} : { shadowColor: C.shadow, shadowOpacity: 0.1, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3 }),
          }}>
            <TextInput
              value={text} onChangeText={setText} multiline maxLength={MAX_PROMPT_CHARS}
              editable={recState !== "transcribing"}
              onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
              accessibilityLabel="Message"
              placeholder={recState === "transcribing" ? "Transcribing…" : "Ask anything, or use the mic…"}
              placeholderTextColor={C.placeholder}
              style={{ flex: 1, color: C.text, fontSize: 15, maxHeight: 120, paddingTop: 10, paddingBottom: 10 }}
            />
            <Pressable onPress={startRec} disabled={busy || pending}
              accessibilityRole="button" accessibilityLabel="Record a voice message"
              style={({ pressed }) => ({
                width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
                backgroundColor: pressed ? C.navHover : "transparent", opacity: busy || pending ? 0.5 : 1,
              })}>
              {recState === "transcribing" ? <ActivityIndicator size="small" color={C.label} /> : <Mic color={C.label} size={20} />}
            </Pressable>
            <Pressable onPress={() => onSend()} disabled={!canSend}
              accessibilityRole="button" accessibilityLabel="Send message"
              accessibilityState={{ disabled: !canSend }}
              style={({ pressed }) => ({
                width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
                backgroundColor: canSend ? (pressed ? C.primaryHover : C.primary) : C.disabledBg,
              })}>
              {pending ? <ActivityIndicator size="small" color={C.disabledText} />
                : <ArrowUp color={canSend ? C.onPrimary : C.disabledText} size={20} strokeWidth={2.4} />}
            </Pressable>
          </View>
        )}
        <Text style={{ color: C.muted, fontSize: 11, textAlign: "center", marginTop: 6 }} accessibilityLiveRegion="polite">
          {recState === "transcribing"
            ? `Transcribing your voice…${transcribeStart ? ` ${transcribeSeconds} s` : ""}`
            : "UniAssist can make mistakes. Check important details with the university."}
        </Text>
      </View>
      <ComplaintSheet visible={!!complaintFor} chatId={chatId} question={complaintFor?.question ?? null}
        onClose={() => setComplaintFor(null)} onDone={onComplaintDone} />
    </KeyboardAvoidingView>
  );
}
