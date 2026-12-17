import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Search,
  MapPin,
  Calendar,
  Building2,
  ExternalLink,
  Briefcase,
  GraduationCap,
  RefreshCw,
  CalendarDays,
  Clock,
  Bookmark,
  BookmarkCheck,
  CalendarPlus,
  Sparkles,
  Target,
  Mic,
} from "lucide-react";
import { fetchListings, listingSavedChanged, listingPatched } from "../../redux/slices/listingSlice";
import AdminModal from "../../administrator/components/AdminModal";
import PageHeader from "../../components/PageHeader";
import { useDebouncedSearch } from "../../administrator/utils/useDebouncedSearch";
import {
  KIND_LABELS,
  SCHOLARSHIP_TYPES,
  SCHOLARSHIP_GROUPS,
  deadlineInfo,
  eventInfo,
  posterSrc,
  programShort,
  safeHref,
  sameUrl,
} from "../../utils/listings";
import { setSaved, getListing, downloadCalendar, getCareerProfile } from "../../utils/careerApi";
import { MatchBadge, EligibilityChip } from "./listing/MatchBadge";
import MatchDetails from "./listing/MatchDetails";
import AssistPanel from "./listing/AssistPanel";
import MsPlanPanel from "./listing/MsPlanPanel";
import LiveJobs from "./listing/LiveJobs";
import TrackPanel from "./listing/TrackPanel";
import AssistantDrawer from "./listing/AssistantDrawer";
import { applicationLabel } from "../../utils/applications";

const PAGE_SIZE = 20;

const COPY = {
  job: {
    subtitle: "Openings shared by the university",
    search: "Search jobs by title, company or location...",
    icon: Briefcase,
  },
  scholarship: {
    subtitle: "Scholarships and funding shared by the university",
    search: "Search scholarships...",
    icon: GraduationCap,
  },
  event: {
    subtitle: "Events, workshops and seminars shared by the university",
    search: "Search events by title, organizer or venue...",
    icon: CalendarDays,
  },
};

// Deadline / event-date chip colors by tone (status tokens; closed = neutral).
const TONE_CLASSES = {
  closed: "bg-surface-muted text-muted border-border-strong",
  urgent: "bg-danger-bg text-danger border-danger-border",
  soon: "bg-warning-bg text-warning border-warning-border",
  open: "bg-success-bg text-success border-success-border",
};
const toneClasses = (tone) => TONE_CLASSES[tone] || TONE_CLASSES.closed;

const tagsFor = (l, kind) =>
  ((l.kind || kind) === "scholarship"
    ? [l.fundingType, l.amount, l.degreeLevel, l.country]
    : [l.employmentType, l.salary]
  )
    .concat(l.programs?.length ? `For ${l.programs.map(programShort).join(", ")}` : [])
    .filter(Boolean)
    .filter((t, i, a) => a.indexOf(t) === i);

const DeadlineChip = ({ deadline }) => {
  const info = deadlineInfo(deadline);
  if (!info) return null;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${toneClasses(info.tone)}`}
    >
      {info.label}
    </span>
  );
};

const EventChip = ({ info }) => {
  if (!info) return null;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${toneClasses(info.tone)}`}
    >
      {info.label}
    </span>
  );
};

// Calendar-page style badge (month over day) used when there's no poster.
const DateBadge = ({ info, large = false }) => (
  <div
    className={`${large ? "w-16 h-16" : "w-14 h-14"} rounded-control border border-border bg-surface-muted flex flex-col items-center justify-center shrink-0 leading-none`}
  >
    {info ? (
      <>
        <span className="text-[10px] font-bold uppercase tracking-wide text-primary dark:text-link">
          {info.start.format("MMM")}
        </span>
        <span className={`${large ? "text-2xl" : "text-xl"} font-extrabold mt-1 text-heading`}>
          {info.start.format("D")}
        </span>
      </>
    ) : (
      <CalendarDays className="w-5 h-5 text-muted" />
    )}
  </div>
);

