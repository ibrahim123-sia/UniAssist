import React, { useCallback, useEffect, useState } from "react";
import { View, Text, FlatList, RefreshControl, Pressable, ActivityIndicator } from "react-native";
import { ClipboardList, CalendarClock } from "lucide-react-native";
import { useTheme } from "../../hooks/useTheme";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { ApplicationPill } from "../../components/CareerParts";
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

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 14, paddingBottom: 30 }}
      data={apps || []}
      keyExtractor={(a) => a._id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={
        error ? <Text style={{ color: C.danger, marginBottom: 10 }}>{error}</Text> : (
          <Text style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
            You apply on the organisation's site; track it here and you'll get follow-up and interview reminders.
          </Text>
        )
      }
      ListEmptyComponent={<EmptyState icon={<ClipboardList color={C.muted} size={48} />} title="Nothing tracked yet"
        description='Open a job or scholarship and use "Track your application".' />}
      renderItem={({ item: a }) => (
        <Card style={{ marginBottom: 10 }}>
          <Pressable onPress={() => open(a)}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ color: C.heading, fontWeight: "700", fontSize: 14, flex: 1 }}>{a.listing?.title}</Text>
              <ApplicationPill status={a.status} />
            </View>
            {a.listing?.organization ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 2 }}>{a.listing.organization}</Text> : null}
          </Pressable>
          {a.interviewAt ? (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center", marginTop: 6 }}>
              <CalendarClock color={C.warning} size={13} />
              <Text style={{ color: C.text, fontSize: 12 }}>Interview {new Date(a.interviewAt).toLocaleString()}</Text>
            </View>
          ) : null}
          {a.notes ? <Text style={{ color: C.text, fontSize: 12, marginTop: 4 }}>Note: {a.notes}</Text> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {APPLICATION_STEPS.filter((s) => s.value !== a.status).slice(0, 4).map((s) => (
              <Pressable key={s.value} onPress={() => move(a, s.value)}
                style={{ borderWidth: 1, borderColor: C.borderStrong, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Text style={{ color: C.label, fontSize: 11, fontWeight: "600" }}>→ {s.label}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      )}
    />
  );
}
