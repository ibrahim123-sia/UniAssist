// Skills vocabulary for matching students to jobs/scholarships. Each entry is
// the display name plus the spellings we look for in free text (job ads,
// CVs, profile input). Kept deterministic on purpose: no LLM call per
// listing, works for feed-imported jobs and hand-entered ones alike.

const SKILLS = [
  // Programming languages
  ["Python", ["python"]],
  ["Java", ["java"]],
  ["JavaScript", ["javascript", "js", "ecmascript"]],
  ["TypeScript", ["typescript", "ts"]],
  ["C++", ["c++", "cpp"]],
  ["C#", ["c#", "csharp", "c sharp"]],
  ["C", ["c language", "c programming", "ansi c"]],
  ["Go", ["golang", "go lang"]],
  ["Rust", ["rust"]],
  ["Kotlin", ["kotlin"]],
  ["Swift", ["swift"]],
  ["Dart", ["dart"]],
  ["PHP", ["php"]],
  ["Ruby", ["ruby"]],
  ["R", ["r programming", "r language", "rstudio"]],
  ["MATLAB", ["matlab"]],
  ["Scala", ["scala"]],
  ["SQL", ["sql", "t-sql", "pl/sql", "plsql"]],
  ["Bash", ["bash", "shell scripting", "shell script"]],
  // Web
  ["HTML", ["html", "html5"]],
  ["CSS", ["css", "css3", "sass", "scss"]],
  ["React", ["react", "react.js", "reactjs"]],
  ["Next.js", ["next.js", "nextjs"]],
  ["Angular", ["angular", "angularjs"]],
  ["Vue", ["vue", "vue.js", "vuejs"]],
  ["Node.js", ["node.js", "nodejs", "node"]],
  ["Express", ["express", "express.js", "expressjs"]],
  ["Django", ["django"]],
  ["Flask", ["flask"]],
  ["FastAPI", ["fastapi"]],
  ["Spring Boot", ["spring boot", "springboot", "spring"]],
  [".NET", [".net", "dotnet", "asp.net", ".net core"]],
  ["Laravel", ["laravel"]],
  ["Tailwind CSS", ["tailwind", "tailwindcss"]],
  ["REST APIs", ["rest api", "rest apis", "restful", "rest"]],
  ["GraphQL", ["graphql"]],
  ["MERN Stack", ["mern"]],
  // Mobile
  ["Android", ["android"]],
  ["iOS", ["ios"]],
  ["Flutter", ["flutter"]],
  ["React Native", ["react native"]],
  // Data / AI
  ["Machine Learning", ["machine learning", "ml"]],
  ["Deep Learning", ["deep learning"]],
  ["Artificial Intelligence", ["artificial intelligence", "ai"]],
  ["NLP", ["nlp", "natural language processing"]],
  ["Computer Vision", ["computer vision", "opencv"]],
  ["LLMs", ["llm", "llms", "large language model", "large language models", "generative ai", "genai", "gen ai"]],
  ["TensorFlow", ["tensorflow"]],
  ["PyTorch", ["pytorch"]],
  ["scikit-learn", ["scikit-learn", "sklearn", "scikit learn"]],
  ["Pandas", ["pandas"]],
  ["NumPy", ["numpy"]],
  ["Data Analysis", ["data analysis", "data analytics", "data analyst"]],
  ["Data Science", ["data science", "data scientist"]],
  ["Data Engineering", ["data engineering", "data engineer", "etl", "data pipeline", "data pipelines"]],
  ["Statistics", ["statistics", "statistical"]],
  ["Power BI", ["power bi", "powerbi"]],
  ["Tableau", ["tableau"]],
  ["Excel", ["excel", "ms excel", "microsoft excel", "spreadsheets"]],
  ["Spark", ["spark", "pyspark", "apache spark"]],
  ["Big Data", ["big data", "hadoop"]],
  // Databases
  ["MongoDB", ["mongodb", "mongo"]],
  ["PostgreSQL", ["postgresql", "postgres"]],
  ["MySQL", ["mysql"]],
  ["Oracle", ["oracle"]],
  ["Redis", ["redis"]],
  ["Firebase", ["firebase"]],
  // Cloud / DevOps
  ["AWS", ["aws", "amazon web services"]],
  ["Azure", ["azure"]],
  ["Google Cloud", ["gcp", "google cloud"]],
  ["Docker", ["docker"]],
  ["Kubernetes", ["kubernetes", "k8s"]],
  ["CI/CD", ["ci/cd", "cicd", "continuous integration", "jenkins", "github actions"]],
  ["Linux", ["linux", "unix"]],
  ["Git", ["git", "github", "gitlab", "version control"]],
  ["DevOps", ["devops"]],
  ["Terraform", ["terraform"]],
  ["Microservices", ["microservices", "microservice"]],
  // Security / networks
  ["Cybersecurity", ["cybersecurity", "cyber security", "information security", "infosec"]],
  ["Networking", ["networking", "computer networks", "tcp/ip", "ccna"]],
  ["Penetration Testing", ["penetration testing", "pentesting", "ethical hacking"]],
  // Engineering practice
  ["Software Testing", ["software testing", "qa", "quality assurance", "test automation", "selenium", "manual testing"]],
  ["Agile", ["agile", "scrum", "kanban", "jira"]],
  ["System Design", ["system design", "software architecture", "distributed systems"]],
  ["Data Structures", ["data structures", "algorithms", "dsa"]],
  ["OOP", ["oop", "object oriented", "object-oriented"]],
  ["Embedded Systems", ["embedded systems", "embedded", "iot", "arduino", "raspberry pi"]],
  ["Blockchain", ["blockchain", "web3", "solidity"]],
  ["Game Development", ["game development", "unity", "unreal engine"]],
  // Design
  ["UI/UX Design", ["ui/ux", "ux", "ui design", "user experience", "user interface design", "product design"]],
  ["Figma", ["figma"]],
  ["Graphic Design", ["graphic design", "photoshop", "illustrator", "adobe creative"]],
  // Business
  ["Project Management", ["project management", "project manager", "pmp"]],
  ["Product Management", ["product management", "product manager", "product owner"]],
  ["Business Analysis", ["business analysis", "business analyst", "requirements gathering"]],
  ["Digital Marketing", ["digital marketing", "seo", "social media marketing", "sem", "google ads"]],
  ["Marketing", ["marketing"]],
  ["Sales", ["sales", "business development"]],
  ["Finance", ["finance", "financial analysis", "financial modelling", "financial modeling", "fintech"]],
  ["Accounting", ["accounting", "bookkeeping", "acca", "ca"]],
  ["ERP", ["erp", "sap", "oracle erp", "odoo"]],
  ["CRM", ["crm", "salesforce", "hubspot"]],
  ["Supply Chain", ["supply chain", "logistics", "procurement"]],
  ["Human Resources", ["human resources", "hr", "recruitment", "talent acquisition"]],
  ["Customer Support", ["customer support", "customer service", "customer success"]],
  ["Operations", ["operations", "operational"]],
  ["E-commerce", ["e-commerce", "ecommerce", "shopify"]],
  // Soft skills (shown, but weighted lower in matching)
  ["Communication", ["communication skills", "communication", "presentation skills"]],
  ["Leadership", ["leadership", "team lead", "team leadership"]],
  ["Teamwork", ["teamwork", "team player", "collaboration"]],
  ["Problem Solving", ["problem solving", "problem-solving", "analytical skills"]],
  ["Research", ["research", "research experience", "publications"]],
  ["Technical Writing", ["technical writing", "documentation"]],
];