// Poster image that quietly falls back to the date badge if it fails to load.
const Poster = ({ url, info, className }) => {
  const [failed, setFailed] = useState(false);
  const src = posterSrc(url);
  if (!src || failed) return <DateBadge info={info} />;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`bg-surface-muted ${className}`}
    />
  );
};

const EventMeta = ({ l, info, size = "sm" }) => {
  const icon = size === "sm" ? "w-3.5 h-3.5 shrink-0" : "w-4 h-4 shrink-0";
  return (
    <>
      {info && (
        <span className="inline-flex items-center gap-1">
          <Calendar className={icon} />
          {info.range}
        </span>
      )}
      {l.eventTime && (
        <span className="inline-flex items-center gap-1">
          <Clock className={icon} />
          {l.eventTime}
        </span>
      )}
      {l.location && (
        <span className="inline-flex items-center gap-1 min-w-0">
          <MapPin className={icon} />
          <span className="truncate">{l.location}</span>
        </span>
      )}
      {l.organization && (
        <span className="inline-flex items-center gap-1 min-w-0">
          <Building2 className={icon} />
          <span className="truncate">{l.organization}</span>
        </span>
      )}
    </>
  );
};

const Section = ({ title, text }) =>
  text ? (
    <section>
      <h4 className="text-xs font-semibold uppercase tracking-wide mb-1 text-muted">
        {title}
      </h4>
      <p className="text-sm whitespace-pre-wrap wrap-break-word text-text">
        {text}
      </p>
    </section>
  ) : null;

// Bookmark toggle on a card / in the detail view. For events it's "Remind me".
const SaveButton = ({ listing, onToggle, withLabel = false }) => {
  const saved = !!listing.saved;
  const Icon = saved ? BookmarkCheck : Bookmark;
  const isEvent = listing.kind === "event";
  const label = saved ? (isEvent ? "Reminder on" : "Saved") : isEvent ? "Remind me" : "Save";
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle(listing);
      }}
      aria-pressed={saved}
      title={saved ? "Saved: you'll get a reminder before the date" : "Save and get a reminder before the date"}
      className={
        withLabel
          ? `px-3 py-2 text-sm font-semibold rounded-control inline-flex items-center gap-1.5 border focus-ring transition-colors ${
              saved ? "bg-icon-box border-primary text-primary dark:text-link" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
            }`
          : `p-1.5 rounded-control focus-ring transition-colors ${saved ? "text-primary dark:text-link" : "text-muted hover:text-text hover:bg-nav-hover"}`
      }
    >
      <Icon className="w-4 h-4" />
      {withLabel ? label : <span className="sr-only">{label}</span>}
    </button>
  );
};

// Events: Upcoming (default) / Past (`past=true` → past only). Jobs and
// scholarships: "Show closed" (`includeExpired=true`). Students can sort by
// match and show only what they saved.
const feedQuery = (kind, search, showOld, offset, { byMatch, savedOnly, schType }) => ({
  kind,
  search,
  ...(kind === "event" ? { past: showOld } : { includeExpired: showOld }),
  sort: byMatch ? "match" : "",
  saved: savedOnly,
  scholarshipType: kind === "scholarship" ? schType : "",
  limit: PAGE_SIZE,
  offset,
});

