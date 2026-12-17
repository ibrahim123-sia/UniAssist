import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, Alert, ActivityIndicator, Pressable } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import NetInfo from "@react-native-community/netinfo";
import * as DocumentPicker from "expo-document-picker";
import { Paperclip, X, Upload, Check, Send } from "lucide-react-native";
import { Card } from "../../components/Card";
import { radius, type Palette } from "../../theme/palette";
import { Button } from "../../components/Button";
import { Input } from "../../components/Input";
import { FilterChip } from "../../components/FilterChip";
import { useTheme } from "../../hooks/useTheme";
import { apiCreateIssue, apiListDepartments } from "../../api/issue";
import { errorMessage } from "../../api/client";
import { fetchMyIssues } from "../../redux/slices/issueSlice";
import { enqueue } from "../../redux/slices/outboxSlice";
import type { AppDispatch, RootState } from "../../redux/store";

// Same values and labels as the web form; the server lowercases the value.
const CATEGORIES: [string, string][] = [
  ["finance", "Fees and finance"],
  ["academics", "Academics and exams"],
  ["IT", "IT, email and portals"],
  ["administrative", "Admin and documents"],
  ["hostel", "Hostel"],
  ["library", "Library"],
  ["other", "Something else"],
];
const MAX_TITLE_CHARS = 200;
const MAX_DESCRIPTION_CHARS = 5000;
const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Exactly what the server accepts (no SVG, no HEIC).
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"];
const EXT_TYPES: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
};

interface Attachment { uri: string; name: string; type: string; size?: number }

