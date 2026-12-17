import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, Switch, ActivityIndicator, Pressable, Alert } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { FileText, Upload, Trash2, Briefcase, Plane } from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { radius, type Palette } from "../../theme/palette";
import { useTheme } from "../../hooks/useTheme";
import { Card } from "../../components/Card";
import { Input } from "../../components/Input";
import { Button } from "../../components/Button";
import { FilterChip } from "../../components/FilterChip";
import { apiGetCareerProfile, apiSaveCareerProfile, apiUploadCv, apiRemoveCv } from "../../api/career";
import { errorMessage } from "../../api/client";
import { toast } from "../../utils/toast";

// Career profile, the same sections as the web page: what the match score,
// eligibility check and MS plan are worked out from.

const CV_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
];

// Card heading with its icon and one line of why, as on the web.
const SectionTitle = ({ icon: Icon, title, text, C }: { icon: LucideIcon; title: string; text: string; C: Palette }) => (
  <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: C.iconBox, alignItems: "center", justifyContent: "center" }}>
      <Icon color={C.navActiveText} size={17} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={{ color: C.heading, fontWeight: "800", fontSize: 15 }}>{title}</Text>
      <Text style={{ color: C.muted, fontSize: 12, marginTop: 1 }}>{text}</Text>
    </View>
  </View>
);

