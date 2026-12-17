import React from "react";
import { Pressable, Text } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";

export const FilterChip: React.FC<{
  label: string; active?: boolean; onPress?: () => void; icon?: LucideIcon;
}> = ({ label, active, onPress, icon: Icon }) => {
  const { C, isDark } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 5,
        paddingHorizontal: 14, paddingVertical: 7,
        borderRadius: radius.pill, marginRight: 6, marginBottom: 6,
        // Pills: white in light mode, transparent in dark; active = primary.
        backgroundColor: active ? C.primary : pressed ? C.navHover : isDark ? "transparent" : C.surface,
        borderColor: active ? C.primary : C.borderStrong, borderWidth: 1,
      })}
    >
      {Icon ? <Icon color={active ? C.onPrimary : C.label} size={13} /> : null}
      <Text style={{ color: active ? C.onPrimary : C.pill, fontSize: 13, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
};
