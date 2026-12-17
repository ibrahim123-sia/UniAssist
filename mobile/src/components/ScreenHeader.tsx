import React from "react";
import { View, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";
import { NotificationBell } from "./NotificationBell";

// Top of every tab screen, like the web's PageHeader: the page icon in a
// solid brand square, the title and one line saying what the page is for.
// The notification bell sits on the right unless `bell` is false.
export const ScreenHeader: React.FC<{
  icon: LucideIcon; title: string; subtitle?: string; right?: React.ReactNode; bell?: boolean;
}> = ({ icon: Icon, title, subtitle, right, bell = true }) => {
  const { C, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{
      paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 12,
      flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.bg,
    }}>
      <View style={{
        width: 42, height: 42, borderRadius: radius.control, backgroundColor: C.primary,
        alignItems: "center", justifyContent: "center",
        ...(isDark ? {} : {
          shadowColor: C.primary, shadowOpacity: 0.3, shadowRadius: 10,
          shadowOffset: { width: 0, height: 5 }, elevation: 4,
        }),
      }}>
        <Icon color={C.onPrimary} size={21} />
      </View>
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={{ color: C.heading, fontSize: 21, fontWeight: "800" }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: C.muted, fontSize: 12.5, marginTop: 1 }} numberOfLines={2}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
      {bell ? <NotificationBell /> : null}
    </View>
  );
};