const ToggleChip = ({ on, onClick, icon, children }) => {
  const Icon = icon;
  return (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border focus-ring transition-colors ${
      on ? "bg-primary text-on-primary border-primary" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
    }`}
  >
    <Icon className="w-3.5 h-3.5" /> {children}
  </button>
  );
};

// Student-facing list of admin-published jobs, scholarships or events.
const ListingBrowser = ({ kind }) => {
  const dispatch = useDispatch();
  const feed = useSelector((s) => s.listing[kind]);
  const token = useSelector((s) => s.auth.token);
  const isStudent = useSelector((s) => s.auth.user?.role === "student");
  const program = useSelector((s) => (s.auth.user?.role === "student" ? s.auth.user.program : null));
  const { input, setInput, search } = useDebouncedSearch();
  const [searchParams, setSearchParams] = useSearchParams();
  // Jobs/scholarships: "Show closed" deadlines. Events: the Past tab.
  const [showOld, setShowOld] = useState(false);
  const [byMatch, setByMatch] = useState(isStudent);
  const [savedOnly, setSavedOnly] = useState(false);
  const [selected, setSelected] = useState(null);
  // Career Assistant drawer: { open, focus: { listingId, title, mode, prompt } }
  const [assistant, setAssistant] = useState({ open: false, focus: null });
  // Scholarships: "MS abroad" or "For your BS" (never mixed). Final-year
  // students and those planning a Master's start on MS abroad.
  const [schType, setSchType] = useState(kind === "scholarship" && !isStudent ? "ms_abroad" : null);
  useEffect(() => {
    if (kind !== "scholarship" || schType) return;
    let alive = true;
    getCareerProfile(token).then((res) => {
      if (!alive) return;
      const p = res.success ? res.profile : null;
      setSchType(p?.planningMsAbroad || (p?.semester ?? 0) >= 7 ? "ms_abroad" : "bs_funding");
    });
    return () => {
      alive = false;
    };
  }, [kind, schType, token]);
  const waitingForType = kind === "scholarship" && !schType;

  const isEvent = kind === "event";
  const labels = KIND_LABELS[kind];
  const copy = COPY[kind];
  const EmptyIcon = copy.icon;
  const opts = { byMatch, savedOnly, schType };

  useEffect(() => {
    if (waitingForType) return;
    dispatch(fetchListings(feedQuery(kind, search, showOld, 0, { byMatch, savedOnly, schType })));
  }, [dispatch, kind, search, showOld, byMatch, savedOnly, schType, waitingForType]);

  // ?id=<listing> (links from chat, notifications, the MS plan) opens it.
  const openId = searchParams.get("id");
  useEffect(() => {
    if (!openId || selected?._id === openId) return;
    const inFeed = feed.items.find((l) => l._id === openId);
    if (inFeed) {
      setSelected(inFeed);
      return;
    }
    let alive = true;
    getListing(token, openId).then((res) => {
      if (!alive) return;
      if (res.success) setSelected(res.listing);
      else toast.error("That listing is no longer available.");
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, token]);

  const openListing = (id) => setSearchParams({ id });

  // ?assistant=interview|prepare (reminder links) opens the assistant on the
  // listing once it has loaded.
  const assistantParam = searchParams.get("assistant");
  useEffect(() => {
    if (!assistantParam || !selected || selected._id !== openId) return;
    const mode = assistantParam === "interview" ? "interview" : "prepare";
    // Also clears ?id=…&assistant=… so it doesn't open again.
    startAssistant(selected, mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistantParam, selected, openId]);

  const startAssistant = (listing, mode) => {
    const prompts = {
      interview: "Start the mock interview",
      prepare: listing.kind === "event" ? "How should I prepare for this event?" : "Make me a plan to get ready for this",
    };
    setSelected(null);
    if (searchParams.get("id")) setSearchParams({}, { replace: true });
    setAssistant({
      open: true,
      focus: { listingId: listing._id, title: listing.title, mode, prompt: prompts[mode], at: Date.now() },
    });
  };

  const patchListing = (id, patch) => {
    dispatch(listingPatched({ id, patch }));
    setSelected((s) => (s && s._id === id ? { ...s, ...patch } : s));
  };
  const closeListing = () => {
    setSelected(null);
    if (searchParams.get("id")) setSearchParams({}, { replace: true });
  };

  const reload = () => dispatch(fetchListings(feedQuery(kind, search, showOld, 0, opts)));
  const loadMore = () => dispatch(fetchListings(feedQuery(kind, search, showOld, feed.items.length, opts)));

  const toggleSaved = async (listing) => {
    const next = !listing.saved;
    const res = await setSaved(token, listing._id, next);
    if (!res.success) return toast.error(res.message);
    dispatch(listingSavedChanged({ id: listing._id, saved: next }));
    setSelected((s) => (s && s._id === listing._id ? { ...s, saved: next } : s));
    toast.success(next ? (listing.kind === "event" ? "We'll remind you a day before." : "Saved. We'll remind you 3 days before the deadline.") : "Removed from saved");
    if (savedOnly && !next) reload();
  };

  const addToCalendar = async (listing) => {
    const res = await downloadCalendar(token, listing);
    if (res && res.success === false) toast.error(res.message);
  };

  const { items, total, loading, error, loaded } = feed;
  const showNudge = isStudent && loaded && items.length > 0 && items.every((l) => !l.match);
  // "Original post" always links the scraped page; Apply/Register only shows
  // for a separate application/registration link (not the same page again).
  const sourceHref = safeHref(selected?.sourceUrl);
  const applyCandidate = safeHref(selected?.applyUrl);
  const applyUrl = applyCandidate && !sameUrl(applyCandidate, sourceHref) ? applyCandidate : null;
  const selectedEvent = isEvent && selected ? eventInfo(selected) : null;
  const selectedRegistration = isEvent && selected ? deadlineInfo(selected.deadline) : null;
  const canCalendar = selected && (selected.kind === "event" ? !!selected.eventDate : !!selected.deadline);

  return (
    <div className="h-full overflow-y-auto bg-bg text-text">
      <div className="max-w-5xl mx-auto p-4 md:p-6">
        <PageHeader
          icon={kind === "scholarship" ? GraduationCap : isEvent ? CalendarDays : Briefcase}
          title={labels.many}
          description={
            <>
              {copy.subtitle}
              {program && !isEvent && <>, picked for {program} students</>}
              {isStudent && byMatch && <>; best match first</>}
            </>
          }
        />

        {kind === "scholarship" && (
          <div className="mb-4 grid grid-cols-2 gap-2 max-w-xl" role="tablist" aria-label="Scholarship type">
            {SCHOLARSHIP_TYPES.map((t) => {
              const active = schType === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSchType(t.value)}
                  className={`text-left px-4 py-2.5 rounded-card border transition-colors focus-ring ${
                    active ? "bg-primary text-on-primary border-primary" : "bg-surface border-border-strong text-label hover:bg-nav-hover"
                  }`}
                >
                  <span className="block font-bold text-sm">{t.label}</span>
                  <span className={`block text-xs ${active ? "text-on-primary/80" : "text-muted"}`}>{t.hint}</span>
                </button>
              );
            })}
          </div>
        )}

        {isStudent && kind === "scholarship" && schType === "ms_abroad" && <MsPlanPanel onOpen={openListing} />}

        {showNudge && (
          <div className="mb-4 p-3 rounded-card border border-info-border bg-info-bg text-sm flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-text">
              <Sparkles className="w-4 h-4 text-info" />
              See how well each {labels.one.toLowerCase()} fits you, and what you're missing.
            </span>
            <Link to="/career-profile" className="px-3 py-1.5 rounded-control text-sm font-bold bg-primary text-on-primary hover:bg-primary-hover focus-ring">
              Fill in your career profile
            </Link>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={copy.search}
              className="w-full pl-10 pr-4 py-2 text-sm rounded-control border bg-input-bg border-input-border text-text placeholder:text-placeholder focus:border-primary focus:outline-none focus:shadow-[var(--focus-ring)]"
            />
          </div>
          {isEvent ? (
            <div
              className="inline-flex rounded-control border border-border-strong bg-surface p-0.5 text-sm"
              role="tablist"
              aria-label="Which events"
            >
              {[
                { value: false, label: "Upcoming" },
                { value: true, label: "Past" },
              ].map((opt) => {
                const active = showOld === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setShowOld(opt.value)}
                    className={`px-3 py-1 rounded-[9px] font-semibold transition-colors focus-ring ${
                      active ? "bg-primary text-on-primary" : "text-label hover:bg-nav-hover"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <label className="flex items-center gap-2 text-sm cursor-pointer text-muted">
              <input
                type="checkbox"
                checked={showOld}
                onChange={(e) => setShowOld(e.target.checked)}
                className="accent-primary"
              />
              Show closed
            </label>
          )}
          {isStudent && (
            <>
              <ToggleChip on={byMatch} onClick={() => setByMatch((v) => !v)} icon={Target}>
                Best match
              </ToggleChip>
              <ToggleChip on={savedOnly} onClick={() => setSavedOnly((v) => !v)} icon={Bookmark}>
                Saved
              </ToggleChip>
            </>
          )}
          <button
            onClick={reload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {error && items.length === 0 ? (
          <div
            className="text-center py-12 border border-border bg-surface rounded-card shadow-card"
          >
            <p className="text-sm text-danger">
              {error}
            </p>
            <button onClick={reload} className="mt-3 text-sm font-semibold text-link hover:text-link-hover focus-ring rounded">
              Try again
            </button>
          </div>
        ) : waitingForType || !loaded || (loading && items.length === 0) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-32 border animate-pulse bg-surface border-border rounded-card shadow-card"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div
            className="text-center py-16 border border-border bg-surface rounded-card shadow-card"
          >
            <EmptyIcon className="w-12 h-12 mx-auto mb-3 text-muted" />
            <p className="text-base font-bold text-heading">
              {savedOnly
                ? `You haven't saved any ${labels.many.toLowerCase()} yet.`
                : search
                ? `No ${labels.many.toLowerCase()} match “${search}”.`
                : isEvent && !showOld
                ? "No upcoming events right now."
                : isEvent
                ? "No past events yet."
                : `No ${labels.many.toLowerCase()} posted yet.`}
            </p>
            <p className="text-sm mt-1 text-muted">
              {savedOnly
                ? "Tap the bookmark on any card to save it and get a reminder."
                : search
                ? "Try a different search."
                : "Check back later — new ones appear here as soon as they're published."}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {items.map((l, index) => {
                const open = () => openListing(l._id);
                const onKey = (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    open();
                  }
                };
                if (isEvent) {
                  const info = eventInfo(l);
                  return (
                    <div
                      key={l._id}
                      role="button"
                      tabIndex={0}
                      onClick={open}
                      onKeyDown={onKey}
                      className="cursor-pointer text-left p-3 rounded-card border border-border bg-surface shadow-card transition-colors hover:border-border-strong hover:bg-row-hover focus-ring flex gap-3"
                      style={{ opacity: info?.past ? 0.7 : 1 }}
                    >
                      <Poster
                        url={l.posterUrl}
                        info={info}
                        className="w-20 h-24 sm:w-24 sm:h-28 rounded-control object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold line-clamp-2 text-heading">
                            {l.title}
                          </h3>
                          <div className="flex items-center gap-1 shrink-0">
                            <EventChip info={info} />
                            {isStudent && !info?.past && <SaveButton listing={l} onToggle={toggleSaved} />}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          <EventMeta l={l} info={info} />
                        </div>
                        {l.match?.reasons?.[0] && (
                          <p className="text-xs text-success inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3" /> {l.match.reasons[0]}
                          </p>
                        )}
                        {l.description && !l.match?.reasons?.[0] && (
                          <p className="text-sm line-clamp-2 text-muted">
                            {l.description}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                }
                const tags = tagsFor(l, kind);
                const dl = deadlineInfo(l.deadline);
                // BS funding is grouped: MAJU, then government, then other awards.
                const groupHeader =
                  kind === "scholarship" && schType === "bs_funding" && l.scholarshipGroup !== items[index - 1]?.scholarshipGroup
                    ? SCHOLARSHIP_GROUPS.find((g) => g.value === l.scholarshipGroup)?.label || "Other awards"
                    : null;
                const card = (
                  <div
                    key={l._id}
                    role="button"
                    tabIndex={0}
                    onClick={open}
                    onKeyDown={onKey}
                    className="cursor-pointer text-left p-4 rounded-card border border-border bg-surface shadow-card transition-colors hover:border-border-strong hover:bg-row-hover focus-ring flex flex-col gap-2"
                    style={{ opacity: dl?.tone === "closed" ? 0.7 : 1 }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold line-clamp-2 text-heading">
                        {l.title}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        {l.application && (
                          <span className="px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap bg-info-bg text-info border-info-border">
                            {applicationLabel(l.application.status)}
                          </span>
                        )}
                        <DeadlineChip deadline={l.deadline} />
                        {isStudent && <SaveButton listing={l} onToggle={toggleSaved} />}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                      {l.organization && (
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <Building2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{l.organization}</span>
                        </span>
                      )}
                      {l.location && (
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{l.location}</span>
                        </span>
                      )}
                      {dl && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {dl.date}
                        </span>
                      )}
                    </div>
                    {(l.match || l.match?.eligibility) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <MatchBadge match={l.match} />
                        {l.match?.eligibility && <EligibilityChip eligibility={l.match.eligibility} />}
                        {l.match?.reasons?.[0] && <span className="text-xs text-muted truncate max-w-full">{l.match.reasons[0]}</span>}
                      </div>
                    )}
                    {l.description && !l.match && (
                      <p className="text-sm line-clamp-2 text-muted">
                        {l.description}
                      </p>
                    )}
                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {tags.map((t) => (
                          <span
                            key={t}
                            className="px-2.5 py-0.5 rounded-full border border-border-strong text-xs bg-surface dark:bg-transparent text-pill"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
                return groupHeader ? (
                  <React.Fragment key={l._id}>
                    <h2 className={`md:col-span-2 text-sm font-bold uppercase tracking-wide text-muted ${index ? "mt-3" : ""}`}>
                      {groupHeader}
                    </h2>
                    {card}
                  </React.Fragment>
                ) : (
                  card
                );
              })}
            </div>
            {items.length < total && (
              <div className="flex justify-center mt-4">
                <button
                  onClick={loadMore}
                  disabled={loading}
                  className="px-4 py-2 text-sm font-semibold rounded-control disabled:opacity-50 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
                >
                  {loading ? "Loading..." : `Load more (${total - items.length} left)`}
                </button>
              </div>
            )}
          </>
        )}

        {isStudent && kind === "job" && <LiveJobs initialQuery={search} />}
      </div>

      {isStudent && (
        <>
          <button
            type="button"
            onClick={() => setAssistant((a) => ({ open: true, focus: a.focus }))}
            className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full shadow-panel bg-primary text-on-primary font-bold text-sm hover:bg-primary-hover focus-ring"
          >
            <Sparkles className="w-4 h-4" /> Career Assistant
          </button>
          <AssistantDrawer
            kind={kind}
            scholarshipType={kind === "scholarship" ? schType : undefined}
            open={assistant.open}
            focus={assistant.focus}
            onClose={() => setAssistant((a) => ({ ...a, open: false }))}
            onOpenListing={(id) => {
              setAssistant((a) => ({ ...a, open: false }));
              openListing(id);
            }}
            onListingChanged={patchListing}
          />
        </>
      )}

      <AdminModal
        open={!!selected}
        onClose={closeListing}
        title={selected?.title || labels.one}
        size="lg"
        footer={
          selected && (
            <>
              {isStudent && <SaveButton listing={selected} onToggle={toggleSaved} withLabel />}
              {canCalendar && (
                <button
                  type="button"
                  onClick={() => addToCalendar(selected)}
                  className="px-3 py-2 text-sm font-semibold rounded-control inline-flex items-center gap-1.5 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
                >
                  <CalendarPlus className="w-4 h-4" /> {isEvent ? "Add to calendar" : "Deadline to calendar"}
                </button>
              )}
              {sourceHref && (
                <a
                  href={sourceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 text-sm font-semibold rounded-control inline-flex items-center gap-1.5 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring transition-colors"
                >
                  Original post <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {applyUrl && (
                <a
                  href={applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 text-sm inline-flex items-center gap-1.5 rounded-control font-bold bg-primary text-on-primary hover:bg-primary-hover focus-ring transition-colors"
                >
                  {isEvent ? "Register" : "Apply"} <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </>
          )
        }
      >
        {selected && isEvent && (
          <div className="space-y-4">
            {posterSrc(selected.posterUrl) && (
              <Poster
                url={selected.posterUrl}
                info={selectedEvent}
                className="w-full max-h-[420px] rounded-control object-contain"
              />
            )}
            <div className="flex items-start gap-3">
              {!posterSrc(selected.posterUrl) && <DateBadge info={selectedEvent} large />}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm min-w-0 text-muted">
                <EventMeta l={selected} info={selectedEvent} size="md" />
                <EventChip info={selectedEvent} />
              </div>
            </div>
            {selectedRegistration && (
              <p className="text-sm inline-flex flex-wrap items-center gap-1.5 text-muted">
                Registration deadline: <span className="text-text">{selectedRegistration.date}</span>
                <DeadlineChip deadline={selected.deadline} />
              </p>
            )}
            {isStudent && selected.match && <MatchDetails listing={selected} />}
            {isStudent && (
              <button
                type="button"
                onClick={() => startAssistant(selected, "prepare")}
                className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring"
              >
                <Sparkles className="w-3.5 h-3.5" /> How should I prepare? (Career Assistant)
              </button>
            )}
            <Section title="About this event" text={selected.description} />
          </div>
        )}
        {selected && !isEvent && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted">
              {selected.organization && (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-4 h-4" /> {selected.organization}
                </span>
              )}
              {selected.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-4 h-4" /> {selected.location}
                </span>
              )}
              {selected.deadline && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" /> {deadlineInfo(selected.deadline)?.date}
                  <DeadlineChip deadline={selected.deadline} />
                </span>
              )}
            </div>
            {tagsFor(selected, kind).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tagsFor(selected, kind).map((t) => (
                  <span
                    key={t}
                    className="px-2.5 py-0.5 rounded-full border border-border-strong text-xs bg-surface dark:bg-transparent text-pill"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
            {isStudent && <MatchDetails listing={selected} />}
            {isStudent && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-control border border-accent-soft bg-accent-soft/40">
                <span className="text-sm font-bold text-heading inline-flex items-center gap-1.5 mr-auto">
                  <Sparkles className="w-4 h-4 text-accent-strong" /> Get ready with the Career Assistant
                </span>
                <button
                  type="button"
                  onClick={() => startAssistant(selected, "prepare")}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring"
                >
                  <Target className="w-3.5 h-3.5" /> Prepare me
                </button>
                <button
                  type="button"
                  onClick={() => startAssistant(selected, "interview")}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 bg-surface border border-border-strong text-label hover:bg-nav-hover focus-ring"
                >
                  <Mic className="w-3.5 h-3.5" /> Mock interview
                </button>
              </div>
            )}
            {isStudent && <TrackPanel listing={selected} onChange={(application) => patchListing(selected._id, { application })} />}
            {isStudent && <AssistPanel listing={selected} />}
            <Section title="Description" text={selected.description} />
            <Section title="Requirements" text={selected.requirements} />
            <Section title="Eligibility" text={selected.eligibility} />
          </div>
        )}
      </AdminModal>
    </div>
  );
};

export default ListingBrowser;
