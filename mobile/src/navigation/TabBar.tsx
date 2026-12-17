import React, { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Animated, Keyboard, Platform, AccessibilityInfo } from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { TAB_BAR_HEIGHT, tabBarBottom } from "./tabOptions";

const PAD = 8;
const PILL_W = 54;
const PILL_H = 32;

// Floating tab bar. The current tab's icon sits on a solid green capsule
// that slides between tabs, like the highlight in the web sidebar.
export const TabBar: React.FC<BottomTabBarProps & { icons: Record<string, LucideIcon> }> = ({
  state, descriptors, navigation, icons,
}) => {
  const { C, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const [keyboard, setKeyboard] = useState(false);
  const x = useRef(new Animated.Value(0)).current;
  const itemW = width ? (width - PAD * 2) / state.routes.length : 0;

  // Android pushes the bar up with the keyboard; hide it while typing.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (!itemW) return;
    const to = PAD + state.index * itemW + (itemW - PILL_W) / 2;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) x.setValue(to);
      else Animated.spring(x, { toValue: to, useNativeDriver: true, speed: 16, bounciness: 5 }).start();
    }).catch(() => x.setValue(to));
    return () => { cancelled = true; };
  }, [state.index, itemW, x]);

  if (keyboard) return null;

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        position: "absolute", left: 12, right: 12, bottom: tabBarBottom(insets), height: TAB_BAR_HEIGHT,
        flexDirection: "row", paddingHorizontal: PAD, borderRadius: 26,
        backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
        shadowColor: isDark ? "#000000" : C.shadow, shadowOpacity: isDark ? 0.5 : 0.18,
        shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 14,
      }}
    >
      {itemW ? (
        <Animated.View pointerEvents="none" style={{
          position: "absolute", top: 9, left: 0, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2,
          backgroundColor: C.primary, transform: [{ translateX: x }],
          ...(isDark ? {} : { shadowColor: C.primary, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }),
        }} />
      ) : null}
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        const { options } = descriptors[route.key];
        const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title ?? route.name;
        const Icon = icons[route.name];
        const onPress = () => {
          const e = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !e.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <Pressable key={route.key} onPress={onPress}
            onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
            accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label}
            style={{ flex: 1, alignItems: "center", paddingTop: 9 }}>
            <View style={{ width: PILL_W, height: PILL_H, alignItems: "center", justifyContent: "center" }}>
              {Icon ? <Icon color={focused ? C.onPrimary : C.muted} size={21} strokeWidth={focused ? 2.3 : 2} /> : null}
            </View>
            <Text numberOfLines={1} style={{
              marginTop: 4, fontSize: 11.5, fontWeight: focused ? "800" : "600",
              color: focused ? C.navActiveText : C.muted,
            }}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};
