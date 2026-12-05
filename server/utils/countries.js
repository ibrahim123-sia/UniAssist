// Study-abroad destinations and the ways students/listings write them.
export const COUNTRY_ALIASES = {
  "United Kingdom": ["uk", "united kingdom", "britain", "great britain", "england", "scotland"],
  USA: ["usa", "us", "u.s.", "america", "united states"],
  Germany: ["germany", "german", "deutschland"],
  China: ["china", "chinese"],
  Turkey: ["turkey", "turkiye", "türkiye"],
  "South Korea": ["south korea", "korea", "korean"],
  Japan: ["japan"],
  Europe: ["europe", "european", "erasmus"],
  Hungary: ["hungary"],
  Sweden: ["sweden"],
  Australia: ["australia"],
  France: ["france"],
  Netherlands: ["netherlands", "holland"],
  Canada: ["canada"],
  Italy: ["italy"],
  Finland: ["finland"],
  Ireland: ["ireland"],
  "Saudi Arabia": ["saudi arabia", "ksa"],
  Malaysia: ["malaysia"],
};

export const EUROPEAN = new Set(["Germany", "Hungary", "Sweden", "France", "Netherlands", "Italy", "Finland", "Ireland", "Europe"]);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ALIAS_RES = Object.entries(COUNTRY_ALIASES).map(([name, aliases]) => ({
  name,
  re: new RegExp(`(^|[^a-z])(${aliases.map(escapeRe).join("|")})(?=$|[^a-z])`, "i"),
}));

// Canonical countries mentioned in a text ("UK", "Germany / Europe").
export function countriesIn(text) {
  const s = String(text || "");
  return ALIAS_RES.filter(({ re }) => re.test(s)).map(({ name }) => name);
}

// Does a listing in `where` suit a student who wants `target`?
// Europe-wide programmes count for any European country and vice versa.
export function countryMatches(target, where) {
  const want = countriesIn(target);
  const have = countriesIn(where);
  return want.some(
    (w) => have.includes(w) || (w === "Europe" && have.some((h) => EUROPEAN.has(h))) || (have.includes("Europe") && EUROPEAN.has(w))
  );
}
