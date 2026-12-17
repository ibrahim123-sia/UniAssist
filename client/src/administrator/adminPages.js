import {
  Activity,
  Bot,
  Briefcase,
  Building2,
  Database,
  GraduationCap,
  HeartPulse,
  LayoutDashboard,
  Settings,
  Ticket,
  UserPlus,
} from "lucide-react";

// Admin pages in sidebar order, grouped. `title`/`description` head the page.
export const ADMIN_SECTIONS = [
  {
    label: "Overview",
    pages: [{ to: "/admin/dashboard", Icon: LayoutDashboard, label: "Dashboard", description: "How UniAssist is doing across the university." }],
  },
  {
    label: "People",
    pages: [
      { to: "/admin/users", Icon: GraduationCap, label: "Students", description: "Student accounts: search, flag or block." },
      { to: "/admin/staff", Icon: UserPlus, label: "Staff", description: "Department staff accounts and how quickly they respond." },
      { to: "/admin/departments", Icon: Building2, label: "Departments", description: "Departments that receive student issues, and their reply targets." },
    ],
  },
  {
    label: "Chatbot",
    pages: [
      { to: "/admin/questions", Icon: Bot, label: "Chatbot review", description: "Questions the chatbot couldn't answer, or answers students marked unhelpful. Your answer goes back to their chat." },
      { to: "/admin/data", Icon: Database, label: "Knowledge base", description: "What the chatbot knows: university pages, documents and Q&A." },
    ],
  },
  {
    label: "Student services",
    pages: [
      { to: "/admin/query", Icon: Ticket, label: "Issues", description: "Every student issue across departments, with trends." },
      { to: "/admin/listings", Icon: Briefcase, label: "Listings", description: "Jobs, scholarships and events shown to students." },
    ],
  },
  {
    label: "System",
    pages: [
      { to: "/admin/logs", Icon: Activity, label: "Logs & activity", description: "Audit trail, sign-ins and chat activity." },
      { to: "/admin/health", Icon: HeartPulse, label: "System health", description: "Server, database, AI service, email and data sources." },
      { to: "/admin/settings", Icon: Settings, label: "Settings", description: "The university email used for sign-up codes and notifications." },
    ],
  },
];

export const ADMIN_PAGES = ADMIN_SECTIONS.flatMap((s) => s.pages);
