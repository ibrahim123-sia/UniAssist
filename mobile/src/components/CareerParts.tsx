import React from "react";
import { View, Text } from "react-native";
import { Sparkles } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";
import type { Listing } from "../api/listings";
import { applicationLabel } from "../api/career";

// "72% match" pill, coloured by how good the fit is.
export const MatchPill: React.FC<{ match?: Listing["match"] }> = ({ match }) => {
  const { C } = useTheme();
  if (!match) return null;
  const s = match.score;
  const [bg, fg] = s >= 75 ? [C.successBg, C.success] : s >= 55 ? [C.infoBg, C.info] : s >= 35 ? [C.warningBg, C.warning] : [C.surfaceMuted, C.muted];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: "flex-start" }}>
      <Sparkles color={fg} size={11} />
      <Text style={{ color: fg, fontSize: 11, fontWeight: "700" }}>{s}% match</Text>
    </View>
  );
};

export const EligibilityPill: React.FC<{ match?: Listing["match"] }> = ({ match }) => {
  const { C } = useTheme();
  const e = match?.eligibility;
  if (!e) return null;
  const [bg, fg] = e.status === "eligible" ? [C.successBg, C.success] : e.status === "not_eligible" ? [C.dangerBg, C.danger] : [C.warningBg, C.warning];
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: "flex-start" }}>
      <Text style={{ color: fg, fontSize: 11, fontWeight: "700" }}>{e.label}</Text>
    </View>
  );
};

export const ApplicationPill: React.FC<{ status?: string | null }> = ({ status }) => {
  const { C } = useTheme();
  if (!status) return null;
  return (
    <View style={{ backgroundColor: C.infoBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: "flex-start" }}>
      <Text style={{ color: C.info, fontSize: 11, fontWeight: "700" }}>{applicationLabel(status)}</Text>
    </View>
  );
};
