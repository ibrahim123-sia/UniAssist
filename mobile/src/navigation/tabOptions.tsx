import React from "react";
import type { BottomTabNavigationOptions } from "@react-navigation/bottom-tabs";
import type { EdgeInsets } from "react-native-safe-area-context";
import { NotificationBell } from "../components/NotificationBell";
import type { Palette } from "../theme/palette";

// The tab bar is a floating pill instead of a full-width strip glued to the
// screen edge. StudentTabs pads the scene container using the same numbers
// (see tabBarSpace below) so lists never scroll underneath it.
export const TAB_BAR_HEIGHT = 66;
export const TAB_BAR_GAP = 10;

export const tabBarSpace = (insets: EdgeInsets) =>
  Math.max(insets.bottom, TAB_BAR_GAP) + 6 + TAB_BAR_HEIGHT + 10;

export const tabScreenOptions = (C: Palette, insets: EdgeInsets): BottomTabNavigationOptions => ({
  tabBarStyle: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: Math.max(insets.bottom, TAB_BAR_GAP) + 6,
    height: TAB_BAR_HEIGHT,
    paddingTop: 7,
    paddingBottom: 6,
    borderRadius: 26,
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    elevation: 14,
    shadowColor: "#0B1230",
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
  },
  tabBarActiveTintColor: C.navActiveText,
  tabBarInactiveTintColor: C.muted,
  tabBarLabelStyle: { fontSize: 9, fontWeight: "700" as const },
  tabBarItemStyle: { paddingVertical: 0 },
  tabBarHideOnKeyboard: true,
  headerStyle: { backgroundColor: C.surface },
  headerTitleStyle: { color: C.heading, fontWeight: "700" as const },
  headerRight: () => <NotificationBell />,
});
