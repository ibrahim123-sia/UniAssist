import React, { useEffect, useState } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import moment from "moment";
import { Plane, ChevronDown, ChevronUp, CalendarClock, CircleDot } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius, cardShadow } from "../theme/palette";
import client from "../api/client";
import { MatchPill, EligibilityPill } from "./CareerParts";

const MAX_SHOWN = 4;

// "Your MS-abroad plan" above the MS-abroad scholarships (same data and
// wording as the web panel): the Master's scholarships open now or coming
// up, each with its next window, the student's eligibility and dated steps.
export const MsPlanPanel: React.FC<{ onOpen: (id: string) => void; onProfile: () => void }> = ({ onOpen, onProfile }) => {
  const { C, isDark } = useTheme();
  const [plan, setPlan] = useState<any>(null);
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    client.get("/api/listings/ms-plan")
      .then(({ data }) => alive && setPlan(data?.success ? data : { items: [] }))
      .catch(() => alive && setPlan({ items: [] }));
    return () => { alive = false; };
  }, []);

  if (!plan) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <ActivityIndicator size="small" color={C.muted} />
        <Text style={{ color: C.muted, fontSize: 12.5 }}>Building your MS-abroad plan…</Text>
      </View>
    );
  }
  if (!plan.items?.length) return null;

  const items = [...plan.items].sort((a: any, b: any) =>
    (b.match?.score ?? 0) - (a.match?.score ?? 0) || +new Date(a.closes) - +new Date(b.closes));
  const shown = all ? items : items.slice(0, MAX_SHOWN);
  const today = moment().startOf("day");

  return (
    <View style={{
      marginBottom: 12, borderRadius: radius.card, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
      ...cardShadow(isDark),
    }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14 }}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: C.iconBox, alignItems: "center", justifyContent: "center" }}>
          <Plane color={C.navActiveText} size={17} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.heading, fontWeight: "800", fontSize: 14.5 }}>Your MS-abroad plan</Text>
          <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>
            {plan.planning
              ? `${items.length} Master's scholarships, best fit first, with what to do by when.`
              : "Planning a Master's abroad? Turn it on in your career profile for a personal plan."}
          </Text>
        </View>
        {open ? <ChevronUp color={C.muted} size={17} /> : <ChevronDown color={C.muted} size={17} />}
      </Pressable>

      {open ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
          {!plan.planning ? (
            <Text style={{ color: C.muted, fontSize: 12.5 }}>
              <Text style={{ color: C.link, fontWeight: "700" }} onPress={onProfile}>Add your CGPA, English test and target countries</Text>
              {" "}to see which of these you're eligible for.
            </Text>
          ) : null}
          {shown.map((it: any) => {
            const closes = moment.utc(it.closes);
            const daysLeft = moment(closes.format("YYYY-MM-DD")).diff(today, "days");
            return (
              <View key={it.listing._id} style={{
                padding: 11, borderRadius: radius.control, backgroundColor: C.surfaceMuted, borderWidth: 1, borderColor: C.border,
              }}>
                <Pressable onPress={() => onOpen(it.listing._id)} accessibilityRole="link">
                  <Text style={{ color: C.heading, fontWeight: "700", fontSize: 13.5 }}>{it.listing.title}</Text>
                </Pressable>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  <MatchPill match={it.match} />
                  <EligibilityPill match={it.match} />
                </View>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 5, marginTop: 6 }}>
                  <CalendarClock color={C.muted} size={13} style={{ marginTop: 1 }} />
                  <Text style={{ color: C.muted, fontSize: 12, flex: 1 }}>
                    {it.opens && moment.utc(it.opens).isAfter(moment()) ? `Opens ${moment.utc(it.opens).format("MMM YYYY")} · ` : ""}
                    {it.exact ? `Deadline ${closes.format("D MMM YYYY")}` : `Usually closes ${closes.format("MMMM YYYY")}`}
                    {daysLeft >= 0 && daysLeft <= 60
                      ? <Text style={{ color: C.warning, fontWeight: "700" }}> · {daysLeft} days left</Text> : null}
                    {it.listing.country ? ` · ${it.listing.country}` : ""}
                  </Text>
                </View>
                {(it.steps || []).map((st: any) => {
                  const late = moment(st.by).isBefore(today);
                  return (
                    <View key={st.text} style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 5 }}>
                      <CircleDot color={late ? C.danger : C.navActiveText} size={12} style={{ marginTop: 2 }} />
                      <Text style={{ color: C.text, fontSize: 12, flex: 1 }}>
                        {st.text}
                        {late ? <Text style={{ color: C.danger, fontWeight: "700" }}> (do this now)</Text> : null}
                      </Text>
                    </View>
                  );
                })}
                {it.match?.missing?.length ? (
                  <Text style={{ color: C.danger, fontSize: 12, marginTop: 6 }}>{it.match.missing.slice(0, 2).join(" · ")}</Text>
                ) : null}
              </View>
            );
          })}
          {items.length > MAX_SHOWN ? (
            <Pressable onPress={() => setAll((a) => !a)} accessibilityRole="button" hitSlop={6}>
              <Text style={{ color: C.link, fontWeight: "700", fontSize: 13 }}>{all ? "Show fewer" : `Show all ${items.length}`}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};
