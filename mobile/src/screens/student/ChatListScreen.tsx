import React, { useCallback, useRef, useState } from "react";
import {
  View, Text, FlatList, Pressable, RefreshControl, Alert, Modal, TextInput,
} from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { useFocusEffect } from "@react-navigation/native";
import moment from "moment";
import { MessagesSquare, MessageSquare, Plus, MoreHorizontal } from "lucide-react-native";
import { useTheme } from "../../hooks/useTheme";
import {
  fetchChats, createChat, deleteChat, renameChat, type Chat,
} from "../../redux/slices/chatSlice";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { ScreenHeader } from "../../components/ScreenHeader";
import { radius, cardShadow } from "../../theme/palette";
import type { AppDispatch, RootState } from "../../redux/store";

export default function ChatListScreen({ navigation }: any) {
  const { C, isDark } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const { chats, loading, error } = useSelector((s: RootState) => s.chat);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [renaming, setRenaming] = useState<Chat | null>(null);
  const [newName, setNewName] = useState("");
  const [savingName, setSavingName] = useState(false);
  // Only a pull shows the refresh spinner, not the refetch on focus.
  const [refreshing, setRefreshing] = useState(false);

  // Refetch on focus so names the server assigned while chatting show up.
  useFocusEffect(useCallback(() => { dispatch(fetchChats()); }, [dispatch]));

  const onRefresh = async () => {
    setRefreshing(true);
    await dispatch(fetchChats());
    setRefreshing(false);
  };

  const onNewChat = async () => {
    // A double tap must not create two chats.
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    const r = await dispatch(createChat());
    creatingRef.current = false;
    setCreating(false);
    if (createChat.fulfilled.match(r)) navigation.navigate("Chat", { id: r.payload._id });
    else Alert.alert("Failed", (r.payload as string) || "Couldn't start a new chat.");
  };

  const onLongPress = (chat: Chat) =>
    Alert.alert(chat.name || "Chat", undefined, [
      { text: "Rename", onPress: () => { setNewName(chat.name || ""); setRenaming(chat); } },
      { text: "Delete", style: "destructive", onPress: () => confirmDelete(chat) },
      { text: "Cancel", style: "cancel" },
    ]);

  const confirmDelete = (chat: Chat) =>
    Alert.alert("Delete this chat?", `"${chat.name || "New Chat"}" and its messages will be deleted.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          const r = await dispatch(deleteChat(chat._id));
          if (deleteChat.rejected.match(r)) Alert.alert("Failed", r.payload as string);
        },
      },
    ]);

  const submitRename = async () => {
    const name = newName.trim();
    if (!renaming || !name || savingName) return;
    setSavingName(true);
    const r = await dispatch(renameChat({ id: renaming._id, name }));
    setSavingName(false);
    if (renameChat.rejected.match(r)) Alert.alert("Failed", r.payload as string);
    setRenaming(null);
  };

  const newChatButton = (
    <Button title="New chat" onPress={onNewChat} loading={creating} loadingTitle="Starting…"
      icon={<Plus color={C.onPrimary} size={18} />} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader icon={MessagesSquare} title="Chats" subtitle="Ask UniAssist about admissions, fees, jobs and more." />

      <FlatList
        data={chats}
        keyExtractor={(c) => c._id}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 16 }}>
            {newChatButton}
            {error && chats.length === 0 ? (
              <Text style={{ color: C.danger, marginTop: 12 }}>{error}. Pull down to retry.</Text>
            ) : null}
            {chats.length ? (
              <Text style={{ color: C.muted, fontSize: 11.5, fontWeight: "800", letterSpacing: 0.8, marginTop: 20, marginBottom: 8 }}>
                RECENT
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => {
          const last = item.messages?.[item.messages.length - 1];
          const first = index === 0;
          const lastRow = index === chats.length - 1;
          return (
            <Pressable
              onPress={() => navigation.navigate("Chat", { id: item._id })}
              onLongPress={() => onLongPress(item)}
              accessibilityRole="button"
              accessibilityLabel={item.name || "New chat"}
              accessibilityHint="Long-press for rename and delete"
              style={({ pressed }) => ({
                marginHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12,
                paddingVertical: 12, paddingLeft: 14, paddingRight: 6,
                backgroundColor: pressed ? C.rowHover : C.surface,
                borderColor: C.border, borderLeftWidth: 1, borderRightWidth: 1,
                borderTopWidth: first ? 1 : 0, borderBottomWidth: 1,
                borderTopLeftRadius: first ? radius.card : 0, borderTopRightRadius: first ? radius.card : 0,
                borderBottomLeftRadius: lastRow ? radius.card : 0, borderBottomRightRadius: lastRow ? radius.card : 0,
                ...(lastRow ? cardShadow(isDark) : {}),
              })}
            >
              <View style={{
                width: 38, height: 38, borderRadius: radius.control, backgroundColor: C.iconBox,
                alignItems: "center", justifyContent: "center",
              }}>
                <MessageSquare color={C.navActiveText} size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: C.heading, fontWeight: "700", fontSize: 14.5, flex: 1 }} numberOfLines={1}>
                    {item.name || "New chat"}
                  </Text>
                  <Text style={{ color: C.muted, fontSize: 11 }}>{moment(item.updatedAt).fromNow(true)}</Text>
                </View>
                <Text style={{ color: C.muted, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>
                  {last ? `${last.role === "user" ? "You: " : ""}${last.content}` : "No messages yet"}
                </Text>
              </View>
              <Pressable onPress={() => onLongPress(item)} hitSlop={6}
                accessibilityRole="button" accessibilityLabel={`More for ${item.name || "this chat"}`}
                style={({ pressed }) => ({
                  width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center",
                  backgroundColor: pressed ? C.navHover : "transparent",
                })}>
                <MoreHorizontal color={C.muted} size={18} />
              </Pressable>
            </Pressable>
          );
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} tintColor={C.primary} />}
        ListEmptyComponent={
          loading || error ? null : (
            <EmptyState icon={MessagesSquare}
              title="No chats yet" description="Start a new chat and ask about admissions, fees, deadlines or jobs." />
          )
        }
        contentContainerStyle={{ paddingBottom: 24 }}
      />

      <Modal visible={!!renaming} transparent animationType="fade" onRequestClose={() => setRenaming(null)}>
        <View style={{ flex: 1, backgroundColor: C.overlay, justifyContent: "center", padding: 24 }}>
          <View style={{ backgroundColor: C.surface, borderRadius: radius.panel, padding: 20, borderWidth: 1, borderColor: C.border }}>
            <Text style={{ color: C.heading, fontWeight: "800", fontSize: 16, marginBottom: 12 }}>Rename chat</Text>
            <TextInput value={newName} onChangeText={setNewName} maxLength={100} autoFocus
              placeholderTextColor={C.placeholder} placeholder="Chat name"
              style={{
                backgroundColor: C.inputBg, color: C.text, borderColor: C.inputBorder, borderWidth: 1,
                borderRadius: radius.control, padding: 12, marginBottom: 14,
              }} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button title="Cancel" variant="ghost" onPress={() => setRenaming(null)} style={{ flex: 1 }} />
              <Button title="Save" onPress={submitRename} loading={savingName} loadingTitle="Saving…"
                disabled={!newName.trim()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
