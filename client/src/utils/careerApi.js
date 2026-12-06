import axios from "./axios";

// Student career features: profile, CV, saved listings, recommendations,
// MS-abroad plan, AI help to apply, live job search. Each call returns the
// server's JSON, or { success: false, message } on failure.

const auth = (token) => ({ headers: { Authorization: token } });

const run = async (request, fallback) => {
  try {
    const { data } = await request();
    return data;
  } catch (error) {
    return {
      success: false,
      status: error.response?.status,
      message:
        error.response?.data?.message ||
        (error.code === "ERR_NETWORK" ? "Network error. Is the server running?" : fallback),
    };
  }
};

export const getCareerProfile = (token) =>
  run(() => axios.get("/api/career/profile", auth(token)), "Failed to load your profile");

export const saveCareerProfile = (token, profile) =>
  run(() => axios.put("/api/career/profile", profile, auth(token)), "Failed to save your profile");

export const uploadCv = (token, file) => {
  const form = new FormData();
  form.append("cv", file);
  return run(() => axios.post("/api/career/cv", form, auth(token)), "Failed to read your CV");
};

export const removeCv = (token) =>
  run(() => axios.delete("/api/career/cv", auth(token)), "Failed to remove your CV");

export const setSaved = (token, id, saved) =>
  run(
    () => (saved ? axios.post(`/api/listings/${id}/save`, {}, auth(token)) : axios.delete(`/api/listings/${id}/save`, auth(token))),
    "Failed to update"
  );

export const getListing = (token, id) =>
  run(() => axios.get(`/api/listings/${id}`, auth(token)), "Failed to load");

export const getRecommended = (token, kind, limit = 4) =>
  run(() => axios.get(`/api/listings/recommended?kind=${kind}&limit=${limit}`, auth(token)), "Failed to load recommendations");

export const getMsPlan = (token) =>
  run(() => axios.get("/api/listings/ms-plan", auth(token)), "Failed to load your plan");

export const askAssist = (token, id, task, language) =>
  run(() => axios.post(`/api/listings/${id}/assist`, { task, language }, auth(token)), "The AI couldn't help right now");

export const liveStatus = (token) =>
  run(() => axios.get("/api/listings/live/status", auth(token)), "");

export const liveSearch = (token, { q, location, page = 1 }) =>
  run(
    () => axios.get(`/api/listings/live?${new URLSearchParams({ q: q || "", location: location || "", page: String(page) })}`, auth(token)),
    "The job sites didn't respond"
  );

// Download the .ics for an event / deadline (needs the auth header, so it
// can't be a plain link).
export const downloadCalendar = async (token, listing) => {
  const res = await run(
    () => axios.get(`/api/listings/${listing._id}/calendar.ics`, { ...auth(token), responseType: "blob" }),
    "Couldn't make the calendar file"
  );
  if (res?.success === false) return res;
  const url = URL.createObjectURL(res);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(listing.title || "uniassist").replace(/[^A-Za-z0-9]+/g, "-").slice(0, 60)}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { success: true };
};

export const submitOpportunity = (body) =>
  run(() => axios.post("/api/public/opportunities", body), "Could not send it. Please try again.");

// ---- application tracker
export const listApplications = (token) =>
  run(() => axios.get("/api/applications", auth(token)), "Failed to load your applications");

export const saveApplication = (token, listingId, changes) =>
  run(() => axios.put(`/api/applications/${listingId}`, changes, auth(token)), "Failed to update the application");

export const removeApplication = (token, listingId) =>
  run(() => axios.delete(`/api/applications/${listingId}`, auth(token)), "Failed to remove it");

// ---- Career Assistant
export const askAssistant = (token, body) =>
  run(() => axios.post("/api/assistant", body, auth(token)), "The assistant couldn't answer right now");
