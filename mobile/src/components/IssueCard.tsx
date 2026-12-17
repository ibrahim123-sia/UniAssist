import React from "react";
import { Pressable, View, Text } from "react-native";
import moment from "moment";
import { Building2, Clock, MessageCircle, UserCheck } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius, tone, cardShadow, type Palette, type Tone } from "../theme/palette";

// Same mapping as the web: Pending = warning, In Progress = info,
// Resolved/Closed = success, Rejected = danger.
const STATUS_TONE: Record<string, Tone> = {
  Pending: "warning",
  "In Progress": "info",
  Resolved: "success",
  Closed: "success",
  Rejected: "danger",
};

export const statusTone = (status: string, C: Palette) => tone(C, STATUS_TONE[status] || "neutral");

const Meta = ({ icon: Icon, text, C }: { icon: any; text: string; C: Palette }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
    <Icon color={C.muted} size={12} />
    <Text style={{ color: C.muted, fontSize: 11.5 }} numberOfLines={1}>{text}</Text>
  </View>
);

export const IssueCard: React.FC<{ issue: any; onPress?: () => void }> = ({ issue, onPress }) => {
  const { C, isDark } = useTheme();
  const st = statusTone(issue.status, C);
  const replies = issue.replies?.length || 0;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${issue.title}, ${issue.status}`}
      style={({ pressed }) => ({
        backgroundColor: pressed ? C.rowHover : C.surface,
        borderColor: C.border, borderWidth: 1, borderRadius: radius.card,
        padding: 14, marginBottom: 10,
        ...cardShadow(isDark),
      })}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <Text style={{ color: C.heading, fontWeight: "800", fontSize: 15, flex: 1 }} numberOfLines={2}>
          {issue.title}
        </Text>
        <View style={{
          paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999,
          backgroundColor: st.bg, borderWidth: 1, borderColor: st.border,
        }}>
          <Text style={{ color: st.text, fontSize: 10.5, fontWeight: "800" }}>{issue.status}</Text>
        </View>
      </View>
      {issue.description ? (
        <Text style={{ color: C.muted, fontSize: 13, marginTop: 6, lineHeight: 18 }} numberOfLines={2}>
          {issue.description}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 10 }}>
        {issue.department?.code ? <Meta icon={Building2} text={issue.department.code} C={C} /> : null}
        <Meta icon={Clock} text={moment(issue.updatedAt || issue.createdAt).fromNow()} C={C} />
        {replies ? <Meta icon={MessageCircle} text={`${replies} repl${replies === 1 ? "y" : "ies"}`} C={C} /> : null}
        {issue.assignedTo?.name ? <Meta icon={UserCheck} text={issue.assignedTo.name} C={C} /> : null}
      </View>
    </Pressable>
  );
};
