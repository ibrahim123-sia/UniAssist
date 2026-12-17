import React from "react";
import { View, Text, Pressable } from "react-native";
import { useSelector } from "react-redux";
import { Bell } from "lucide-react-native";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "../hooks/useTheme";
import type { RootState } from "../redux/store";

// Round bell in the screen header. The count is polled once app-wide by
// useNotificationPolling.
export const NotificationBell: React.FC = () => {
  const { C } = useTheme();
  const navigation = useNavigation<any>();
  const unread = useSelector((s: RootState) => s.notification.unreadCount);

  return (
    <Pressable onPress={() => navigation.navigate("Notifications")}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      style={({ pressed }) => ({
        width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
        backgroundColor: pressed ? C.navHover : C.surface, borderWidth: 1, borderColor: C.border,
      })}>
      <Bell color={C.label} size={19} strokeWidth={2} />
      {unread > 0 && (
        <View style={{
          position: "absolute", right: -3, top: -3, minWidth: 18, height: 18,
          paddingHorizontal: 4, borderRadius: 9, backgroundColor: C.danger,
          borderWidth: 2, borderColor: C.bg,
          alignItems: "center", justifyContent: "center",
        }}>
          <Text style={{ color: "#FFFFFF", fontSize: 9.5, fontWeight: "800" }}>
            {unread > 9 ? "9+" : unread}
          </Text>
        </View>
      )}
    </Pressable>
  );
};
