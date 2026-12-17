import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useDispatch, useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import axios from "../../utils/axios";
import { appendMessages, patchMessage, setSelectedChat } from "../../redux/slices/chatSlice";
import Message from "../components/Message";
import ChatComposer from "../components/ChatComposer";
import ChatWaitIndicator from "../../components/ChatWaitIndicator";
import BotAvatar from "../../components/BotAvatar";
import toast from "react-hot-toast";
import { Book, Briefcase, Building, Wallet } from "lucide-react";

const EMPTY = [];

// Starter questions on an empty chat (clicking one sends it).
const STARTERS = [
  { Icon: Wallet, text: "What is the fee structure for the Bachelor programs?" },
  { Icon: Building, text: "Is MAJU recognized by H.E.C?" },
  { Icon: Book, text: "In which areas MAJU offer degrees?" },
  { Icon: Briefcase, text: "Show me jobs that match my profile" },
];

// The user question each assistant message replied to (by index), so every
// Message gets a plain string prop instead of a lookup closure.
const questionsByIndex = (messages) => {
  const out = new Array(messages.length).fill("");
  let last = "";
  messages.forEach((m, i) => {
    if (m?.role === "user") {
      if (!m.isImage && typeof m.content === "string" && m.content.trim()) last = m.content.trim();
    } else {
      out[i] = last;
    }
  });
  return out;
};

