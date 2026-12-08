import React, { useState } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import { Briefcase, Award, Calendar, ChevronRight } from "lucide-react-native";
import moment from "moment";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";
import { openListingById } from "./ListingParts";
import type { ChatListing } from "../redux/slices/chatSlice";

const ICONS = { job: Briefcase, scholarship: Award, event: Calendar };

// Cards under a "here are some jobs for you" reply (same as the web chat):
// tapping one opens its detail screen.
export const ChatListingCards: React.FC<{ listings?: ChatListing[]; navigation: any }> = ({ listings, navigation }) => {
  const { C } = useTheme();
  const [opening, setOpening] = useState<string | null>(null);
  if (!listings?.length) return null;

  const open = async (id: string) => {
    if (opening) return;
    setOpening(id);
    await openListingById(navigation, id);
    setOpening(null);
  };

  return (
    <View style={{ marginTop: 8, gap: 6 }}>
      {listings.map((l) => {
        const Icon = ICONS[l.kind] || Briefcase;
        const when = l.kind === "event" ? l.eventDate : l.deadline;
        const meta = [l.organization, l.location, when ? moment.utc(when).format("D MMM") : null].filter(Boolean).join(" · ");
        const score = typeof l.score === "number" ? l.score : null;
        // Same colours as the match pill on the listing screens.
        const [bg, fg] = score === null ? [C.surfaceMuted, C.muted]
          : score >= 75 ? [C.successBg, C.success] : score >= 55 ? [C.infoBg, C.info]
            : score >= 35 ? [C.warningBg, C.warning] : [C.surfaceMuted, C.muted];
        return (
          <Pressable key={l._id} onPress={() => open(l._id)} disabled={!!opening}
            accessibilityRole="button" accessibilityLabel={`Open ${l.title}`}
            style={({ pressed }) => ({
              flexDirection: "row", alignItems: "center", gap: 10, padding: 8,
              borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
              opacity: pressed || (opening && opening !== l._id) ? 0.7 : 1,
            })}>
            <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: C.iconBox, alignItems: "center", justifyContent: "center" }}>
              <Icon color={C.link} size={16} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: C.heading, fontSize: 13, fontWeight: "700" }}>{l.title}</Text>
              {meta ? <Text numberOfLines={1} style={{ color: C.muted, fontSize: 11, marginTop: 1 }}>{meta}</Text> : null}
            </View>
            {score !== null ? (
              <View style={{ backgroundColor: bg, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill }}>
                <Text style={{ color: fg, fontSize: 11, fontWeight: "700" }}>{score}%</Text>
              </View>
            ) : null}
            {opening === l._id
              ? <ActivityIndicator size="small" color={C.muted} />
              : <ChevronRight color={C.muted} size={16} />}
          </Pressable>
        );
      })}
    </View>
  );
};