const CITIES = ["Karachi", "Lahore", "Islamabad", "Hyderabad", "Remote"];
const JOB_TYPES = ["Internship", "Full-time", "Part-time", "Remote", "Contract"];
const COUNTRIES = ["USA", "United Kingdom", "Germany", "Europe", "Canada", "Australia", "China", "Turkey", "South Korea", "Japan"];
const TESTS = ["IELTS", "TOEFL", "PTE", "Duolingo"];

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export default function CareerProfileScreen({ navigation }: any) {
  const { C } = useTheme();
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [percent, setPercent] = useState(0);
  const [semester, setSemester] = useState("");
  const [cgpa, setCgpa] = useState("");
  const [skills, setSkills] = useState("");
  const [interests, setInterests] = useState("");
  const [cities, setCities] = useState<string[]>([]);
  const [jobTypes, setJobTypes] = useState<string[]>([]);
  const [ms, setMs] = useState(false);
  const [msField, setMsField] = useState("");
  const [countries, setCountries] = useState<string[]>([]);
  const [test, setTest] = useState<string | null>(null);
  const [score, setScore] = useState("");
  const [exp, setExp] = useState("");
  const [cvName, setCvName] = useState<string | null>(null);
  const [cvSkills, setCvSkills] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const apply = (data: any) => {
    const p = data.profile;
    setPercent(data.completeness?.percent ?? 0);
    setSemester(p.semester != null ? String(p.semester) : "");
    setCgpa(p.cgpa != null ? String(p.cgpa) : "");
    setSkills((p.skills || []).join(", "));
    setInterests((p.interests || []).join(", "));
    setCities(p.preferredCities || []);
    setJobTypes(p.jobTypes || []);
    setMs(!!p.planningMsAbroad);
    setMsField(p.msField || "");
    setCountries(p.targetCountries || []);
    setTest(p.englishTest || null);
    setScore(p.englishScore != null ? String(p.englishScore) : "");
    setExp(p.workExperienceYears != null ? String(p.workExperienceYears) : "");
    setCvName(p.cvFileName || null);
    setCvSkills(p.cvSkills || []);
  };

  const pickCv = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: CV_TYPES, copyToCacheDirectory: true });
    const a = r.canceled ? null : r.assets?.[0];
    if (!a) return;
    if (a.size && a.size > 5 * 1024 * 1024) return Alert.alert("CV must be under 5MB.");
    const ext = a.name.split(".").pop()?.toLowerCase();
    const type = a.mimeType && CV_TYPES.includes(a.mimeType) ? a.mimeType
      : ext === "pdf" ? CV_TYPES[0] : ext === "docx" ? CV_TYPES[1] : ext === "txt" ? CV_TYPES[2] : "";
    if (!type) return Alert.alert("Unsupported file", "Upload a PDF, Word (.docx) or text file.");
    setUploading(true);
    try {
      const { data } = await apiUploadCv({ uri: a.uri, name: a.name, type });
      apply(data);
      toast(data.found?.length ? `Read your CV: found ${data.found.length} skills.` : "Read your CV, but found no skills we know. Add them below.");
    } catch (e) {
      toast(errorMessage(e, "Failed to read your CV"));
    } finally {
      setUploading(false);
    }
  };

  const removeCv = async () => {
    try {
      const { data } = await apiRemoveCv();
      apply(data);
      toast("CV removed");
    } catch (e) {
      toast(errorMessage(e, "Failed to remove your CV"));
    }
  };

  useEffect(() => {
    navigation.setOptions({ title: "Career profile" });
    apiGetCareerProfile()
      .then(({ data }) => apply(data))
      .catch((e) => toast(errorMessage(e, "Couldn't load your profile")))
      .finally(() => setLoaded(true));
  }, [navigation]);

  const save = async () => {
    setSaving(true);
    try {
      const num = (v: string) => (v.trim() === "" ? null : Number(v));
      const { data } = await apiSaveCareerProfile({
        semester: num(semester), cgpa: num(cgpa), workExperienceYears: num(exp),
        skills: list(skills), interests: list(interests), preferredCities: cities, jobTypes,
        planningMsAbroad: ms, msField: msField.trim() || null, targetCountries: countries,
        englishTest: test, englishScore: test ? num(score) : null,
      } as any);
      apply(data);
      toast("Profile saved. Your matches are updated.");
    } catch (e) {
      toast(errorMessage(e, "Couldn't save"));
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) return <ActivityIndicator color={C.primary} style={{ marginTop: 40 }} />;

  const label = (t: string) => <Text style={{ color: C.label, fontSize: 13, fontWeight: "600", marginBottom: 6 }}>{t}</Text>;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19, marginBottom: 12 }}>
        Used to match you to jobs, scholarships and events, and to check your eligibility. Only you and the AI helper see it.
      </Text>
      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: C.heading, fontWeight: "800" }}>Profile {percent}% complete</Text>
          <Text style={{ color: C.navActiveText, fontWeight: "800" }}>{percent}%</Text>
        </View>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: C.surfaceMuted, marginTop: 10 }}>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: C.primary, width: `${percent}%` }} />
        </View>
        <Text style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>
          {percent >= 100 ? "All set. See your matches on Jobs and Scholarships." : "The more you fill in, the better your match scores."}
        </Text>
      </Card>

      <Card style={{ marginTop: 12 }}>
        <SectionTitle icon={FileText} title="Your CV" text="Upload a PDF or Word file. We read the skills from it; the file itself isn't stored." C={C} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <Button title={uploading ? "Reading your CV…" : cvName ? "Upload a new CV" : "Upload CV"} variant="secondary"
            onPress={pickCv} loading={uploading} loadingTitle="Reading your CV…"
            icon={<Upload color={C.label} size={15} />} />
          {cvName ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
              <FileText color={C.muted} size={15} />
              <Text style={{ color: C.muted, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{cvName}</Text>
              <Pressable onPress={removeCv} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove CV">
                <Trash2 color={C.danger} size={15} />
              </Pressable>
            </View>
          ) : null}
        </View>
        {cvSkills.length ? (
          <View style={{ marginTop: 12 }}>
            <Text style={{ color: C.muted, fontSize: 12, marginBottom: 6 }}>Skills found in your CV (counted automatically):</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {cvSkills.map((sk) => (
                <View key={sk} style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, borderColor: C.borderStrong }}>
                  <Text style={{ color: C.pill, fontSize: 12 }}>{sk}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </Card>

      <Card style={{ marginTop: 12 }}>
        <SectionTitle icon={Briefcase} title="Studies and skills" text="For jobs, internships and events." C={C} />
        <Input label="Semester" value={semester} onChangeText={setSemester} keyboardType="number-pad" maxLength={2} placeholder="1-8" />
        <Input label="CGPA (out of 4)" value={cgpa} onChangeText={setCgpa} keyboardType="decimal-pad" maxLength={4} />
        <Input label="Work experience (years)" value={exp} onChangeText={setExp} keyboardType="decimal-pad" maxLength={4} />
        <Input label="Skills" value={skills} onChangeText={setSkills} placeholder="Python, React, SQL" hint="Separate them with commas." />
        <Input label="Interests" value={interests} onChangeText={setInterests} placeholder="e.g. AI, fintech, game development" hint="Separate them with commas." />
        {label("Preferred cities")}
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
          {CITIES.map((c) => <FilterChip key={c} label={c} active={cities.includes(c)} onPress={() => setCities(toggle(cities, c))} />)}
        </View>
        {label("Job types")}
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {JOB_TYPES.map((t) => <FilterChip key={t} label={t} active={jobTypes.includes(t)} onPress={() => setJobTypes(toggle(jobTypes, t))} />)}
        </View>
      </Card>

      <Card style={{ marginTop: 12 }}>
        <SectionTitle icon={Plane} title="Master's abroad" text="For the scholarship eligibility check and your MS plan." C={C} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <Text style={{ color: C.heading, fontWeight: "700", flex: 1 }}>I'm planning a Master's abroad</Text>
          <Switch value={ms} onValueChange={setMs} trackColor={{ true: C.primary, false: C.borderStrong }} thumbColor="#FFFFFF" />
        </View>
        {ms ? (
          <>
            <Input label="Field you want to study" value={msField} onChangeText={setMsField} placeholder="e.g. Data Science" />
            {label("Target countries")}
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
              {COUNTRIES.map((c) => <FilterChip key={c} label={c} active={countries.includes(c)} onPress={() => setCountries(toggle(countries, c))} />)}
            </View>
          </>
        ) : null}
        {label("English test")}
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          <FilterChip label="Not taken" active={!test} onPress={() => setTest(null)} />
          {TESTS.map((t) => <FilterChip key={t} label={t} active={test === t} onPress={() => setTest(t)} />)}
        </View>
        {test ? <Input label="Overall score" value={score} onChangeText={setScore} keyboardType="decimal-pad" maxLength={5} /> : null}
      </Card>
      <Button title="Save profile" onPress={save} loading={saving} loadingTitle="Saving…" style={{ marginTop: 14 }} />
    </ScrollView>
  );
}
