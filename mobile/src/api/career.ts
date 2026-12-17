import client, { SLOW_REQUEST_TIMEOUT } from "./client";

// Career features shared with the web: profile, saving, application tracker,
// AI apply help and the Career Assistant.

export type ApplicationStatus = "preparing" | "applied" | "interview" | "offer" | "rejected" | "withdrawn";

export const APPLICATION_STEPS: { value: ApplicationStatus; label: string }[] = [
  { value: "preparing", label: "Preparing" },
  { value: "applied", label: "Applied" },
  { value: "interview", label: "Interview" },
  { value: "offer", label: "Offer" },
  { value: "rejected", label: "Not selected" },
  { value: "withdrawn", label: "Withdrawn" },
];
export const applicationLabel = (s?: string | null) => APPLICATION_STEPS.find((x) => x.value === s)?.label || s || "";

export interface CareerProfile {
  semester: number | null;
  cgpa: number | null;
  skills: string[];
  interests: string[];
  preferredCities: string[];
  jobTypes: string[];
  englishTest: string | null;
  englishScore: number | null;
  workExperienceYears: number | null;
  planningMsAbroad: boolean;
  msField: string | null;
  targetCountries: string[];
  cvFileName?: string | null;
  cvSkills?: string[];
}

export const apiGetCareerProfile = () => client.get("/api/career/profile");
export const apiSaveCareerProfile = (profile: Partial<CareerProfile>) => client.put("/api/career/profile", profile);
// The CV is read for skills on the server and not stored (same as the web).
// RN's FormData takes { uri, name, type } in place of a Blob.
export const apiUploadCv = (file: { uri: string; name: string; type: string }) => {
  const form = new FormData();
  form.append("cv", file as any);
  return client.post("/api/career/cv", form, { headers: { "Content-Type": "multipart/form-data" } });
};
export const apiRemoveCv = () => client.delete("/api/career/cv");

export const apiSaveListing = (id: string, saved: boolean) =>
  saved ? client.post(`/api/listings/${id}/save`, {}) : client.delete(`/api/listings/${id}/save`);

export const apiListApplications = () => client.get("/api/applications");
export const apiSaveApplication = (listingId: string, changes: Record<string, unknown>) =>
  client.put(`/api/applications/${listingId}`, changes);

export const apiAssist = (listingId: string, task: string, language = "english") =>
  client.post(`/api/listings/${listingId}/assist`, { task, language }, { timeout: SLOW_REQUEST_TIMEOUT });

export type AssistantMode = "chat" | "prepare" | "interview" | "review";
export interface AssistantAction {
  type: "open_listing" | "save" | "track" | "draft" | "calendar" | "apply_link" | "start_interview";
  listingId?: string;
  listingTitle?: string;
  task?: string;
  status?: ApplicationStatus;
  label?: string;
}
export const apiAskAssistant = (body: {
  tab: "job" | "scholarship" | "event";
  mode: AssistantMode;
  listingId?: string;
  scholarshipType?: string;
  messages: { role: "user" | "assistant"; content: string }[];
}) => client.post("/api/assistant", body, { timeout: SLOW_REQUEST_TIMEOUT });

export const apiGetListing = (id: string) => client.get(`/api/listings/${id}`);

// The assistant and drafts answer in markdown; the app shows plain text.
export const plainText = (md: string) =>
  String(md || "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)\*(\S[^*]*?)\*/g, "$1$2")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/^---+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
