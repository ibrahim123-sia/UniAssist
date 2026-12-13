import React from "react";
import { View } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MessageSquare, AlertCircle, Briefcase, Award, Calendar, User,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";

import ChatListScreen from "../screens/student/ChatListScreen";
import IssuesScreen from "../screens/student/IssuesScreen";
import JobsScreen from "../screens/student/JobsScreen";
import ScholarshipsScreen from "../screens/student/ScholarshipsScreen";
import EventsScreen from "../screens/student/EventsScreen";
import ProfileScreen from "../screens/common/ProfileScreen";
import { useTheme } from "../hooks/useTheme";
import type { Palette } from "../theme/palette";
import { tabScreenOptions, tabBarSpace } from "./tabOptions";

const Tab = createBottomTabNavigator();

type IconType = LucideIcon;

// Small capsule behind the focused icon (the floating bar itself has no
// divider), so the current tab is obvious without a heavy fill.
const TabIcon = ({ Icon, focused, color, C }: { Icon: IconType; focused: boolean; color: string; C: Palette }) => (
  <View style={{
    width: 34, height: 26, borderRadius: 13,
    alignItems: "center", justifyContent: "center",
    backgroundColor: focused ? C.navActiveBg : "transparent",
  }}>
    <Icon color={color} size={17} />
  </View>
);

export default function StudentTabs() {
  const { C } = useTheme();
  const insets = useSafeAreaInsets();
  const icon = (Icon: IconType) => ({ color, focused }: { color: string; focused: boolean }) =>
    <TabIcon Icon={Icon} focused={focused} color={color} C={C} />;

  return (
    <Tab.Navigator
      screenOptions={tabScreenOptions(C, insets)}
      sceneContainerStyle={{ backgroundColor: C.bg, paddingBottom: tabBarSpace(insets) }}
    >
      <Tab.Screen name="Chats" component={ChatListScreen}
        options={{ tabBarIcon: icon(MessageSquare) }} />
      <Tab.Screen name="Issues" component={IssuesScreen}
        options={{ tabBarIcon: icon(AlertCircle) }} />
      <Tab.Screen name="Jobs" component={JobsScreen}
        options={{ tabBarIcon: icon(Briefcase) }} />
      <Tab.Screen name="Scholarships" component={ScholarshipsScreen}
        options={{ tabBarLabel: "Scholarship", tabBarIcon: icon(Award) }} />
      <Tab.Screen name="Events" component={EventsScreen}
        options={{ tabBarIcon: icon(Calendar) }} />
      <Tab.Screen name="Profile" component={ProfileScreen}
        options={{ tabBarIcon: icon(User) }} />
    </Tab.Navigator>
  );
}