export const SOFT_SKILLS = new Set(["Communication", "Leadership", "Teamwork", "Problem Solving"]);

// Aliases that are also everyday English words ("rest", "express", "swift").
// In prose they only count when capitalised the way the product is written
// ("REST", "Express"); in a skills list any casing counts.
const AMBIGUOUS = new Set(["rest", "node", "spring", "express", "flask", "swift", "rust", "ruby", "dart", "unity", "excel", "embedded", "spark", "sap"]);
const CASE_SENSITIVE = { ai: "AI", ml: "ML", qa: "QA", hr: "HR", sem: "SEM", ts: "TS", js: "JS", r: "R", c: "C", ca: "CA" };

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Word-ish boundaries that also work for "c++", "c#", ".net", "node.js".
const aliasRegex = (alias, flags) =>
  new RegExp(`(^|[^A-Za-z0-9+#.])${escapeRe(alias)}(?=$|[^A-Za-z0-9+#]|\\.(?:\\s|$))`, flags);

const COMPILED = SKILLS.map(([name, aliases]) => ({
  name,
  tests: aliases.map((alias) => {
    const lower = alias.toLowerCase();
    if (CASE_SENSITIVE[lower]) return { re: aliasRegex(CASE_SENSITIVE[lower], ""), ambiguous: false };
    if (!AMBIGUOUS.has(lower)) return { re: aliasRegex(lower, "i"), strictRe: null };
    const capitalised = lower[0].toUpperCase() + lower.slice(1);
    return {
      re: aliasRegex(lower, "i"),
      strictRe: new RegExp(`${aliasRegex(capitalised, "").source}|${aliasRegex(lower.toUpperCase(), "").source}`),
    };
  }),
}));

