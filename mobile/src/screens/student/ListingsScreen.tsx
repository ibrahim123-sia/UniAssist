import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, FlatList, RefreshControl, TextInput, Pressable, ActivityIndicator, Image, ScrollView,
} from "react-native";
import {
  Briefcase, GraduationCap, Search, AlertCircle, MapPin, Calendar, Clock, CalendarDays, ExternalLink,
  Sparkles, ClipboardList, Target, Building2, X, Bookmark, BookmarkCheck,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../../hooks/useTheme";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import {
  DeadlineBadge, deadlineInfo, listingTypeLine, eventInfo, posterUri, registerUrl,
  EventDateBadge, EventStatusBadge, OriginalPostLink, openLink,
} from "../../components/ListingParts";
import { apiListListings, type Listing, type ListingKind } from "../../api/listings";
import { apiGetCareerProfile, apiSaveListing } from "../../api/career";
import { MsPlanPanel } from "../../components/MsPlanPanel";
import { openListingById } from "../../components/ListingParts";
import { toast } from "../../utils/toast";
import { MatchPill, EligibilityPill, ApplicationPill } from "../../components/CareerParts";
import { errorMessage } from "../../api/client";
import { radius, type Palette } from "../../theme/palette";

const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 400;

const NOUNS: Record<ListingKind, string> = { job: "job", scholarship: "scholarship", event: "event" };
const ICONS: Record<ListingKind, LucideIcon> = { job: Briefcase, scholarship: GraduationCap, event: CalendarDays };
const PLACEHOLDERS: Record<ListingKind, string> = {
  job: "Search jobs by title, company or location",
  scholarship: "Search scholarships",
  event: "Search events by title, organizer or venue",
};

// Scholarships come in two kinds that are never mixed (same as the web).
const SCHOLARSHIP_TYPES = [
  { value: "ms_abroad" as const, label: "MS abroad", hint: "Master's / PhD scholarships abroad" },
  { value: "bs_funding" as const, label: "For your BS", hint: "Fee discounts and funding for your current degree" },
];

// Save (jobs, scholarships) / Remind me (events), as on the web cards.
const SaveButton = ({ item, onToggle, C }: { item: Listing; onToggle: (l: Listing) => void; C: Palette }) => {
  const event = item.kind === "event";
  const label = item.saved ? (event ? "Reminder on" : "Saved") : event ? "Remind me" : "Save";
  const Icon = item.saved ? BookmarkCheck : Bookmark;
  return (
    <Pressable onPress={() => onToggle(item)} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: !!item.saved }}
      style={({ pressed }) => ({
        width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center",
        backgroundColor: item.saved ? C.navActiveBg : pressed ? C.navHover : "transparent",
      })}>
      <Icon color={item.saved ? C.navActiveText : C.muted} size={18} fill={item.saved ? C.navActiveText : "transparent"} />
    </Pressable>
  );
};

const MetaRow = ({ icon: Icon, text, C }: { icon: LucideIcon; text: string; C: Palette }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
    <Icon color={C.muted} size={13} />
    <Text style={{ color: C.muted, fontSize: 12.5, flex: 1 }} numberOfLines={1}>{text}</Text>
  </View>
);

