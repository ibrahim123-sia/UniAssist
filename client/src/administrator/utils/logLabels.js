// Plain-language labels for the admin logs. The raw request (method + path)
// and target stay available as tooltips.

// [method, path pattern (after /api), what the admin did]
const AUDIT_ACTIONS = [
  ["POST", /^\/admin\/listing-sources\/sync$/, "Synced all job and scholarship feeds"],
  ["POST", /^\/admin\/listing-sources\/defaults$/, "Added the recommended feeds"],
  ["POST", /^\/admin\/listing-sources\/preview$/, "Previewed a feed"],
  ["POST", /^\/admin\/listing-sources\/[^/]+\/sync$/, "Synced a feed"],
  ["POST", /^\/admin\/listing-sources$/, "Added a feed"],
  ["PATCH", /^\/admin\/listing-sources\/[^/]+$/, "Changed a feed"],
  ["DELETE", /^\/admin\/listing-sources\/[^/]+$/, "Removed a feed"],
  ["POST", /^\/admin\/listings\/scrape-jobs$/, "Imported jobs from a page"],
  ["POST", /^\/admin\/listings\/scrape$/, "Imported a listing from a link"],
  ["POST", /^\/admin\/listings\/poster$/, "Imported a listing from a document"],
  ["POST", /^\/admin\/listings\/import-ms-catalog$/, "Imported the MS scholarship list"],
  ["POST", /^\/admin\/listings$/, "Added a listing"],
  ["PATCH", /^\/admin\/listings\/[^/]+$/, "Edited a listing"],
  ["DELETE", /^\/admin\/listings\/[^/]+$/, "Deleted a listing"],
  ["POST", /^\/admin\/kb\/ingest-url$/, "Imported a website into the knowledge base"],
  ["POST", /^\/admin\/kb\/documents$/, "Uploaded a document to the knowledge base"],
  ["POST", /^\/admin\/kb\/chunks$/, "Added a knowledge-base entry"],
  ["PATCH", /^\/admin\/kb\/chunks\/[^/]+$/, "Edited a knowledge-base entry"],
  ["DELETE", /^\/admin\/kb\/chunks\/[^/]+$/, "Deleted a knowledge-base entry"],
  ["DELETE", /^\/admin\/kb\/sources$/, "Removed a website from the knowledge base"],
  ["PATCH", /^\/admin\/questions\/answer-group$/, "Answered a group of chatbot questions"],
  ["PATCH", /^\/admin\/questions\/dismiss-group$/, "Dismissed a group of chatbot questions"],
  ["PATCH", /^\/admin\/questions\/[^/]+\/answer$/, "Answered a chatbot question"],
  ["PATCH", /^\/admin\/questions\/[^/]+\/dismiss$/, "Dismissed a chatbot question"],
  ["DELETE", /^\/admin\/questions\/[^/]+$/, "Deleted a chatbot question"],
  ["PATCH", /^\/admin\/users\/[^/]+\/block$/, "Blocked or unblocked a student"],
  ["PATCH", /^\/admin\/users\/[^/]+$/, "Edited a student"],
  ["POST", /^\/admin\/staff$/, "Created a staff account"],
  ["PATCH", /^\/admin\/staff\/[^/]+$/, "Edited a staff account"],
  ["DELETE", /^\/admin\/staff\/[^/]+$/, "Deleted a staff account"],
  ["PUT", /^\/admin\/settings\/email$/, "Changed the university email settings"],
  ["POST", /^\/admin\/settings\/email\/test$/, "Sent a test email"],
  ["POST", /^\/department$/, "Created a department"],
  ["PATCH", /^\/department\/[^/]+/, "Edited a department"],
  ["PUT", /^\/department\/[^/]+/, "Edited a department"],
  ["DELETE", /^\/department\/[^/]+/, "Removed a department"],
];

export const auditAction = (method = "", path = "") => {
  const p = path.replace(/^\/api/, "").split("?")[0];
  const hit = AUDIT_ACTIONS.find(([m, re]) => m === method && re.test(p));
  return hit ? hit[2] : `${method} ${p}`;
};

// HTTP status -> outcome an admin understands.
export const auditOutcome = (code) =>
  code < 300 ? (code === 202 ? "Started" : "Done") : code < 500 ? "Refused" : "Failed";

export const LOGIN_REASONS = {
  bad_password: "Wrong password",
  user_not_found: "No account with this email",
  locked: "Account locked (too many tries)",
  not_verified: "Email not verified yet",
  blocked: "Account blocked",
};

// "Chrome on Windows" from a user-agent string.
export const deviceLabel = (ua = "") => {
  if (!ua) return "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : /okhttp|Dart|Expo/i.test(ua) ? "UniAssist app" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
};

// "This computer" for loopback; the IP otherwise.
export const ipLabel = (ip = "") => (/^(::1|127\.|::ffff:127\.)/.test(ip) ? "This computer" : ip);
