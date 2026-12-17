import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, RefreshControl, Pressable } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import moment from "moment";
import { Bell, CheckCheck, AlertCircle, MessagesSquare, Briefcase, ClipboardList } from "lucide-react-native";
import { radius } from "../../theme/palette";
import { useTheme } from "../../hooks/useTheme";
import { EmptyState } from "../../components/EmptyState";
import { toast } from "../../utils/toast";
import { openListingById } from "../../components/ListingParts";
import {
  fetchNotifications, fetchUnreadCount, markRead, markAllRead,
} from "../../redux/slices/notificationSlice";
import type { AppDispatch, RootState } from "../../redux/store";

export default function NotificationsScreen({ navigation }: any) {
  const { C } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const { items, unreadCount, loading, error } = useSelector((s: RootState) => s.notification);
  // Only a pull shows the refresh spinner, not the initial/background load.
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => Promise.all([
    dispatch(fetchNotifications()),
    dispatch(fetchUnreadCount()),
  ]), [dispatch]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const open = async (n: any) => {
    if (!n.isRead) {
      dispatch(markRead(n._id)).then((r) => {
        if (markRead.rejected.match(r)) toast("Couldn't mark the notification as read.");
      });
    }
    // An admin answered one of the student's chatbot questions: the answer
    // was added to that chat (link "/chat?chat=<id>").
    if (n.type === "question_answered") {
      const chatId = (String(n.link || "").match(/[?&]chat=([a-f0-9]{24})(?:&|$)/i) || [])[1];
      if (chatId) navigation.navigate("Chat", { id: chatId });
      else navigation.navigate("StudentTabs", { screen: "Chats" });
      return;
    }
    if (n.issueId) {
      navigation.navigate("IssueDetail", { id: n.issueId });
      return;
    }
    // Listing alerts carry the web page's link instead: "/jobs?id=<id>"
    // (deadline, new match, interview reminder with "&assistant=interview")
    // or "/applications" (follow-up reminder).
    const link = typeof n.link === "string" ? n.link : "";
    if (link.split("?")[0] === "/applications") {
      navigation.navigate("MyApplications");
      return;
    }
    const id = (link.match(/[?&]id=([a-f0-9]{24})(?:&|$)/i) || [])[1];
    if (!id) return;
    const listing = await openListingById(navigation, id);
    // "&assistant=interview|prepare" (interview tomorrow): open the Career
    // Assistant in that mode over the listing, as the web does.
    const mode = (link.match(/[?&]assistant=(interview|prepare)(?:&|$)/) || [])[1];
    if (listing && mode) {
      navigation.navigate("CareerAssistant", {
        tab: listing.kind, listing: { id: listing._id, title: listing.title }, mode, at: Date.now(),
      });
    }
  };

  const onMarkAll = async () => {
    const r = await dispatch(markAllRead());
    if (markAllRead.rejected.match(r)) toast("Couldn't mark notifications as read. Try again.");
  };

  // An icon for what the notification is about.
  const iconFor = (n: any) =>
    n.type === "question_answered" ? MessagesSquare
      : n.issueId ? AlertCircle
      : String(n.link || "").startsWith("/applications") ? ClipboardList
      : String(n.link || "").includes("id=") ? Briefcase
      : Bell;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: C.muted, fontSize: 12.5 }}>
          {unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"}
        </Text>
        {unreadCount > 0 && (
          <Pressable onPress={onMarkAll} accessibilityRole="button" hitSlop={6}
            style={({ pressed }) => ({
              flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6,
              borderRadius: radius.pill, backgroundColor: pressed ? C.navHover : C.navActiveBg,
            })}>
            <CheckCheck color={C.navActiveText} size={14} />
            <Text style={{ color: C.navActiveText, fontSize: 12.5, fontWeight: "700" }}>Mark all read</Text>
          </Pressable>
        )}
      </View>
      {error && items.length === 0 ? (
        <Text style={{ color: C.danger, marginHorizontal: 16 }}>{error}. Pull down to retry.</Text>
      ) : null}
      <FlatList
        data={items}
        keyExtractor={(n: any) => n._id}
        renderItem={({ item, index }) => {
          const Icon = iconFor(item);
          const first = index === 0;
          const last = index === items.length - 1;
          return (
            <Pressable onPress={() => open(item)} accessibilityRole="button"
              accessibilityLabel={`${item.isRead ? "" : "Unread: "}${item.message}`}
              style={({ pressed }) => ({
                marginHorizontal: 16, flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14,
                backgroundColor: pressed ? C.rowHover : item.isRead ? C.surface : C.navActiveBg,
                borderColor: C.border, borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderTopWidth: first ? 1 : 0,
                borderTopLeftRadius: first ? radius.card : 0, borderTopRightRadius: first ? radius.card : 0,
                borderBottomLeftRadius: last ? radius.card : 0, borderBottomRightRadius: last ? radius.card : 0,
              })}>
              <View style={{
                width: 36, height: 36, borderRadius: radius.control, alignItems: "center", justifyContent: "center",
                backgroundColor: item.isRead ? C.surfaceMuted : C.surface,
              }}>
                <Icon color={item.isRead ? C.muted : C.navActiveText} size={17} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontSize: 14, lineHeight: 19, fontWeight: item.isRead ? "500" : "700" }}>
                  {item.message}
                </Text>
                <Text style={{ color: C.muted, fontSize: 11.5, marginTop: 4 }}>{moment(item.createdAt).fromNow()}</Text>
              </View>
              {!item.isRead ? <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: C.primary }} /> : null}
            </Pressable>
          );
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} tintColor={C.primary} />}
        ListEmptyComponent={
          loading ? null : (
            <EmptyState icon={Bell}
              title="No notifications yet"
              description="Issue updates, replies and answers from the university will show up here." />
          )
        }
        contentContainerStyle={{ paddingBottom: 30 }}
      />
    </View>
  );
}