export default function NewIssueScreen({ navigation }: any) {
  const { C } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const userId = useSelector((s: RootState) => s.auth.user?._id);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("other");
  const [departments, setDepartments] = useState<any[]>([]);
  const [deptLoading, setDeptLoading] = useState(true);
  const [deptError, setDeptError] = useState<string | null>(null);
  const [departmentId, setDepartmentId] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadDepartments = async () => {
    setDeptLoading(true);
    setDeptError(null);
    try {
      const { data } = await apiListDepartments();
      const list = (data?.departments || []).filter((d: any) => d.isActive !== false);
      setDepartments(list);
    } catch (e) {
      setDeptError(errorMessage(e, "Couldn't load departments"));
    } finally {
      setDeptLoading(false);
    }
  };

  useEffect(() => { loadDepartments(); }, []);

  const pickFiles = async () => {
    if (files.length >= MAX_FILES) return Alert.alert(`Max ${MAX_FILES} files`);
    const r = await DocumentPicker.getDocumentAsync({
      type: ALLOWED_TYPES, multiple: true, copyToCacheDirectory: true,
    });
    if (r.canceled || !r.assets?.length) return;
    const next = [...files];
    const skipped: string[] = [];
    for (const a of r.assets) {
      const ext = a.name.split(".").pop()?.toLowerCase() || "";
      const type = (a.mimeType && ALLOWED_TYPES.includes(a.mimeType) ? a.mimeType : EXT_TYPES[ext]) || "";
      if (!type) { skipped.push(`${a.name}: only PDF, JPG, PNG, GIF or WebP`); continue; }
      if (a.size && a.size > MAX_FILE_BYTES) { skipped.push(`${a.name}: larger than 5MB`); continue; }
      if (next.length >= MAX_FILES) { skipped.push(`${a.name}: max ${MAX_FILES} files`); continue; }
      next.push({ uri: a.uri, name: a.name, type, size: a.size });
    }
    setFiles(next);
    if (skipped.length) Alert.alert("Some files were skipped", skipped.join("\n"));
  };

  const onSubmit = async () => {
    const t = title.trim();
    const d = description.trim();
    if (!t || !d) return Alert.alert("Add a short title and the details");
    if (!departmentId) return Alert.alert("Choose a department", "Pick who should handle it in step 2.");
    if (t.length > MAX_TITLE_CHARS) return Alert.alert(`Title must be at most ${MAX_TITLE_CHARS} characters`);
    if (d.length > MAX_DESCRIPTION_CHARS) {
      return Alert.alert(`Description must be at most ${MAX_DESCRIPTION_CHARS} characters`);
    }
    setSubmitting(true);

    const net = await NetInfo.fetch();
    if (!net.isConnected || net.isInternetReachable === false) {
      setSubmitting(false);
      if (!userId) return Alert.alert("You're offline", "Try again when you're online.");
      if (files.length) {
        return Alert.alert("You're offline", "Issues with attachments can't be queued. Remove the attachments or try again when you're online.");
      }
      dispatch(enqueue({
        id: `local-${Date.now()}`,
        kind: "issue",
        userId,
        payload: { title: t, description: d, category, departmentId },
        createdAt: new Date().toISOString(),
      }));
      Alert.alert("Saved offline", "It will be sent as soon as you're back online.");
      navigation.goBack();
      return;
    }

    const form = new FormData();
    form.append("title", t);
    form.append("description", d);
    form.append("category", category);
    form.append("departmentId", departmentId);
    // RN's FormData takes { uri, name, type } in place of a Blob.
    files.forEach((f) => form.append("attachments", { uri: f.uri, name: f.name, type: f.type } as any));
    try {
      const { data } = await apiCreateIssue(form);
      dispatch(fetchMyIssues());
      if (data?.issue?._id) navigation.replace("IssueDetail", { id: data.issue._id });
      else navigation.goBack();
    } catch (e) {
      Alert.alert("Couldn't submit", errorMessage(e));
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled">
      <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19, marginBottom: 12 }}>
        Tell the university what's wrong. Pick the right department so it reaches the right team.
      </Text>

      <Card>
        <StepTitle n={1} title="What's the problem?" C={C} />
        <Input label="Short title" value={title} onChangeText={setTitle} maxLength={MAX_TITLE_CHARS}
          placeholder="e.g. Fee voucher shows the wrong amount" />
        <Input label="Details" value={description} onChangeText={setDescription} multiline
          maxLength={MAX_DESCRIPTION_CHARS} placeholder="What happened, when, and what you've already tried."
          hint="Add your roll number, course code or voucher number if it helps them find your case."
          style={{ height: 130, textAlignVertical: "top" }} />
      </Card>

      <Card style={{ marginTop: 12 }}>
        <StepTitle n={2} title="Who should handle it?" C={C} />
        <Text style={{ color: C.label, fontSize: 13, fontWeight: "600", marginBottom: 8 }}>Department</Text>
        {deptLoading ? (
          <ActivityIndicator style={{ alignSelf: "flex-start", marginBottom: 14 }} color={C.primary} />
        ) : deptError ? (
          <Pressable onPress={loadDepartments} style={{ marginBottom: 14 }}>
            <Text style={{ color: C.danger }}>{deptError}. Tap to retry.</Text>
          </Pressable>
        ) : departments.length === 0 ? (
          <Text style={{ color: C.muted, marginBottom: 14 }}>
            No departments are set up yet. Please contact the administration.
          </Text>
        ) : (
          <View accessibilityRole="radiogroup" style={{ gap: 6, marginBottom: 14 }}>
            {departments.map((d) => {
              const on = departmentId === d._id;
              return (
                <Pressable key={d._id} onPress={() => setDepartmentId(d._id)}
                  accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={d.name}
                  style={({ pressed }) => ({
                    flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12,
                    borderRadius: radius.control, borderWidth: 1,
                    borderColor: on ? C.primary : C.border,
                    backgroundColor: on ? C.navActiveBg : pressed ? C.navHover : C.surface,
                  })}>
                  <View style={{
                    width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center",
                    borderWidth: on ? 0 : 1.5, borderColor: C.borderStrong, backgroundColor: on ? C.primary : "transparent",
                  }}>
                    {on ? <Check color={C.onPrimary} size={13} strokeWidth={3} /> : null}
                  </View>
                  <Text style={{ color: C.heading, fontSize: 14, fontWeight: on ? "700" : "500", flex: 1 }}>{d.name}</Text>
                  {d.code ? <Text style={{ color: C.muted, fontSize: 11.5, fontWeight: "700" }}>{d.code}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        )}
        <Text style={{ color: C.label, fontSize: 13, fontWeight: "600", marginBottom: 8 }}>Type of problem</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {CATEGORIES.map(([value, label]) => (
            <FilterChip key={value} label={label} active={category === value} onPress={() => setCategory(value)} />
          ))}
        </View>
        <Text style={{ color: C.muted, fontSize: 12, marginTop: 6, lineHeight: 17 }}>
          Not sure which department?{" "}
          <Text style={{ color: C.link, fontWeight: "700" }} onPress={() => navigation.navigate("StudentTabs", { screen: "Chats" })}>
            Describe it in chat
          </Text>{" "}
          and UniAssist will suggest one and register it for you.
        </Text>
      </Card>

      <Card style={{ marginTop: 12 }}>
        <StepTitle n={3} title="Attachments" optional C={C} />
        <Text style={{ color: C.muted, fontSize: 12, marginBottom: 10 }}>
          Screenshots or documents: PDF, JPEG, PNG, GIF or WebP. Up to {MAX_FILES} files, 5 MB each.
        </Text>
        {files.map((f) => (
          <View key={f.uri} style={{
            flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6, padding: 8,
            borderRadius: radius.control, backgroundColor: C.surfaceMuted, borderWidth: 1, borderColor: C.border,
          }}>
            <Paperclip color={C.muted} size={14} />
            <Text style={{ color: C.text, fontSize: 12.5, flex: 1 }} numberOfLines={1}>
              {f.name}{f.size ? ` (${Math.round(f.size / 1024)} KB)` : ""}
            </Text>
            <Pressable onPress={() => setFiles((l) => l.filter((x) => x.uri !== f.uri))} hitSlop={8}
              accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`}>
              <X color={C.danger} size={16} />
            </Pressable>
          </View>
        ))}
        {files.length < MAX_FILES && (
          <Button title="Add files" variant="secondary" onPress={pickFiles}
            icon={<Upload color={C.label} size={15} />} style={{ alignSelf: "flex-start" }} />
        )}
      </Card>

      {deptLoading || deptError || departments.length > 0 ? (
        <>
          <Button title="Send to department" onPress={onSubmit} loading={submitting}
            loadingTitle={files.length ? "Uploading & sending…" : "Sending…"}
            icon={<Send color={C.onPrimary} size={16} />}
            disabled={deptLoading} style={{ marginTop: 16 }} />
          <Text style={{ color: C.muted, fontSize: 12, textAlign: "center", marginTop: 8 }}>
            You'll get a notification when they reply.
          </Text>
        </>
      ) : null}
    </ScrollView>
  );
}

// "1  What's the problem?" heading of a form card, as on the web.
const StepTitle = ({ n, title, optional, C }: { n: number; title: string; optional?: boolean; C: Palette }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 14 }}>
    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: C.onPrimary, fontSize: 12, fontWeight: "800" }}>{n}</Text>
    </View>
    <Text style={{ color: C.heading, fontSize: 15, fontWeight: "800" }}>
      {title}{optional ? <Text style={{ color: C.muted, fontWeight: "500" }}> (optional)</Text> : null}
    </Text>
  </View>
);
