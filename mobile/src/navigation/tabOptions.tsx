import type { EdgeInsets } from "react-native-safe-area-context";

// The tab bar is a floating pill (navigation/TabBar.tsx), not a strip glued to
// the screen edge. StudentTabs pads every scene by tabBarSpace so lists never
// scroll underneath it.
export const TAB_BAR_HEIGHT = 68;
export const TAB_BAR_GAP = 12;

export const tabBarBottom = (insets: EdgeInsets) => Math.max(insets.bottom, TAB_BAR_GAP) + 4;

export const tabBarSpace = (insets: EdgeInsets) => tabBarBottom(insets) + TAB_BAR_HEIGHT + 12;
