import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MessagesSquare, AlertCircle, Briefcase, UserRound } from "lucide-react-native";

import ChatListScreen from "../screens/student/ChatListScreen";
import IssuesScreen from "../screens/student/IssuesScreen";
import CareerScreen from "../screens/student/CareerScreen";
import ProfileScreen from "../screens/common/ProfileScreen";
import { useTheme } from "../hooks/useTheme";
import { TabBar } from "./TabBar";
import { tabBarSpace } from "./tabOptions";

const Tab = createBottomTabNavigator();

// Four tabs, grouped like the web sidebar: Chats, My issues (support), Career
// (Jobs / Scholarships / Events, applications, career profile) and Profile.
const ICONS = { Chats: MessagesSquare, Issues: AlertCircle, Career: Briefcase, Profile: UserRound };

export default function StudentTabs() {
  const { C } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      id="tabs"
      tabBar={(props) => <TabBar {...props} icons={ICONS} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg, paddingBottom: tabBarSpace(insets) } }}
    >
      <Tab.Screen name="Chats" component={ChatListScreen} />
      <Tab.Screen name="Issues" component={IssuesScreen} options={{ tabBarLabel: "My issues" }} />
      <Tab.Screen name="Career" component={CareerScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