const ChatPage = () => {
  const dispatch = useDispatch();
  const containRef = useRef(null);
  const selectedChat = useSelector((s) => s.chat.selectedChat);
  const user = useSelector((s) => s.auth.user);
  const token = useSelector((s) => s.auth.token);
  const chatId = selectedChat?._id;

  // Chats waiting for a reply: { [chatId]: { userMsg, startedAt } }. Several
  // chats can wait at once; within one chat Send waits for the reply so the
  // conversation stays in order.
  const [pending, setPending] = useState({});
  // Thumbs up/down being saved, keyed `${chatId}:${index}`.
  const [rating, setRating] = useState({});
  // "Register a complaint" per assistant message, same keys:
  // { open: true } while the form shows, { result } once filed.
  const [complaints, setComplaints] = useState({});

  const stored = selectedChat?.messages || EMPTY;
  const pendingHere = chatId ? pending[chatId] : undefined;
  // The stored conversation plus this chat's optimistic question (until the
  // reply lands and appendMessages stores both).
  const messages = useMemo(
    () =>
      pendingHere && !stored.includes(pendingHere.userMsg) ? [...stored, pendingHere.userMsg] : stored,
    [stored, pendingHere]
  );
  const questions = useMemo(() => questionsByIndex(messages), [messages]);

  // Latest values for the stable callbacks below (they must not change
  // identity, or every memoised Message would re-render).
  const latest = useRef({});
  useLayoutEffect(() => {
    latest.current = { chatId, messages, rating, pending, token };
  });

  const waiting = !!pendingHere;
  useEffect(() => {
    if (messages.length || waiting) containRef.current?.scrollTo({ top: containRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, chatId, waiting]);

  const openComplaint = useCallback((index) => {
    const id = latest.current.chatId;
    if (!id) return;
    const key = `${id}:${index}`;
    setComplaints((c) => (c[key] ? c : { ...c, [key]: { open: true } }));
  }, []);

  const closeComplaint = useCallback((index) => {
    const key = `${latest.current.chatId}:${index}`;
    setComplaints((c) => {
      if (!c[key]) return c;
      const next = { ...c };
      delete next[key];
      return next;
    });
  }, []);

  const complaintFiled = useCallback((index, result) => {
    const key = `${latest.current.chatId}:${index}`;
    setComplaints((c) => ({ ...c, [key]: { result } }));
    if (!result.duplicate) toast.success("Complaint registered");
  }, []);

  // Thumbs up / down on the reply at `index`. Down sends the question to the
  // university admin; their answer is added to this chat later.
  const handleRate = useCallback(
    async (index, value) => {
      const { chatId: id, rating: busy, token: authToken } = latest.current;
      if (!id) return;
      const key = `${id}:${index}`;
      if (busy[key]) return;
      setRating((r) => ({ ...r, [key]: value }));
      try {
        const { data } = await axios.post(
          "/api/question/feedback",
          { chatId: id, index, rating: value },
          { headers: { Authorization: authToken } }
        );
        if (!data.success) throw new Error(data.message);
        dispatch(patchMessage({ chatId: id, index, patch: { feedback: data.feedback, ...(data.questionId && { questionId: data.questionId }) } }));
        if (data.feedback === "down") toast.success("Sent to the university admin");
      } catch (error) {
        toast.error(error.response?.data?.message || error.message || "Couldn't save your rating");
      } finally {
        setRating((r) => {
          const next = { ...r };
          delete next[key];
          return next;
        });
      }
    },
    [dispatch]
  );

  // A notification can link straight to a chat: /chat?chat=<id>.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedChat = searchParams.get("chat");
  useEffect(() => {
    if (!linkedChat) return;
    let cancelled = false;
    axios
      .get(`/api/chat/${linkedChat}`, { headers: { Authorization: token } })
      .then(({ data }) => {
        if (!cancelled && data.success) dispatch(setSelectedChat(data.chat));
      })
      .catch(() => toast.error("Couldn't open that chat"))
      .finally(() => {
        if (!cancelled) setSearchParams({}, { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [linkedChat, token, dispatch, setSearchParams]);

  // Called by the composer with already-validated text. Resolves to
  // { restore: true } when the text should go back into the input.
  const handleSend = useCallback(
    async (text, mode) => {
      const { chatId: id, pending: waiting, token: authToken } = latest.current;
      if (!id || waiting[id]) return { restore: true };

      const userMsg = { role: "user", content: text, timestamp: Date.now(), type: mode };
      // Commit the bubble before awaiting the request, so it never shows up
      // after a fast reply.
      flushSync(() => {
        setPending((p) => ({ ...p, [id]: { userMsg, startedAt: Date.now() } }));
      });

      try {
        const { data } = await axios.post(
          `/api/message/${mode}`,
          { chatId: id, prompt: text },
          { headers: { Authorization: authToken } }
        );
        if (!data.success) {
          toast.error(data.message || "Failed to send message");
          return { restore: latest.current.chatId === id };
        }
        // `answered` / `escalated` drive the "sent to the admin" note.
        // `suggestComplaint` highlights "Register a complaint" on the reply.
        const answered = data.answered ?? data.reply?.answered;
        const escalated = data.escalated ?? data.reply?.escalated;
        const suggestComplaint = data.suggestComplaint ?? data.reply?.suggestComplaint;
        const reply = {
          ...data.reply,
          timestamp: Date.now(),
          ...(typeof answered === "boolean" && { answered }),
          ...(typeof escalated === "boolean" && { escalated }),
          ...(typeof suggestComplaint === "boolean" && { suggestComplaint }),
          ...(data.questionId && { questionId: data.questionId }),
        };
        dispatch(appendMessages({ chatId: id, messages: [userMsg, reply], chatName: data.chatName }));
        if (latest.current.chatId !== id) {
          toast.success(`UniAssist replied in "${data.chatName || "another chat"}"`);
        }
        return {};
      } catch (error) {
        toast.error(error.response?.data?.message || error.message || "Failed to send message");
        return { restore: latest.current.chatId === id };
      } finally {
        setPending((p) => {
          if (!p[id]) return p;
          const next = { ...p };
          delete next[id];
          return next;
        });
      }
    },
    [dispatch]
  );

  const canComplain = user?.role !== "admin" && user?.role !== "staff";

  const firstName = (user?.name || "").trim().split(/\s+/)[0];

  return (
    <div className="flex flex-col h-full overflow-hidden bg-bg">
      <div ref={containRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className="w-full max-w-3xl mx-auto px-4 md:px-6 py-6">
          {messages.length === 0 ? (
            <div className="motion-fade-up flex flex-col items-center text-center pt-4 md:pt-12 [@media(max-height:720px)]:pt-0">
              <BotAvatar size={64} className="[@media(max-height:720px)]:!w-12 [@media(max-height:720px)]:!h-12" />
              <h1 className="mt-4 text-2xl md:text-[28px] font-extrabold text-heading tracking-tight">
                {firstName ? `Hi ${firstName}, how can I help?` : "How can I help?"}
              </h1>
              <p className="mt-2 max-w-md text-[15px] text-muted">
                Ask about admissions, fees, exams and campus life, or find jobs and scholarships that fit you. You can
                also use your voice.
              </p>
              <div className="motion-stagger mt-8 [@media(max-height:720px)]:mt-5 w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {STARTERS.map((starter) => (
                  <button
                    key={starter.text}
                    type="button"
                    onClick={() => handleSend(starter.text, "text")}
                    disabled={!chatId || waiting}
                    className="lift flex items-start gap-3 p-3 sm:p-4 text-left rounded-card border border-border bg-surface shadow-card hover:border-primary-200 hover:shadow-panel disabled:opacity-60 focus-ring"
                  >
                    <span className="w-9 h-9 shrink-0 rounded-control bg-icon-box text-nav-active-text flex items-center justify-center">
                      <starter.Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                    </span>
                    <span className="text-sm font-medium text-text pt-1.5">{starter.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message, index) => {
              const key = `${chatId}:${index}`;
              const actionable = message.role !== "user" && index !== 0;
              return (
                <Message
                  key={key}
                  message={message}
                  index={index}
                  chatId={chatId}
                  question={actionable ? questions[index] : undefined}
                  onRate={actionable ? handleRate : undefined}
                  ratingPending={rating[key]}
                  onRegisterComplaint={actionable && canComplain ? openComplaint : undefined}
                  complaint={complaints[key]}
                  onComplaintCancel={closeComplaint}
                  onComplaintFiled={complaintFiled}
                />
              );
            })
          )}

          {pendingHere && <ChatWaitIndicator startedAt={pendingHere.startedAt} />}
        </div>
      </div>

      <ChatComposer chatId={chatId} busy={!!pendingHere} onSend={handleSend} />
    </div>
  );
};

export default ChatPage;