const BY_NAME = new Map(SKILLS.map(([name, aliases]) => [name.toLowerCase(), name]));
for (const [name, aliases] of SKILLS) {
  for (const alias of aliases) if (!BY_NAME.has(alias.toLowerCase())) BY_NAME.set(alias.toLowerCase(), name);
}

export const SKILL_NAMES = SKILLS.map(([name]) => name);

// "react js" / "ReactJS" / "react" → "React". Unknown skills keep the
// student's own spelling (trimmed), so nothing typed is lost.
export function normalizeSkill(value) {
  const text = String(value || "").trim().replace(/\s+/g, " ");
  if (!text) return null;
  return BY_NAME.get(text.toLowerCase()) || text.slice(0, 40);
}

export function normalizeSkillList(values, max = 40) {
  const out = [];
  const seen = new Set();
  for (const v of Array.isArray(values) ? values : []) {
    const skill = normalizeSkill(v);
    if (!skill || seen.has(skill.toLowerCase())) continue;
    seen.add(skill.toLowerCase());
    out.push(skill);
    if (out.length >= max) break;
  }
  return out;
}

// Skills mentioned in free text. `strict` (prose such as a job description)
// ignores ambiguous aliases written in lower case ("get some rest").
export function extractSkills(text, { strict = true, max = 25 } = {}) {
  const source = String(text || "");
  if (!source.trim()) return [];
  const found = [];
  for (const { name, tests } of COMPILED) {
    if (tests.some(({ re, strictRe }) => (strict && strictRe ? strictRe : re).test(source))) found.push(name);
    if (found.length >= max) break;
  }
  return found;
}

// Same skill written differently counts as the same ("ReactJS" vs "React").
export const skillKey = (value) => (normalizeSkill(value) || "").toLowerCase();

// How often each skill is mentioned (case rules as in strict extraction).
// → [{ name, count }] most-mentioned first.
export function countSkills(text) {
  const source = String(text || "");
  const out = [];
  for (const { name, tests } of COMPILED) {
    let count = 0;
    for (const { re, strictRe } of tests) {
      const g = new RegExp((strictRe || re).source, `${(strictRe || re).flags}g`);
      count += (source.match(g) || []).length;
    }
    if (count) out.push({ name, count });
  }
  return out.sort((a, b) => b.count - a.count);
}

// Skills that company pitches mention in passing ("our AI platform for
// sales and operations teams"): in free text they only count when repeated.
export const GENERIC_SKILLS = new Set([
  "Artificial Intelligence", "Sales", "Marketing", "Finance", "Accounting", "Operations", "Supply Chain",
  "Customer Support", "CRM", "Human Resources", "E-commerce", "Research", "Communication", "Leadership",
  "Teamwork", "Problem Solving", "Project Management", "Product Management",
]);
