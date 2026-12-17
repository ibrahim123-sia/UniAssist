import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, RefreshControl, Pressable, ActivityIndicator } from "react-native";
import { ClipboardList, CalendarClock, Briefcase, GraduationCap, StickyNote, ChevronRight, Bell, ExternalLink } from "lucide-react-native";
import moment from "moment";
import { openLink, isHttpUrl } from "../../components/ListingParts";
import { radius } from "../../theme/palette";
import { useTheme } from "../../hooks/useTheme";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { apiListApplications, apiSaveApplication, apiGetListing, APPLICATION_STEPS, applicationLabel } from "../../api/career";
import { errorMessage } from "../../api/client";
import { toast } from "../../utils/toast";

// The student's application tracker (same data as the web page).
export default function MyApplicationsScreen({ navigation }: any) {
  const { C } = useTheme();
  const [apps, setApps] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await apiListApplications();
      setApps(data.applications || []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Couldn't load your applications"));
    }
  }, []);

  useEffect(() => {
    navigation.setOptions({ title: "My applications" });
    load();
  }, [load, navigation]);

  const move = async (a: any, status: string) => {
    try {
      await apiSaveApplication(a.listingId, { status });
      toast(`Moved to ${applicationLabel(status)}`);
      load();
    } catch (e) {
      toast(errorMessage(e, "Couldn't update"));
    }
  };

  const open = async (a: any) => {
    try {
      const { data } = await apiGetListing(a.listingId);
      navigation.navigate("ListingDetail", { listing: data.listing });
    } catch {
      toast("That listing has closed.");
    }
  };

  if (!apps && !error) return <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />;

  // The web page's five summary tiles ("Closed" = not selected or withdrawn).
  const stageOf = (st: string) => (st === "rejected" || st === "withdrawn" ? "closed" : st);
  const stages = [
    { key: "preparing", label: "Preparing", hint: "Getting ready to apply" },
    { key: "applied", label: "Applied", hint: "Waiting to hear back" },
    { key: "interview", label: "Interview", hint: "Interviews in progress" },
    { key: "offer", label: "Offer", hint: "Offers you received" },
    { key: "closed", label: "Closed", hint: "Not selected or withdrawn" },
  ].map((st) => ({ ...st, n: (apps || []).filter((x) => stageOf(x.status) === st.key).length }));
  const upcoming = (apps || []).filter((x) => x.interviewAt && moment(x.interviewAt).isAfter(moment()));

  // Interview tomorrow? Open the Career Assistant's mock interview on it.
  const practise = (x: any) => navigation.navigate("CareerAssistant", {
    tab: x.listing?.kind || "job", listing: { id: x.listingId, title: x.listing?.title }, mode: "interview", at: Date.now(),
  });

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 30 }}
      data={apps || []}
      keyExtractor={(x) => x._id}
      refreshControl={<RefreshControl refreshing={refreshing} colors={[C.primary]} tintColor={C.primary}
        onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={
        <View style={{ marginBottom: 12, gap: 12 }}>
          {error ? <Text style={{ color: C.danger }}>{error}</Text> : (
            <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }}>
              Jobs and scholarships you're preparing for or have applied to. You apply on the organisation's site; track it here and we'll remind you to follow up.
            </Text>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {stages.map((st) => (
              <View key={st.key} style={{
                flexGrow: 1, width: "47%", padding: 11, borderRadius: radius.card,
                backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
              }}>
                <Text style={{ color: C.heading, fontSize: 20, fontWeight: "800" }}>{st.n}</Text>
                <Text style={{ color: C.label, fontSize: 12.5, fontWeight: "700" }}>{st.label}</Text>
                <Text style={{ color: C.muted, fontSize: 11 }}>{st.hint}</Text>
              </View>
            ))}
          </View>
          {upcoming.length ? (
            <View style={{ padding: 12, borderRadius: radius.card, backgroundColor: C.warningBg, borderWidth: 1, borderColor: C.warningBorder, gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <CalendarClock color={C.warning} size={15} />
                <Text style={{ color: C.heading, fontWeight: "800", fontSize: 13.5 }}>Upcoming interviews</Text>
              </View>
              {upcoming.map((x) => (
                <Text key={x._id} style={{ color: C.text, fontSize: 12.5, lineHeight: 18 }}>
                  <Text style={{ fontWeight: "800" }}>{moment(x.interviewAt).format("ddd, D MMM, h:mm A")}</Text>: {x.listing?.title}
                  {x.listing?.organization ? ` (${x.listing.organization})` : ""}{" "}
                  <Text style={{ color: C.link, fontWeight: "700" }} onPress={() => practise(x)}>Practise with a mock interview</Text>
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={<EmptyState icon={ClipboardList} title="Nothing tracked yet"
        description='Open a job or scholarship and use "Track your application".' />}
      renderItem={({ item: x }) => {
        const Icon = x.listing?.kind === "scholarship" ? GraduationCap : Briefcase;
        const href = isHttpUrl(x.listing?.applyUrl) ? x.listing.applyUrl : null;
        const followDue = x.status === "applied" && x.followUpAt && moment(x.followUpAt).isBefore(moment());
        const meta = [
          x.listing?.organization,
          x.deadline ? `deadline ${moment.utc(x.deadline).format("D MMM YYYY")}` : null,
          x.listingStatus && x.listingStatus !== "published" ? "listing closed" : null,
        ].filter(Boolean).join(" · ");
        return (
          <Card style={{ marginBottom: 10, padding: 14 }}>
            <Pressable onPress={() => open(x)} accessibilityRole="button" accessibilityLabel={x.listing?.title}
              style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
              <View style={{
                width: 38, height: 38, borderRadius: radius.control, backgroundColor: C.iconBox,
                alignItems: "center", justifyContent: "center",
              }}>
                <Icon color={C.navActiveText} size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.heading, fontWeight: "800", fontSize: 14.5 }}>{x.listing?.title}</Text>
                {meta ? <Text style={{ color: C.muted, fontSize: 12.5, marginTop: 2 }}>{meta}</Text> : null}
              </View>
              <ChevronRight color={C.muted} size={16} />
            </Pressable>
            {x.notes ? (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", marginTop: 10 }}>
                <StickyNote color={C.muted} size={14} />
                <Text style={{ color: C.text, fontSize: 12.5, flex: 1 }}>Note: {x.notes}</Text>
              </View>
            ) : null}
            {followDue ? (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", marginTop: 6 }}>
                <Bell color={C.warning} size={13} style={{ marginTop: 2 }} />
                <Text style={{ color: C.warning, fontSize: 12.5, flex: 1 }}>A week since you applied: worth a short follow-up email.</Text>
              </View>
            ) : null}
            {x.timeline?.length ? (
              <Text style={{ color: C.muted, fontSize: 11.5, marginTop: 6 }}>
                {x.timeline.map((t: any) => `${applicationLabel(t.status)} ${moment(t.at).format("D MMM")}`).join(" → ")}
              </Text>
            ) : null}
            <Text style={{ color: C.muted, fontSize: 11, fontWeight: "800", letterSpacing: 0.6, marginTop: 12, marginBottom: 6 }}>STATUS</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {APPLICATION_STEPS.map((st) => {
                const on = st.value === x.status;
                return (
                  <Pressable key={st.value} onPress={() => !on && move(x, st.value)} accessibilityRole="button"
                    accessibilityState={{ selected: on }} accessibilityLabel={`Status: ${st.label}`}
                    style={({ pressed }) => ({
                      borderWidth: 1, borderColor: on ? C.primary : C.borderStrong, borderRadius: radius.pill,
                      paddingHorizontal: 11, paddingVertical: 5,
                      backgroundColor: on ? C.primary : pressed ? C.navHover : C.surface,
                    })}>
                    <Text style={{ color: on ? C.onPrimary : C.label, fontSize: 12, fontWeight: on ? "800" : "600" }}>{st.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {href ? (
              <Pressable onPress={() => openLink(href)} accessibilityRole="link" hitSlop={6}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginTop: 10 }}>
                <Text style={{ color: C.link, fontWeight: "700", fontSize: 12.5 }}>Apply page</Text>
                <ExternalLink color={C.link} size={12} />
              </Pressable>
            ) : null}
          </Card>
        );
      }}
    />
  );
}
