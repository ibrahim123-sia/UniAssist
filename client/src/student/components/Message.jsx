import React, { memo, useCallback } from 'react';
import {
  Mail,
  Calendar,
  Image as ImageIcon,
  Volume2,
  Mic,
  Info,
  Check,
  FileWarning,
  Briefcase,
  GraduationCap,
  CalendarDays,
  ChevronRight,
  ThumbsUp,
  ThumbsDown,
  Landmark,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import MarkdownContent from '../../components/MarkdownContent';
import SourceList from '../../components/SourceList';
import ComplaintForm, { ComplaintResult } from './ComplaintForm';
import BotAvatar from '../../components/BotAvatar';
import moment from 'moment';

// Small text button under a reply ("Ask an admin", "Register a complaint").
const actionClass = (done) =>
  `inline-flex items-center gap-1 h-7 px-2 rounded-control text-xs font-medium transition-colors disabled:cursor-default focus-ring ${
    done ? 'text-success' : 'text-label enabled:hover:bg-nav-hover enabled:hover:text-heading'
  }`;

const LISTING_PAGES = {
  job: { path: '/jobs', Icon: Briefcase },
  scholarship: { path: '/scholarships', Icon: GraduationCap },
  event: { path: '/events', Icon: CalendarDays },
};

// Cards under a "here are some jobs for you" reply.
const ListingCards = ({ listings }) => (
  <div className="mt-2 grid gap-1.5">
    {listings.map((l) => {
      const { path, Icon } = LISTING_PAGES[l.kind] || LISTING_PAGES.job;
      const when = l.kind === 'event' ? l.eventDate : l.deadline;
      return (
        <Link
          key={l._id}
          to={`${path}?id=${l._id}`}
          className="flex items-center gap-2.5 p-2 rounded-xl bg-surface border border-border text-text hover:border-border-strong hover:bg-row-hover focus-ring no-underline"
        >
          <span className="w-8 h-8 rounded-lg bg-icon-box text-primary dark:text-link flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold truncate text-heading">{l.title}</span>
            <span className="block text-xs text-muted truncate">
              {[l.organization, l.location, when ? moment.utc(when).format('D MMM') : null].filter(Boolean).join(' · ')}
            </span>
          </span>
          {typeof l.score === 'number' && (
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                l.score >= 55
                  ? 'bg-success-bg text-success border-success-border'
                  : l.score >= 35
                    ? 'bg-warning-bg text-warning border-warning-border'
                    : 'bg-surface-muted text-muted border-border-strong'
              }`}
            >
              {l.score}%
            </span>
          )}
          <ChevronRight className="w-4 h-4 text-muted shrink-0" />
        </Link>
      );
    })}
  </div>
);

// One chat bubble. Memoised and fed only stable props (primitives, the
// message object from the store, and index-taking callbacks the page
// creates once), so typing in the composer or a new reply arriving doesn't
// re-render — or re-parse the markdown of — every earlier message.
//
// `askState` drives the "Ask an admin" action on assistant replies:
// undefined (not asked) | 'sending' | 'sent'. Omit `onAskAdmin` to hide it.
// "Register a complaint": `complaint` is undefined | { open: true } (form
// showing) | { result } (filed); omit `onRegisterComplaint` to hide it.
// `question` is the user question this reply answered (for the complaint
// form's department suggestion).
const Message = ({
  message,
  index,
  chatId,
  question,
  onRate,
  ratingPending,
  onRegisterComplaint,
  complaint,
  onComplaintCancel,
  onComplaintFiled,
}) => {
  const isUser = message.role === 'user';
  // The server already forwarded this one to the admins (auto-captured). A
  // stored message may only carry the questionId, so that counts too.
  const escalated =
    !isUser &&
    message.answered === false &&
    (message.escalated === true || !!message.questionId);
  const fromAdmin = !isUser && !!message.fromAdmin;
  // A reply that lists jobs/scholarships/events isn't something to complain about.
  const isListingReply = !isUser && message.listings?.length > 0;
  const showRating = !isUser && !fromAdmin && !message.isImage && !escalated && typeof onRate === 'function';
  const feedback = ratingPending || message.feedback;
  const disliked = message.feedback === 'down';
  const showComplaint = !isUser && !fromAdmin && !message.isImage && !isListingReply && typeof onRegisterComplaint === 'function';
  const complaintState = complaint?.result ? 'filed' : complaint?.open ? 'open' : undefined;
  // The server flagged the question as a likely personal complaint: offer it
  // up front instead of only as a small action.
  const promptComplaint = showComplaint && message.suggestComplaint === true && !complaintState;

  const rateUp = useCallback(() => onRate?.(index, 'up'), [onRate, index]);
  const rateDown = useCallback(() => onRate?.(index, 'down'), [onRate, index]);
  const openComplaint = useCallback(() => onRegisterComplaint?.(index), [onRegisterComplaint, index]);
  const cancelComplaint = useCallback(() => onComplaintCancel?.(index), [onComplaintCancel, index]);
  const filedComplaint = useCallback((result) => onComplaintFiled?.(index, result), [onComplaintFiled, index]);

  const complaintPanel = complaint?.result ? (
    <ComplaintResult result={complaint.result} />
  ) : complaint?.open ? (
    <ComplaintForm
      chatId={chatId}
      question={question}
      onCancel={cancelComplaint}
      onFiled={filedComplaint}
    />
  ) : null;

  return (
    <div className={`motion-message flex items-end gap-2.5 my-4 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser &&
        (fromAdmin ? (
          <span className="w-[30px] h-[30px] mb-7 shrink-0 rounded-full bg-info-bg text-info border border-info-border flex items-center justify-center" aria-hidden="true">
            <Landmark className="w-4 h-4" />
          </span>
        ) : (
          <BotAvatar size={30} className="mb-7" />
        ))}

      <div className={`max-w-[88%] sm:max-w-[78%] min-w-0 flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        <div
          className={`rounded-2xl px-3.5 py-2.5 shadow-card ${
            isUser
              ? 'bg-primary text-on-primary rounded-br-md [&_a]:text-on-primary'
              : fromAdmin
                ? 'bg-surface text-text border border-info-border rounded-bl-md'
                : 'bg-surface text-text border border-border rounded-bl-md'
          }`}
        >
          {fromAdmin && (
            <p className="flex items-center gap-1.5 mb-1.5 text-xs font-bold text-info">
              <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
              {message.fromAdmin === 'update' ? 'Updated answer from the university' : 'Answer from the university'}
            </p>
          )}
          {/* What kind of message, when it isn't plain text */}
          {(message.type === 'email' || message.type === 'deadline' || message.isImage || message.type === 'voice' || message.isVoiceResponse) && (
            <div className={`flex items-center gap-1.5 mb-1.5 text-xs font-medium ${isUser ? 'text-on-primary/80' : 'text-muted'}`}>
              {message.type === 'email' && (<><Mail className="w-3.5 h-3.5" /> Email draft</>)}
              {message.type === 'deadline' && (<><Calendar className="w-3.5 h-3.5" /> Deadline</>)}
              {message.isImage && (<><ImageIcon className="w-3.5 h-3.5" /> Image</>)}
              {message.type === 'voice' && (<><Mic className="w-3.5 h-3.5" /> Voice message</>)}
              {message.isVoiceResponse && (<><Volume2 className="w-3.5 h-3.5" /> Reply to your voice message</>)}
            </div>
          )}

          <div className="text-[15px]">
            {message.type === 'voice' && message.isProcessing && (
              <div className={`flex items-center gap-2 text-sm ${isUser ? 'text-on-primary/80' : 'text-ai-bubble-link'}`}>
                <Mic className="w-4 h-4 animate-pulse" />
                <span>Processing voice message...</span>
              </div>
            )}

            {message.isImage ? (
              <img src={message.content} alt="Generated" className="w-full max-w-md mt-1 rounded-lg" loading="lazy" />
            ) : (
              <div className="wrap-break-word">
                {/* With cards below, the reply's bullet list of the same
                    listings (kept for other clients) is left out. */}
                <MarkdownContent
                  content={
                    !isUser && message.listings?.length
                      ? message.content.split('\n').filter((line) => !line.startsWith('- **')).join('\n')
                      : message.content
                  }
                />
              </div>
            )}

            {/* Jobs / scholarships / events the bot found: open on their page */}
            {!isUser && message.listings?.length > 0 && <ListingCards listings={message.listings} />}

            {/* Knowledge-base pages the answer came from (collapsed) */}
            {!isUser && message.answered !== false && <SourceList sources={message.sources} />}

            {message.type === 'voice' && message.voiceMeta && (
              <div className={`text-xs mt-2 ${isUser ? 'text-on-primary/70' : 'text-muted'}`}>
                Duration: {message.voiceMeta.duration}s
                {message.voiceMeta.transcriptionService && (
                  <span className="ml-2">• Service: {message.voiceMeta.transcriptionService}</span>
                )}
              </div>
            )}
          </div>

          {escalated && (
            <div className="flex items-start gap-1.5 text-sm mt-2.5 px-2.5 py-2 rounded-control bg-info-bg text-info border border-info-border">
              <Info className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                I couldn&apos;t answer this, so it has gone to the university admin. Their answer will
                appear here in this chat.
              </span>
            </div>
          )}

          {disliked && !escalated && (
            <div className="flex items-start gap-1.5 text-sm mt-2.5 px-2.5 py-2 rounded-control bg-info-bg text-info border border-info-border">
              <Info className="w-4 h-4 mt-0.5 shrink-0" />
              <span>Thanks. Your question has gone to the university admin; their answer will appear here in this chat.</span>
            </div>
          )}

          {promptComplaint && (
            <div className="flex flex-wrap items-center gap-2 text-sm mt-2.5 px-2.5 py-2 rounded-control bg-surface-muted text-text border border-border">
              <FileWarning className="w-4 h-4 shrink-0 text-nav-active-text" />
              <span className="flex-1 min-w-[160px]">Is this a complaint? Register it with the department.</span>
              <button
                type="button"
                onClick={openComplaint}
                className="h-8 px-3 rounded-control text-sm font-bold bg-primary hover:bg-primary-hover text-on-primary transition-colors focus-ring"
              >
                Register a complaint
              </button>
            </div>
          )}

          {complaintPanel}
        </div>

        {/* Who / when, and actions on replies */}
        <div className={`flex flex-wrap items-center gap-x-1 gap-y-0.5 mt-1 px-1 text-[11px] text-muted ${isUser ? 'justify-end' : ''}`}>
          <span className="mr-1">
            {isUser ? 'You' : fromAdmin ? 'University admin' : 'UniAssist'} · {moment(message.timestamp).format('h:mm A')}
          </span>
          {showRating && (
            <span className="inline-flex items-center" role="group" aria-label="Was this helpful?">
              <button
                type="button"
                onClick={rateUp}
                disabled={!!ratingPending || disliked}
                aria-pressed={feedback === 'up'}
                title="Helpful"
                aria-label="Helpful"
                className={`w-7 h-7 rounded-control inline-flex items-center justify-center transition-colors disabled:cursor-default focus-ring ${
                  feedback === 'up' ? 'text-nav-active-text bg-nav-active-bg' : 'text-label enabled:hover:bg-nav-hover enabled:hover:text-heading'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" fill={feedback === 'up' ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                onClick={rateDown}
                disabled={!!ratingPending || disliked}
                aria-pressed={feedback === 'down'}
                title={disliked ? 'Sent to the university admin' : 'Not helpful: send this question to the university admin'}
                aria-label="Not helpful"
                className={`w-7 h-7 rounded-control inline-flex items-center justify-center transition-colors disabled:cursor-default focus-ring ${
                  feedback === 'down' ? 'text-info bg-info-bg' : 'text-label enabled:hover:bg-nav-hover enabled:hover:text-heading'
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" fill={feedback === 'down' ? 'currentColor' : 'none'} />
              </button>
            </span>
          )}
          {showComplaint && !promptComplaint && (
            <button
              type="button"
              onClick={openComplaint}
              disabled={!!complaintState}
              className={actionClass(complaintState === 'filed')}
              title={
                complaintState === 'filed'
                  ? 'A complaint was registered from this chat'
                  : 'Send this problem to the right department as an official complaint'
              }
            >
              {complaintState === 'filed' ? <Check className="w-3.5 h-3.5" /> : <FileWarning className="w-3.5 h-3.5" />}
              {complaintState === 'filed' ? 'Complaint registered' : 'Register a complaint'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(Message);
