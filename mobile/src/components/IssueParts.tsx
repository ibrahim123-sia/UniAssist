import React, { useState } from "react";
import { View, Text, Pressable, Alert, ActivityIndicator } from "react-native";
import moment from "moment";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Paperclip, Star } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { fileUrl, getAuthToken } from "../api/client";
import { Card } from "./Card";
import { statusTone } from "./IssueCard";
import { Avatar } from "./Avatar";

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const { C } = useTheme();
  const st = statusTone(status, C);
  return (
    <View style={{
      alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
      backgroundColor: st.bg, borderWidth: 1, borderColor: st.border,
    }}>
      <Text style={{ color: st.text, fontSize: 12, fontWeight: "700" }}>{status}</Text>
    </View>
  );
};

// Attachments are served by the Node server at SERVER_URL + attachment.url,
// but only with the sign-in token, which a browser link can't carry. So the
// file is downloaded with it into the cache and handed to the system viewer
// (share sheet: open in a PDF / image viewer, save, ...).
// The viewer app may still be reading the file after the share sheet closes,
// so the previous attachment is removed when the next one is opened instead.
let lastAttachment: string | null = null;

const openAttachment = async (a: any) => {
  const url = fileUrl(a.url);
  if (!url) return;
  if (lastAttachment) {
    await FileSystem.deleteAsync(lastAttachment, { idempotent: true }).catch(() => {});
    lastAttachment = null;
  }
  if (!(await Sharing.isAvailableAsync())) {
    Alert.alert("Can't open files here", "Open this issue on the website to view the attachment.");
    return;
  }
  const name = /^[\w.-]{1,100}$/.test(a.filename || "") ? a.filename : `attachment-${Date.now()}`;
  const target = `${FileSystem.cacheDirectory}${name}`;
  const token = getAuthToken();
  const res = await FileSystem.downloadAsync(url, target, { headers: token ? { Authorization: token } : {} });
  if (res.status !== 200) {
    FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
    throw new Error(res.status === 403 ? "You don't have access to this file." : "Couldn't download the file.");
  }
  lastAttachment = target;
  await Sharing.shareAsync(res.uri, {
    mimeType: a.mimeType,
    dialogTitle: a.originalName || "Attachment",
    UTI: a.mimeType === "application/pdf" ? "com.adobe.pdf" : "public.image",
  });
};

export const Attachments: React.FC<{ items?: any[] }> = ({ items }) => {
  const { C } = useTheme();
  const [opening, setOpening] = useState<number | null>(null);
  if (!items?.length) return null;
  return (
    <View style={{ marginTop: 12, gap: 6 }}>
      {items.map((a, i) => (
        <Pressable
          key={a.url || i}
          disabled={opening !== null}
          onPress={() => {
            setOpening(i);
            openAttachment(a)
              .catch((e) => Alert.alert("Couldn't open the file", e?.message))
              .finally(() => setOpening(null));
          }}
          accessibilityRole="button"
          accessibilityLabel={`Open ${a.originalName || "attachment"}`}
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          {opening === i ? <ActivityIndicator size="small" color={C.link} /> : <Paperclip color={C.link} size={13} />}
          <Text style={{ color: C.link, fontSize: 12, flex: 1 }} numberOfLines={1}>
            {a.originalName || a.filename}
            {a.size ? <Text style={{ color: C.muted }}> ({Math.round(a.size / 1024)} KB)</Text> : null}
          </Text>
        </Pressable>
      ))}
    </View>
  );
};

// The conversation on an issue: staff replies get a green edge and a "Staff"
// tag (as on the web), the student's own follow-ups stay plain.
export const ReplyList: React.FC<{ replies?: any[]; emptyText: string }> = ({ replies, emptyText }) => {
  const { C } = useTheme();
  if (!replies?.length) return <Text style={{ color: C.muted }}>{emptyText}</Text>;
  return (
    <>
      {replies.map((r, i) => {
        // A reply from the department (vs the student's own follow-up).
        const fromDept = !!r.authorRole && r.authorRole !== "student";
        return (
          <Card key={r._id || i} style={{ marginBottom: 10, padding: 14, borderColor: fromDept ? C.primary : C.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Avatar name={r.authorName} size={30} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ color: C.heading, fontWeight: "700", fontSize: 13.5, flexShrink: 1 }} numberOfLines={1}>{r.authorName}</Text>
                  {fromDept ? (
                    <View style={{ paddingHorizontal: 7, paddingVertical: 1, borderRadius: 999, backgroundColor: C.navActiveBg }}>
                      <Text style={{ color: C.navActiveText, fontSize: 10, fontWeight: "800" }}>Staff</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ color: C.muted, fontSize: 11.5 }}>{moment(r.createdAt).fromNow()}</Text>
              </View>
            </View>
            <Text selectable style={{ color: C.text, marginTop: 10, fontSize: 14, lineHeight: 20 }}>{r.message}</Text>
          </Card>
        );
      })}
    </>
  );
};

// 1-5 stars; read-only without onChange.
export const StarRating: React.FC<{ value: number; onChange?: (v: number) => void; size?: number }> = ({
  value, onChange, size = 18,
}) => {
  const { C } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: onChange ? 6 : 2 }}
      accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= value;
        const star = <Star size={size} color={on ? C.warning : C.muted} fill={on ? C.warning : "transparent"} />;
        return onChange ? (
          <Pressable key={n} onPress={() => onChange(n)} hitSlop={4}
            accessibilityRole="button" accessibilityLabel={`${n} star${n === 1 ? "" : "s"}`}>
            {star}
          </Pressable>
        ) : <View key={n}>{star}</View>;
      })}
    </View>
  );
};

// The student's rating/comment on a Resolved/Closed issue.
export const FeedbackView: React.FC<{ feedback?: any; title?: string }> = ({ feedback, title = "Your feedback" }) => {
  const { C } = useTheme();
  if (!feedback?.rating) return null;
  return (
    <Card style={{ marginTop: 12 }}>
      <Text style={{ color: C.heading, fontWeight: "700", marginBottom: 6 }}>{title}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <StarRating value={feedback.rating} size={16} />
        <Text style={{ color: C.muted, fontSize: 12 }}>
          {feedback.rating}/5{feedback.submittedAt ? ` · ${moment(feedback.submittedAt).fromNow()}` : ""}
        </Text>
      </View>
      {feedback.comment ? (
        <Text selectable style={{ color: C.text, marginTop: 8 }}>{feedback.comment}</Text>
      ) : null}
    </Card>
  );
};