// Poster, date block, time, venue, organizer and a Register button while
// registration is open. Tapping the card opens the detail screen.
const EventCard = ({ item, C, onPress, onSave }: { item: Listing; C: Palette; onPress: () => void; onSave: (l: Listing) => void }) => {
  const info = eventInfo(item);
  const poster = posterUri(item);
  const [posterFailed, setPosterFailed] = useState(false);
  const register = registerUrl(item);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={item.title}
      style={({ pressed }) => ({ marginHorizontal: 16, marginBottom: 12, opacity: pressed ? 0.9 : 1 })}>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {poster && !posterFailed ? (
          <Image source={{ uri: poster }} onError={() => setPosterFailed(true)} resizeMode="cover"
            accessibilityLabel={`${item.title} poster`}
            style={{ width: "100%", height: 150, backgroundColor: C.surfaceMuted, opacity: info?.past ? 0.7 : 1 }} />
        ) : null}
        <View style={{ padding: 14 }}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <EventDateBadge listing={item} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ color: C.heading, fontWeight: "800", fontSize: 15, flex: 1 }} numberOfLines={2}>
                  {item.title}
                </Text>
                {info?.past ? null : <SaveButton item={item} onToggle={onSave} C={C} />}
              </View>
              <View style={{ marginTop: 4 }}><EventStatusBadge listing={item} /></View>
              {item.organization ? (
                <Text style={{ color: C.muted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>{item.organization}</Text>
              ) : null}
            </View>
          </View>
          <View style={{ gap: 5, marginTop: 12 }}>
            {info ? <MetaRow icon={Calendar} text={info.dateLabel} C={C} /> : null}
            {info?.timeLabel ? <MetaRow icon={Clock} text={info.timeLabel} C={C} /> : null}
            {item.location ? <MetaRow icon={MapPin} text={item.location} C={C} /> : null}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
            {register ? (
              <Pressable onPress={() => openLink(register)}
                accessibilityRole="button" accessibilityLabel={`Register for ${item.title}`}
                style={({ pressed }) => ({
                  flexDirection: "row", alignItems: "center", gap: 6,
                  backgroundColor: pressed ? C.primaryHover : C.primary,
                  paddingVertical: 9, paddingHorizontal: 14, borderRadius: radius.control,
                })}>
                <ExternalLink color={C.onPrimary} size={14} />
                <Text style={{ color: C.onPrimary, fontWeight: "700", fontSize: 13 }}>Register</Text>
              </Pressable>
            ) : null}
            <OriginalPostLink listing={item} />
          </View>
        </View>
      </Card>
    </Pressable>
  );
};

// A job or scholarship: who posted it, how well it fits, where and until when.
const ListingCard = ({ item, C, onPress, onSave }: { item: Listing; C: Palette; onPress: () => void; onSave: (l: Listing) => void }) => {
  const Icon = ICONS[item.kind];
  const typeLine = listingTypeLine(item);
  const dl = deadlineInfo(item.deadline);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={item.title}
      style={({ pressed }) => ({ marginHorizontal: 16, marginBottom: 12, opacity: pressed ? 0.9 : 1 })}>
      <Card style={{ padding: 14 }}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{
            width: 40, height: 40, borderRadius: radius.control, backgroundColor: C.iconBox,
            alignItems: "center", justifyContent: "center",
          }}>
            <Icon color={C.navActiveText} size={19} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ color: C.heading, fontWeight: "800", fontSize: 15, flex: 1 }} numberOfLines={2}>
                {item.title}
              </Text>
              <SaveButton item={item} onToggle={onSave} C={C} />
            </View>
            {item.organization ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 }}>
                <Building2 color={C.muted} size={12} />
                <Text style={{ color: C.muted, fontSize: 13, flex: 1 }} numberOfLines={1}>{item.organization}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
          <MatchPill match={item.match} />
          <EligibilityPill match={item.match} />
          <ApplicationPill status={item.application?.status} />
          <DeadlineBadge deadline={item.deadline} />
        </View>
        {item.match?.reasons?.[0] ? (
          <Text style={{ color: C.muted, fontSize: 12.5, marginTop: 6 }} numberOfLines={1}>{item.match.reasons[0]}</Text>
        ) : null}
        <View style={{ gap: 5, marginTop: 10 }}>
          {item.location ? <MetaRow icon={MapPin} text={item.location} C={C} /> : null}
          {dl ? <MetaRow icon={Calendar} text={`Deadline ${dl.date}`} C={C} /> : null}
        </View>
        {typeLine ? (
          <Text style={{ color: C.text, fontSize: 12.5, fontWeight: "600", marginTop: 8 }}>{typeLine}</Text>
        ) : null}
        {item.description ? (
          <Text style={{ color: C.muted, fontSize: 12.5, marginTop: 6, lineHeight: 18 }} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}
        <OriginalPostLink listing={item} style={{ marginTop: 10 }} />
      </Card>
    </Pressable>
  );
};

