import React, { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Animated, AccessibilityInfo } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";

export interface SegmentOption<T extends string> { value: T; label: string; icon?: LucideIcon }

// Equal-width tabs in one rounded track. The green highlight slides to the
// chosen one (instant when the system asks for reduced motion).
export function Segmented<T extends string>({
  options, value, onChange, accessibilityLabel,
}: { options: SegmentOption<T>[]; value: T; onChange: (v: T) => void; accessibilityLabel?: string }) {
  const { C, isDark } = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useRef(new Animated.Value(0)).current;
  const pad = 4;
  const itemW = width ? (width - pad * 2) / options.length : 0;

  useEffect(() => {
    if (!itemW) return;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) x.setValue(index * itemW);
      else Animated.spring(x, { toValue: index * itemW, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
    }).catch(() => x.setValue(index * itemW));
    return () => { cancelled = true; };
  }, [index, itemW, x]);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        flexDirection: "row", padding: pad, borderRadius: radius.control + 2,
        backgroundColor: isDark ? C.surface : C.surface, borderWidth: 1, borderColor: C.border,
      }}
    >
      {itemW ? (
        <Animated.View style={{
          position: "absolute", top: pad, bottom: pad, left: pad, width: itemW,
          borderRadius: radius.control - 1, backgroundColor: C.primary,
          transform: [{ translateX: x }],
          ...(isDark ? {} : { shadowColor: C.primary, shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 }),
        }} />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)}
            accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ flex: 1, height: 38, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
            {Icon ? <Icon color={on ? C.onPrimary : C.muted} size={15} /> : null}
            <Text numberOfLines={1} style={{ color: on ? C.onPrimary : C.label, fontSize: 13.5, fontWeight: on ? "700" : "600" }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
