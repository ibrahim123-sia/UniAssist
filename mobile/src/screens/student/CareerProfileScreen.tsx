import React, { useEffect, useState } from "react";
import { View, Text, ScrollView, Switch, ActivityIndicator } from "react-native";
import { useTheme } from "../../hooks/useTheme";
import { Card } from "../../components/Card";
import { Input } from "../../components/Input";
import { Button } from "../../components/Button";
import { FilterChip } from "../../components/FilterChip";
import { apiGetCareerProfile, apiSaveCareerProfile } from "../../api/career";
import { errorMessage } from "../../api/client";
import { toast } from "../../utils/toast";

// Career profile on the phone (the web page also takes a CV upload): what the
// match score, eligibility check and MS plan are worked out from.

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
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={{ color: C.heading, fontWeight: "700" }}>Profile {percent}% complete</Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: C.surfaceMuted, marginTop: 8 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: C.primary, width: `${percent}%` }} />
        </View>
        <Text style={{ color: C.muted, fontSize: 11, marginTop: 6 }}>Upload your CV from the web app to add the skills in it.</Text>
      </Card>
      <Card style={{ marginTop: 12 }}>
        <Input label="Semester (1-8)" value={semester} onChangeText={setSemester} keyboardType="number-pad" maxLength={2} />
        <Input label="CGPA (out of 4)" value={cgpa} onChangeText={setCgpa} keyboardType="decimal-pad" maxLength={4} />
        <Input label="Work experience (years)" value={exp} onChangeText={setExp} keyboardType="decimal-pad" maxLength={4} />
        <Input label="Skills (comma separated)" value={skills} onChangeText={setSkills} placeholder="Python, React, SQL" />
        <Input label="Interests (comma separated)" value={interests} onChangeText={setInterests} placeholder="AI, Web development" />
        {label("Where you'd work")}
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {CITIES.map((c) => <FilterChip key={c} label={c} active={cities.includes(c)} onPress={() => setCities(toggle(cities, c))} />)}
        </View>
        {label("What you're looking for")}
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {JOB_TYPES.map((t) => <FilterChip key={t} label={t} active={jobTypes.includes(t)} onPress={() => setJobTypes(toggle(jobTypes, t))} />)}
        </View>
      </Card>
      <Card style={{ marginTop: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <Text style={{ color: C.heading, fontWeight: "700" }}>Planning a Master's abroad</Text>
          <Switch value={ms} onValueChange={setMs} />
        </View>
        {ms ? (
          <>
            <Input label="Field you want to study" value={msField} onChangeText={setMsField} placeholder="e.g. Data Science" />
            {label("Countries")}
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {COUNTRIES.map((c) => <FilterChip key={c} label={c} active={countries.includes(c)} onPress={() => setCountries(toggle(countries, c))} />)}
            </View>
          </>
        ) : null}
        {label("English test")}
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          <FilterChip label="Not taken" active={!test} onPress={() => setTest(null)} />
          {TESTS.map((t) => <FilterChip key={t} label={t} active={test === t} onPress={() => setTest(t)} />)}
        </View>
        {test ? <Input label={`${test} overall score`} value={score} onChangeText={setScore} keyboardType="decimal-pad" maxLength={5} /> : null}
      </Card>
      <Button title="Save profile" onPress={save} loading={saving} style={{ marginTop: 14 }} />
    </ScrollView>
  );
}