// My applications / Career profile, as on the web sidebar's Career group.
const QuickLink = ({ icon: Icon, title, text, onPress, C }: {
  icon: LucideIcon; title: string; text: string; onPress: () => void; C: Palette;
}) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
    style={({ pressed }) => ({
      flex: 1, flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 10, paddingHorizontal: 10,
      borderRadius: radius.card, borderWidth: 1, borderColor: C.border,
      backgroundColor: pressed ? C.navHover : C.surface,
    })}>
    <View style={{
      width: 32, height: 32, borderRadius: 10, backgroundColor: C.iconBox, alignItems: "center", justifyContent: "center",
    }}>
      <Icon color={C.navActiveText} size={16} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={{ color: C.heading, fontWeight: "700", fontSize: 12.5 }} numberOfLines={1}>{title}</Text>
      <Text style={{ color: C.muted, fontSize: 11 }} numberOfLines={1}>{text}</Text>
    </View>
  </Pressable>
);

// One list of the Career tab: published listings of `kind` (GET
// /api/listings, same params as the web: includeExpired=true for closed ones,
// past=true for past events), best match first.
export default function ListingsScreen({ kind, navigation }: { kind: ListingKind; navigation: any }) {
  const { C, isDark } = useTheme();
  const noun = NOUNS[kind];
  const isEvent = kind === "event";

  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  // Events: Upcoming (default) or Past.
  const [past, setPast] = useState(false);
  // Jobs/scholarships: also list ones whose deadline has passed.
  const [showClosed, setShowClosed] = useState(false);
  // "Best match" order (on by default) and "Saved" only, as on the web.
  const [byMatch, setByMatch] = useState(true);
  const [savedOnly, setSavedOnly] = useState(false);
  // Only a pull shows the refresh spinner, not a search or filter change.
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<Listing[]>([]);
  // Server rows read so far.
  const [fetched, setFetched] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Responses for an older search/refresh are dropped.
  const requestRef = useRef(0);
  // Scholarships: MS abroad or For your BS (never mixed). Final-year students
  // and those planning a Master's start on MS abroad.
  const [schType, setSchType] = useState<"ms_abroad" | "bs_funding" | null>(kind === "scholarship" ? null : "bs_funding");
  useEffect(() => {
    if (kind !== "scholarship" || schType) return;
    apiGetCareerProfile()
      .then(({ data }) => {
        const p = data?.profile;
        setSchType(p?.planningMsAbroad || (p?.semester ?? 0) >= 7 ? "ms_abroad" : "bs_funding");
      })
      .catch(() => setSchType("bs_funding"));
  }, [kind, schType]);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);

  const pastView = isEvent && past;
  const closedToo = !isEvent && showClosed;

  // Reads one server page from `offset`.
  const fetchFrom = useCallback(async (offset: number) => {
    const { data } = await apiListListings({
      kind, limit: PAGE_SIZE, offset,
      ...(byMatch ? { sort: "match" as const } : {}),
      ...(savedOnly ? { saved: true } : {}),
      ...(kind === "scholarship" && schType ? { scholarshipType: schType } : {}),
      ...(query ? { search: query } : {}),
      ...(pastView ? { past: true } : {}),
      ...(closedToo ? { includeExpired: true } : {}),
    });
    const kept: Listing[] = data?.listings || [];
    return { kept, next: offset + kept.length, count: data?.total ?? 0 };
  }, [kind, query, pastView, closedToo, schType, byMatch, savedOnly]);

  const load = useCallback(async () => {
    const req = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const { kept, next, count } = await fetchFrom(0);
      if (req !== requestRef.current) return;
      setItems(kept);
      setFetched(next);
      setTotal(count);
    } catch (e) {
      if (req === requestRef.current) setError(errorMessage(e, `Couldn't load ${noun}s`));
    } finally {
      if (req === requestRef.current) setLoading(false);
    }
  }, [fetchFrom, noun]);

  useEffect(() => {
    if (kind === "scholarship" && !schType) return;
    load();
  }, [load, kind, schType]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (loading || loadingMore || fetched >= total) return;
    const req = requestRef.current;
    setLoadingMore(true);
    try {
      const { kept, next, count } = await fetchFrom(fetched);
      if (req !== requestRef.current) return;
      const seen = new Set(items.map((l) => l._id));
      setItems((prev) => [...prev, ...kept.filter((l) => !seen.has(l._id))]);
      setFetched(next);
      setTotal(count);
    } catch {
      // Scrolling again retries.
    } finally {
      setLoadingMore(false);
    }
  };

  const countLine = `${total} ${savedOnly ? "saved " : ""}${isEvent ? (pastView ? "past " : "upcoming ") : closedToo ? "" : "open "}${noun}${total === 1 ? "" : "s"}${query ? ` matching "${query}"` : ""}${byMatch ? ", best match first" : ""}`;

  // Save / unsave from the card; the server reminds before the date.
  const toggleSaved = async (l: Listing) => {
    const next = !l.saved;
    setItems((list) => (savedOnly && !next ? list.filter((x) => x._id !== l._id) : list.map((x) => (x._id === l._id ? { ...x, saved: next } : x))));
    try {
      await apiSaveListing(l._id, next);
      toast(next ? (l.kind === "event" ? "We'll remind you a day before." : "Saved. We'll remind you 3 days before the deadline.") : "Removed from saved");
    } catch (e) {
      setItems((list) => list.map((x) => (x._id === l._id ? { ...x, saved: !next } : x)));
      toast(errorMessage(e, "Couldn't save it"));
    }
  };

  // No match scores at all: the career profile is empty (web's nudge).
  const showNudge = !loading && items.length > 0 && items.every((l) => !l.match);

  // The detail screen shows the list item itself (no extra request).
  const openDetail = (item: Listing) => navigation.navigate("ListingDetail", { listing: item });
  const divider = <View style={{ width: 1, height: 22, backgroundColor: C.borderStrong, marginHorizontal: 4, alignSelf: "center", marginBottom: 6 }} />;

  const header = (
    <View style={{ paddingHorizontal: 16 }}>
      {kind === "scholarship" ? (
        <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
          {SCHOLARSHIP_TYPES.map((t) => {
            const on = schType === t.value;
            return (
              <Pressable key={t.value} onPress={() => setSchType(t.value)}
                accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}
                style={({ pressed }) => ({
                  flex: 1, paddingHorizontal: 12, paddingVertical: 9, borderRadius: radius.card, borderWidth: 1,
                  borderColor: on ? C.primary : C.borderStrong,
                  backgroundColor: on ? C.primary : pressed ? C.navHover : C.surface,
                })}>
                <Text style={{ color: on ? C.onPrimary : C.label, fontWeight: "800", fontSize: 13.5 }}>{t.label}</Text>
                <Text style={{ color: on ? C.onPrimary : C.muted, opacity: on ? 0.85 : 1, fontSize: 11.5 }} numberOfLines={2}>{t.hint}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {kind === "scholarship" && schType === "ms_abroad" ? (
        <MsPlanPanel onOpen={(id) => openListingById(navigation, id)} onProfile={() => navigation.navigate("CareerProfile")} />
      ) : null}
      {showNudge ? (
        <View style={{
          marginBottom: 12, padding: 12, borderRadius: radius.card, gap: 10,
          backgroundColor: C.infoBg, borderWidth: 1, borderColor: C.infoBorder,
        }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Sparkles color={C.info} size={16} style={{ marginTop: 1 }} />
            <Text style={{ color: C.text, fontSize: 13, flex: 1 }}>See how well each {noun} fits you, and what you're missing.</Text>
          </View>
          <Pressable onPress={() => navigation.navigate("CareerProfile")} accessibilityRole="button"
            style={({ pressed }) => ({
              alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.control,
              backgroundColor: pressed ? C.primaryHover : C.primary,
            })}>
            <Text style={{ color: C.onPrimary, fontWeight: "700", fontSize: 13 }}>Fill in your career profile</Text>
          </Pressable>
        </View>
      ) : null}
      {!isEvent ? (
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
          <QuickLink icon={ClipboardList} title="My applications" text="Track progress"
            onPress={() => navigation.navigate("MyApplications")} C={C} />
          <QuickLink icon={Target} title="Career profile" text="Better matches"
            onPress={() => navigation.navigate("CareerProfile")} C={C} />
        </View>
      ) : null}
      {!error && !loading ? (
        <Text style={{ color: C.muted, fontSize: 12, marginBottom: 8 }}>{countLine}</Text>
      ) : null}
      {error && items.length > 0 ? (
        <Text style={{ color: C.danger, fontSize: 12, marginBottom: 8 }}>{error}. Pull down to retry.</Text>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ paddingHorizontal: 16 }}>
        <View style={{
          flexDirection: "row", alignItems: "center", gap: 8,
          backgroundColor: C.surface, borderColor: C.border, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: 12,
        }}>
          <Search color={C.muted} size={16} />
          <TextInput value={search} onChangeText={setSearch} autoCorrect={false} returnKeyType="search"
            accessibilityLabel={`Search ${noun}s`}
            placeholder={PLACEHOLDERS[kind]}
            placeholderTextColor={C.placeholder}
            style={{ flex: 1, color: C.text, paddingVertical: 10, fontSize: 14 }} />
          {search ? (
            <Pressable onPress={() => setSearch("")} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <X color={C.muted} size={16} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 }}>
        {isEvent ? (
          <>
            <FilterChip label="Upcoming" active={!past} onPress={() => setPast(false)} />
            <FilterChip label="Past" active={past} onPress={() => setPast(true)} />
          </>
        ) : (
          <FilterChip label="Show closed" active={showClosed} onPress={() => setShowClosed((v) => !v)} />
        )}
        {divider}
        <FilterChip label="Best match" icon={Target} active={byMatch} onPress={() => setByMatch((v) => !v)} />
        <FilterChip label="Saved" icon={Bookmark} active={savedOnly} onPress={() => setSavedOnly((v) => !v)} />
      </ScrollView>

      {error && items.length === 0 ? (
        <View style={{ padding: 16 }}>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <AlertCircle color={C.danger} size={16} />
              <Text style={{ color: C.text, flex: 1 }}>{error}</Text>
            </View>
            <Pressable onPress={load} style={{ marginTop: 10 }}>
              <Text style={{ color: C.link, fontWeight: "700" }}>Try again</Text>
            </Pressable>
          </Card>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(l) => l._id}
          keyboardShouldPersistTaps="handled"
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={header}
          renderItem={({ item }) =>
            item.kind === "event"
              ? <EventCard item={item} C={C} onPress={() => openDetail(item)} onSave={toggleSaved} />
              : <ListingCard item={item} C={C} onPress={() => openDetail(item)} onSave={toggleSaved} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} tintColor={C.primary} />}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={C.primary} style={{ marginTop: 30 }} />
            ) : (
              <EmptyState icon={ICONS[kind]}
                title={savedOnly ? `No saved ${noun}s` : query ? `No ${noun}s found`
                  : isEvent ? (past ? "No past events" : "No upcoming events")
                  : showClosed ? `No ${noun}s posted yet` : `No open ${noun}s right now`}
                description={savedOnly ? `Tap the bookmark on a ${noun} to save it and get a reminder.` : query ? "Try a different search."
                  : !isEvent && !showClosed ? 'Tap "Show closed" to see past ones, or pull down to refresh.'
                  : "Pull down to refresh."} />
            )
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator color={C.muted} style={{ marginVertical: 12 }} /> : null}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 76 }}
        />
      )}

      {/* Career Assistant floats over the list, as on the web. */}
      <Pressable
        onPress={() => navigation.navigate("CareerAssistant", { tab: kind, scholarshipType: schType })}
        accessibilityRole="button" accessibilityLabel="Career Assistant"
        style={({ pressed }) => ({
          position: "absolute", right: 16, bottom: 12,
          flexDirection: "row", alignItems: "center", gap: 7,
          paddingHorizontal: 16, height: 46, borderRadius: 23,
          backgroundColor: pressed ? C.primaryHover : C.primary,
          shadowColor: isDark ? "#000000" : C.primary, shadowOpacity: isDark ? 0.5 : 0.35,
          shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8,
        })}>
        <Sparkles color={C.onPrimary} size={17} />
        <Text style={{ color: C.onPrimary, fontWeight: "800", fontSize: 14 }}>Career Assistant</Text>
      </Pressable>
    </View>
  );
}
