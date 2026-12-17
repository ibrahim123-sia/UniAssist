import React from "react";
import { View, Text } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";

// Centered "nothing here" message: the icon in a soft circle, a title, one
// line of help and an optional action below.
export const EmptyState: React.FC<{
  icon?: LucideIcon; title: string; description?: string; action?: React.ReactNode;
}> = ({ icon: Icon, title, description, action }) => {
  const { C } = useTheme();
  return (
    <View style={{ alignItems: "center", paddingHorizontal: 28, paddingVertical: 36 }}>
      {Icon ? (
        <View style={{
          width: 64, height: 64, borderRadius: 32, backgroundColor: C.iconBox,
          alignItems: "center", justifyContent: "center", marginBottom: 12,
        }}>
          <Icon color={C.navActiveText} size={28} />
        </View>
      ) : null}
      <Text style={{ fontWeight: "800", fontSize: 16, color: C.heading, textAlign: "center" }}>{title}</Text>
      {description ? (
        <Text style={{ color: C.muted, fontSize: 13, marginTop: 6, textAlign: "center", lineHeight: 19 }}>
          {description}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: 16 }}>{action}</View> : null}
    </View>
  );
};
