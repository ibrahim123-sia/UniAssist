import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { useSelector } from "react-redux";
import { Briefcase, GraduationCap, CalendarDays } from "lucide-react-native";
import { useTheme } from "../../hooks/useTheme";
import { ScreenHeader } from "../../components/ScreenHeader";
import { Segmented } from "../../components/Segmented";
import type { ListingKind } from "../../api/listings";
import type { RootState } from "../../redux/store";
import ListingsScreen from "./ListingsScreen";

const KINDS = [
  { value: "job" as const, label: "Jobs", icon: Briefcase },
  { value: "scholarship" as const, label: "Scholarships", icon: GraduationCap },
  { value: "event" as const, label: "Events", icon: CalendarDays },
];

// The Career tab: Jobs, Scholarships and Events in one place (the web
// sidebar's Career group). navigate("Career", { kind }) opens a given list.
export default function CareerScreen({ navigation, route }: any) {
  const { C } = useTheme();
  const program = useSelector((s: RootState) => s.auth.user?.program);
  const [kind, setKind] = useState<ListingKind>(route.params?.kind || "job");

  useEffect(() => {
    if (route.params?.kind) setKind(route.params.kind);
  }, [route.params?.kind]);

  // One line that doesn't change between the three lists, so they don't jump.
  const subtitle = program ? `Picked for ${program} students, best match first.` : "Jobs, scholarships and events, best match first.";

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader icon={Briefcase} title="Career" subtitle={subtitle} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        <Segmented<ListingKind> options={KINDS} value={kind} onChange={setKind} accessibilityLabel="Career lists" />
      </View>
      <ListingsScreen key={kind} kind={kind} navigation={navigation} />
    </View>
  );
}
