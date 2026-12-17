import React, { useCallback, useMemo, useState } from "react";
import { View, Text, FlatList, RefreshControl, ActivityIndicator, ScrollView } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { Plus, AlertCircle, WifiOff } from "lucide-react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useTheme } from "../../hooks/useTheme";
import { fetchMyIssues } from "../../redux/slices/issueSlice";
import { IssueCard } from "../../components/IssueCard";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import { ScreenHeader } from "../../components/ScreenHeader";
import { radius } from "../../theme/palette";

const FILTERS = ["All", "Pending", "In Progress", "Resolved", "Closed", "Rejected"] as const;
import type { AppDispatch, RootState } from "../../redux/store";

export default function IssuesScreen({ navigation }: any) {
  const { C } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const { mine, mineLoading, mineError } = useSelector((s: RootState) => s.issue);
  const userId = useSelector((s: RootState) => s.auth.user?._id);
  // Only this student's queued issues (another account's never show here).
  const outbox = useSelector((s: RootState) => s.outbox.items).filter((i) => !i.userId || i.userId === userId);
  // Only a pull shows the refresh spinner.
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const shown = useMemo(() => (filter === "All" ? mine : mine.filter((i: any) => i.status === filter)), [mine, filter]);

  const load = useCallback(() => { dispatch(fetchMyIssues()); }, [dispatch]);
  // Refresh when the screen is opened rather than on a timer: every request
  // wakes the API container on Cloudflare (billed memory), and a pull-to-refresh
  // is one tap away. A 20-second poll used to keep it awake the whole time.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await dispatch(fetchMyIssues());
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScreenHeader icon={AlertCircle} title="My issues" subtitle="Requests you sent to a university department, and their replies." />

      <FlatList
        data={shown}
        keyExtractor={(i: any) => i._id}
        ListHeaderComponent={
          <View>
            <View style={{ paddingHorizontal: 16 }}>
              <Button title="New issue" onPress={() => navigation.navigate("NewIssue")}
                icon={<Plus color={C.onPrimary} size={18} />} />
              {outbox.length > 0 && (
                <View style={{
                  flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, padding: 10, borderRadius: radius.control,
                  backgroundColor: C.warningBg, borderWidth: 1, borderColor: C.warningBorder,
                }}>
                  <WifiOff color={C.warning} size={15} />
                  <Text style={{ color: C.warning, fontSize: 12.5, flex: 1 }}>
                    {outbox.length} issue{outbox.length > 1 ? "s" : ""} queued; they'll be sent when you're back online.
                  </Text>
                </View>
              )}
              {mineError && mine.length === 0 ? (
                <Text style={{ color: C.danger, marginTop: 12 }}>{mineError}. Pull down to retry.</Text>
              ) : null}
            </View>
            {mine.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
                {FILTERS.map((f) => {
                  const n = f === "All" ? mine.length : mine.filter((i: any) => i.status === f).length;
                  return <FilterChip key={f} label={`${f} ${n}`} active={filter === f} onPress={() => setFilter(f)} />;
                })}
              </ScrollView>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 16 }}>
            <IssueCard issue={item} onPress={() => navigation.navigate("IssueDetail", { id: item._id })} />
          </View>
        )}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} tintColor={C.primary} />}
        ListEmptyComponent={
          mineLoading && mine.length === 0 ? (
            <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
          ) : mineError ? null : mine.length ? (
            <EmptyState icon={AlertCircle} title={`No ${filter.toLowerCase()} issues`} description="Pick another filter above." />
          ) : (
            <EmptyState icon={AlertCircle}
              title="No issues yet"
              description="Fee voucher wrong? Portal not working? Send it to the right department and track the replies here." />
          )
        }
      />
    </View>
  );
}
