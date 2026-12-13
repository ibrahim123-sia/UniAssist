import React from "react";
import type { BottomTabNavigationOptions } from "@react-navigation/bottom-tabs";
import type { EdgeInsets } from "react-native-safe-area-context";
import { NotificationBell } from "../components/NotificationBell";
import type { Palette } from "../theme/palette";

// The tab bar is a floating pill instead of a full-width strip glued to the
// screen edge. StudentTabs pads the scene container using the same numbers
// (see tabBarSpace below) so lists never scroll underneath it.
//
// Sizing follows Material's navigation bar spec (24dp icon, 12sp label) rather
// than the 17dp/9sp it started with: with six tabs on a 360dp phone each item
// only gets ~56dp, so the old values read as tiny. The label stays one notch
// under 12sp to keep six of them readable side by side.
export const TAB_BAR_HEIGHT = 76;
export const TAB_BAR_GAP = 12;
export const TAB_ICON_SIZE = 23;

export const tabBarSpace = (insets: EdgeInsets) =>
  Math.max(insets.bottom, TAB_BAR_GAP) + 6 + TAB_BAR_HEIGHT + 12;

export const tabScreenOptions = (C: Palette, insets: EdgeInsets): BottomTabNavigationOptions => ({
  tabBarStyle: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: Math.max(insets.bottom, TAB_BAR_GAP) + 6,
    height: TAB_BAR_HEIGHT,
    paddingTop: 9,
    paddingBottom: 7,
    borderRadius: 28,
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    elevation: 16,
    shadowColor: "#0B1230",
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
  },
  tabBarActiveTintColor: C.navActiveText,
  tabBarInactiveTintColor: C.muted,
  tabBarLabelStyle: { fontSize: 11, fontWeight: "600" as const },
  tabBarItemStyle: { paddingVertical: 0 },
  tabBarHideOnKeyboard: true,
  headerStyle: { backgroundColor: C.surface },
  headerTitleStyle: { color: C.heading, fontWeight: "700" as const },
  headerRight: () => <NotificationBell />,
});
