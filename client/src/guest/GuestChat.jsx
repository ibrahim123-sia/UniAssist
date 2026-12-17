import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  sendGuestMessage,
  clearGuestSession,
  MAX_GUEST_MESSAGE_CHARS,
} from "../redux/slices/guestSlice";
import MarkdownContent from "../components/MarkdownContent";
import SourceList from "../components/SourceList";
import TurnstileWidget from "../components/TurnstileWidget";
import { TURNSTILE_SITE_KEY } from "../utils/turnstile";
import ChatWaitIndicator from "../components/ChatWaitIndicator";
import BrandMark from "../components/BrandMark";
import BotAvatar from "../components/BotAvatar";
import ThemeToggle from "../components/ThemeToggle";
import { ArrowUp, Book, Building, FileText, History, Mic, SquarePen, Ticket, Wallet } from "lucide-react";
import toast from "react-hot-toast";

const formatClock = (timestamp) =>
  new Date(timestamp || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// Starter questions, shown as cards while the chat is empty.
const SUGGESTED_TOPICS = [
  { icon: Wallet, text: "What is the fee structure for the Bachelor programs?" },
  { icon: FileText, text: "What documents are required at the time of admission?" },
  { icon: Building, text: "Is MAJU recognized by H.E.C?" },
  { icon: Book, text: "In which areas MAJU offer degrees?" },
];

// What a free account adds (under the starter cards).
const ACCOUNT_PERKS = [
  { icon: History, text: "Chats saved to your history" },
  { icon: Mic, text: "Ask with your voice" },
  { icon: Ticket, text: "Raise requests to the university" },
];

// One guest chat bubble. Memoised on the stored message object, so typing in
// the composer never re-renders (or re-parses the markdown of) old messages.
const GuestMessage = memo(({ message, onRegister }) => {
  const isUser = message.role === "user";
  return (
    <div className={`motion-message flex items-end gap-2.5 mb-4 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && <BotAvatar size={30} className="mb-5" />}
      <div className={`max-w-[85%] md:max-w-[78%] flex flex-col ${isUser ? "items-end" : "items-start"}`}>
        <div
          className={`rounded-2xl px-3.5 py-2.5 ${
            isUser
              ? "bg-primary text-on-primary rounded-br-md shadow-card"
              : "bg-surface text-text border border-border rounded-bl-md shadow-card"
          }`}
        >
          {isUser ? (
            <p className="text-[15px] wrap-break-word whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="text-[15px] wrap-break-word min-w-0">
              <MarkdownContent content={message.content} />
              {message.answered !== false && <SourceList sources={message.sources} />}
            </div>
          )}
          {!isUser && message.answered === false && (
            <p className="text-sm mt-2 px-2.5 py-2 rounded-control bg-info-bg text-info border border-info-border">
              <button type="button" onClick={onRegister} className="font-semibold underline underline-offset-2 focus-ring rounded-sm">
                Create a free account
              </button>{" "}
              to send this question to the university directly.
            </p>
          )}
        </div>
        <p className="text-[11px] text-muted mt-1 px-1">
          {isUser ? "You" : "UniAssist"} · {formatClock(message.timestamp)}
        </p>
      </div>
    </div>
  );
});
GuestMessage.displayName = "GuestMessage";

// The guest input box. Its text lives here, so keystrokes only re-render
// this component. onSend(text) -> Promise<{ restore?: boolean }>.
// `awaitingCheck`: the security check above isn't done yet.
const GuestComposer = memo(({ busy, awaitingCheck, onSend }) => {
  const [inputMessage, setInputMessage] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    const text = inputMessage.trim();
    if (!text || busy || awaitingCheck) return;
    setInputMessage("");
    const result = await onSend(text);
    // Give the question back so the user can retry without retyping it.
    if (result?.restore) setInputMessage((current) => current || text);
  };

  const blocked = busy || awaitingCheck || !inputMessage.trim();
  const sendLabel = busy
    ? "Wait for UniAssist to finish replying"
    : awaitingCheck
      ? "Complete the security check first"
      : "Send message";
  return (
    <form onSubmit={submit}>
      <div className="flex items-center gap-2 p-1.5 pl-4 rounded-full border border-border bg-surface shadow-panel transition-[border-color,box-shadow] focus-within:border-primary focus-within:shadow-[var(--focus-ring)]">
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          maxLength={MAX_GUEST_MESSAGE_CHARS}
          aria-label="Message"
          enterKeyHint="send"
          placeholder="Ask anything about MAJU…"
          className="flex-1 min-w-0 h-10 bg-transparent outline-none text-text placeholder:text-placeholder text-[15px]"
        />
        <button
          type="submit"
          disabled={blocked}
          aria-label={sendLabel}
          title={sendLabel}
          className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-colors focus-ring ${
            blocked ? "bg-disabled-bg text-disabled-text cursor-not-allowed" : "bg-primary hover:bg-primary-hover text-on-primary"
          }`}
        >
          <ArrowUp className="w-5 h-5" strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted">
        UniAssist can make mistakes. Check important details with the university.
      </p>
    </form>
  );
});
GuestComposer.displayName = "GuestComposer";

const GuestChat = () => {
  const dispatch = useDispatch();
  const theme = useSelector((s) => s.theme.theme);
  const guestMessages = useSelector((s) => s.guest.guestMessages);
  const guestSessionId = useSelector((s) => s.guest.guestSessionId);

  const navigate = useNavigate();
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);

  // Timestamp while a reply is awaited (drives the typing indicator).
  const [pendingSince, setPendingSince] = useState(null);
  const isLoading = pendingSince !== null;
  const busyRef = useRef(false);

  // Cloudflare Turnstile (only with VITE_TURNSTILE_SITE_KEY): the server
  // checks it once per guest session, so the widget shows until a message
  // has gone through. A rejected or used-up token remounts it (new key).
  const [captchaToken, setCaptchaToken] = useState(null);
  const [humanChecked, setHumanChecked] = useState(false);
  const [captchaKey, setCaptchaKey] = useState(0);
  const needsCheck = Boolean(TURNSTILE_SITE_KEY) && !humanChecked;
  const checkRef = useRef({ needsCheck, captchaToken });
  useEffect(() => {
    checkRef.current = { needsCheck, captchaToken };
  }, [needsCheck, captchaToken]);
  const freshCheck = useCallback(() => {
    setHumanChecked(false);
    setCaptchaToken(null);
    setCaptchaKey((k) => k + 1);
  }, []);

  // Scroll to bottom when messages arrive or the typing indicator appears.
  // (Not for the empty chat: its welcome starts at the top.)
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el && (guestMessages.length || isLoading)) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [guestMessages.length, isLoading]);

  const goRegister = useCallback(() => navigate("/register"), [navigate]);

  // Stable so the memoised composer never re-renders while the user types.
  const handleSend = useCallback(
    async (text) => {
      if (busyRef.current) return { restore: true };
      const check = checkRef.current;
      if (check.needsCheck && !check.captchaToken) {
        toast.error("Please complete the security check first.");
        return { restore: true };
      }
      busyRef.current = true;
      setPendingSince(Date.now());
      const turnstileToken = check.needsCheck ? check.captchaToken : undefined;
      try {
        const result = await dispatch(sendGuestMessage({ message: text, turnstileToken })).unwrap();
        if (!result.success) {
          toast.error(result.message || "Failed to send message");
          // The token may have been spent (or the session expired): get a new one.
          if (result.captchaRequired || turnstileToken) freshCheck();
          return { restore: true };
        }
        if (turnstileToken) {
          setHumanChecked(true);
          setCaptchaToken(null);
        }
        return {};
      } catch (error) {
        console.error("Chat error:", error);
        toast.error("Failed to get response. Please try again.");
        return { restore: true };
      } finally {
        busyRef.current = false;
        setPendingSince(null);
      }
    },
    [dispatch, freshCheck]
  );

  const handleSuggestedTopic = (topic) => handleSend(topic);

  const handleClearChat = () => {
    dispatch(clearGuestSession());
    // A new session needs the security check again.
    if (TURNSTILE_SITE_KEY) freshCheck();
    toast.success("Started a new chat.");
  };

  const hasChat = guestMessages.length > 0;
  // "New chat" also resets a server session that has no messages shown yet.
  const canReset = hasChat || Boolean(guestSessionId);

  return (
    <div className="flex flex-col h-screen bg-bg">
      {/* Top bar: no sidebar for guests (no history, no menu to show) */}
      <header className="flex items-center gap-2 sm:gap-3 px-3 sm:px-6 h-16 border-b border-border bg-surface shrink-0">
        <Link to="/" className="flex items-center gap-2.5 rounded-control focus-ring shrink-0">
          <BrandMark size={34} />
          <span className="hidden sm:block text-[19px] font-extrabold text-heading leading-tight">UniAssist</span>
        </Link>
        <span className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-nav-active-bg text-nav-active-text text-xs font-semibold whitespace-nowrap shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
          <span>
            Guest<span className="hidden min-[400px]:inline"> mode</span>
          </span>
        </span>
        <span className="hidden lg:block text-xs text-muted truncate">This chat isn't saved.</span>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {canReset && (
            <button
              onClick={handleClearChat}
              title="New chat"
              aria-label="New chat"
              className="inline-flex items-center gap-1.5 h-10 px-2.5 sm:px-3 rounded-control border border-border text-sm font-semibold text-label hover:bg-nav-hover transition-colors focus-ring"
            >
              <SquarePen className="w-4 h-4" aria-hidden="true" />
              <span className="hidden md:inline">New chat</span>
            </button>
          )}
          <ThemeToggle className="!w-10 !h-10" />
          <Link
            to="/login"
            className="hidden sm:inline-flex items-center h-10 px-3.5 rounded-control text-sm font-semibold text-label hover:bg-nav-hover transition-colors focus-ring"
          >
            Sign in
          </Link>
          <button
            onClick={goRegister}
            className="lift inline-flex items-center h-10 px-3 sm:px-3.5 whitespace-nowrap rounded-control bg-primary hover:bg-primary-hover text-on-primary text-sm font-bold focus-ring"
          >
            <span className="sm:hidden">Sign up</span>
            <span className="hidden sm:inline">Create account</span>
          </button>
        </div>
      </header>

      {/* Chat area */}
      <div className="flex-1 flex flex-col overflow-hidden min-h-0">
        {/* Messages */}
        <div ref={messagesContainerRef} className="flex-1 overflow-y-auto overscroll-contain">
          <div className="w-full max-w-3xl mx-auto px-4 md:px-6 py-6">
            {!hasChat && (
              <div className="motion-fade-up flex flex-col items-center text-center pt-4 md:pt-10 [@media(max-height:720px)]:pt-0">
                <BotAvatar size={64} className="[@media(max-height:720px)]:!w-12 [@media(max-height:720px)]:!h-12 [@media(max-height:450px)]:hidden" />
                <h2 className="mt-4 [@media(max-height:450px)]:mt-0 text-2xl md:text-[28px] font-extrabold text-heading tracking-tight">
                  Hi, I'm UniAssist
                </h2>
                <p className="mt-2 max-w-md text-[15px] text-muted [@media(max-height:450px)]:hidden">
                  Ask me about admissions, programs, fees, deadlines and campus life at MAJU. I answer from official
                  university pages.
                </p>
                <div className="motion-stagger mt-8 [@media(max-height:720px)]:mt-5 w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  {SUGGESTED_TOPICS.slice(0, 4).map((topic) => (
                    <button
                      key={topic.text}
                      onClick={() => handleSuggestedTopic(topic.text)}
                      className="lift flex items-start gap-3 p-3 sm:p-4 text-left rounded-card border border-border bg-surface shadow-card hover:border-primary-200 hover:shadow-panel focus-ring"
                    >
                      <span className="w-9 h-9 shrink-0 rounded-control bg-icon-box text-nav-active-text flex items-center justify-center">
                        <topic.icon className="w-[18px] h-[18px]" aria-hidden="true" />
                      </span>
                      <span className="text-sm font-medium text-text pt-1.5">{topic.text}</span>
                    </button>
                  ))}
                </div>

                {/* What a free account adds */}
                <div className="mt-6 w-full flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 rounded-card border border-dashed border-border-strong px-4 py-3 text-left">
                  <ul className="flex-1 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-label">
                    {ACCOUNT_PERKS.map((perk) => (
                      <li key={perk.text} className="inline-flex items-center gap-1.5">
                        <perk.icon className="w-4 h-4 text-nav-active-text" aria-hidden="true" />
                        {perk.text}
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm text-muted shrink-0">
                    <button onClick={goRegister} className="font-semibold text-link hover:text-link-hover rounded-sm focus-ring">
                      Create a free account
                    </button>
                    <span className="sm:hidden">
                      {" "}or{" "}
                      <Link to="/login" className="font-semibold text-link hover:text-link-hover rounded-sm focus-ring">
                        sign in
                      </Link>
                    </span>
                  </p>
                </div>
              </div>
            )}

            {guestMessages.map((message, index) => (
              <GuestMessage key={`${index}:${message.role}`} message={message} onRegister={goRegister} />
            ))}

            {isLoading && <ChatWaitIndicator startedAt={pendingSince} />}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="w-full max-w-3xl mx-auto px-4 md:px-6 pb-4 pt-1">
          {needsCheck && (
            <div className="flex justify-center mb-2">
              <TurnstileWidget key={captchaKey} theme={theme} onToken={setCaptchaToken} />
            </div>
          )}
          <GuestComposer busy={isLoading} awaitingCheck={needsCheck && !captchaToken} onSend={handleSend} />
        </div>
      </div>
    </div>
  );
};

export default GuestChat;
