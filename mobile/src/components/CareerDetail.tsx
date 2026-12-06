import React, { useState } from "react";
import { View, Text, Pressable, ActivityIndicator } from "react-native";
import { Check, X, Bookmark, BookmarkCheck, Sparkles, Mic, Target, PenLine } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";
import { Card } from "./Card";
import { MatchPill, EligibilityPill } from "./CareerParts";
import type { Listing } from "../api/listings";
import { APPLICATION_STEPS, apiSaveListing, apiSaveApplication, apiAssist, plainText } from "../api/career";
import { errorMessage } from "../api/client";
import { toast } from "../utils/toast";

// Career extras on a listing's detail screen (students): why it matches,
// save, track the application, AI drafts and the Career Assistant.
const DRAFTS: Record<string, { task: string; label: string }[]> = {
  job: [
    { task: "cover_letter", label: "Cover letter" },
    { task: "cv_tips", label: "Tailor my CV" },
    { task: "checklist", label: "Checklist" },
  ],
  scholarship: [
    { task: "sop", label: "SOP outline" },
    { task: "checklist", label: "Documents" },
    { task: "cv_tips", label: "Tailor my CV" },
  ],
};

const Chip = ({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: React.ReactNode }) => {
  const { C } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }}
      style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill,
        borderWidth: 1, borderColor: active ? C.primary : C.borderStrong, backgroundColor: active ? C.primary : C.surface, marginRight: 6, marginBottom: 6 }}>
      {icon}
      <Text style={{ color: active ? C.onPrimary : C.label, fontSize: 12, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
};

export const CareerDetail: React.FC<{ listing: Listing; navigation: any }> = ({ listing, navigation }) => {
  const { C } = useTheme();
  const [saved, setSaved] = useState(!!listing.saved);
  const [status, setStatus] = useState<string | null>(listing.application?.status || null);
  const [draft, setDraft] = useState<{ label: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const m = listing.match;
  const event = listing.kind === "event";

  const toggleSave = async () => {
    try {
      await apiSaveListing(listing._id, !saved);
      setSaved(!saved);
      toast(!saved ? "Saved. You'll get a reminder before the date." : "Removed from saved");
    } catch (e) {
      toast(errorMessage(e, "Couldn't save"));
    }
  };

  const track = async (value: string) => {
    setBusy("track");
    try {
      await apiSaveApplication(listing._id, { status: value });
      setStatus(value);
      toast(value === "applied" ? "Marked as applied. We'll remind you to follow up." : "Tracker updated");
    } catch (e) {
      toast(errorMessage(e, "Couldn't update"));
    } finally {
      setBusy(null);
    }
  };

  const makeDraft = async (task: string, label: string) => {
    setBusy(task);
    try {
      const { data } = await apiAssist(listing._id, task);
      setDraft({ label, text: plainText(data.text) });
    } catch (e) {
      toast(errorMessage(e, "The AI couldn't help right now"));
    } finally {
      setBusy(null);
    }
  };

  const assistant = (mode: string) =>
    navigation.navigate("CareerAssistant", { tab: listing.kind, listing: { id: listing._id, title: listing.title }, mode, at: Date.now() });

  return (
    <>
      <Card style={{ marginTop: 12 }}>
        {m ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <Text style={{ color: C.heading, fontWeight: "700", fontSize: 14 }}>How well it fits you</Text>
              <MatchPill match={m} />
              <EligibilityPill match={m} />
            </View>
            {m.reasons.map((r) => (
              <View key={r} style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                <Check color={C.success} size={14} />
                <Text style={{ color: C.text, fontSize: 13, flex: 1 }}>{r}</Text>
              </View>
            ))}
            {m.missing.map((r) => (
              <View key={r} style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                <X color={C.danger} size={14} />
                <Text style={{ color: C.text, fontSize: 13, flex: 1 }}>{r}</Text>
              </View>
            ))}
          </>
        ) : (
          <Text style={{ color: C.muted, fontSize: 13 }}>Fill in your career profile (Profile tab) to see how well this fits you.</Text>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12 }}>
          <Chip label={saved ? (event ? "Reminder on" : "Saved") : event ? "Remind me" : "Save"} active={saved} onPress={toggleSave}
            icon={saved ? <BookmarkCheck color={C.onPrimary} size={13} /> : <Bookmark color={C.label} size={13} />} />
          <Chip label={event ? "How to prepare" : "Prepare me"} onPress={() => assistant("prepare")} icon={<Target color={C.label} size={13} />} />
          {!event ? <Chip label="Mock interview" onPress={() => assistant("interview")} icon={<Mic color={C.label} size={13} />} /> : null}
        </View>
      </Card>

      {!event ? (
        <Card style={{ marginTop: 12 }}>
          <Text style={{ color: C.heading, fontWeight: "700", fontSize: 14, marginBottom: 8 }}>Track your application</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {APPLICATION_STEPS.map((s) => (
              <Chip key={s.value} label={s.label} active={status === s.value} onPress={() => track(s.value)} />
            ))}
            {busy === "track" ? <ActivityIndicator color={C.muted} /> : null}
          </View>
        </Card>
      ) : null}

      {DRAFTS[listing.kind] ? (
        <Card style={{ marginTop: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Sparkles color={C.primary} size={14} />
            <Text style={{ color: C.heading, fontWeight: "700", fontSize: 14 }}>Help me apply</Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {DRAFTS[listing.kind].map((d) => (
              <Chip key={d.task} label={busy === d.task ? "Writing…" : d.label} onPress={() => makeDraft(d.task, d.label)}
                icon={<PenLine color={C.label} size={13} />} />
            ))}
          </View>
          {draft ? (
            <View style={{ marginTop: 8, padding: 10, borderRadius: 12, backgroundColor: C.surfaceMuted }}>
              <Text style={{ color: C.heading, fontWeight: "700", fontSize: 12, marginBottom: 4 }}>{draft.label}</Text>
              <Text selectable style={{ color: C.text, fontSize: 13, lineHeight: 19 }}>{draft.text}</Text>
              <Text style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>AI draft: check it and add your own details. Long-press to copy.</Text>
            </View>
          ) : null}
        </Card>
      ) : null}
    </>
  );
};
