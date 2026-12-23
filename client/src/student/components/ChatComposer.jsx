import React, { memo, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import axios from "../../utils/axios";
import toast from "react-hot-toast";
import { ArrowUp, Mic } from "lucide-react";
import { ProgressLine } from "../../components/ProgressSteps";

const MAX_PROMPT_CHARS = 4000;
const TRANSCRIBE_TIMEOUT_MS = 90000;

// The language the student speaks in a voice message. Auto lets the server
// decide (it leans towards Urdu when the chat is in Roman Urdu); Urdu speech
// comes back written in Roman Urdu. Remembered in this browser.
const VOICE_LANGUAGES = [
  ["auto", "Auto"],
  ["en", "English"],
  ["ur", "Urdu"],
];
const VOICE_LANGUAGE_KEY = "uniassist.voiceLanguage";
const savedVoiceLanguage = () => {
  try {
    const v = localStorage.getItem(VOICE_LANGUAGE_KEY);
    return VOICE_LANGUAGES.some(([value]) => value === v) ? v : "auto";
  } catch {
    return "auto";
  }
};

// Convert blob to base64
const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// Format time (MM:SS)
const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
};

// Aborted by our timeout (AbortController -> axios CanceledError) or by
// axios' own timeout.
const isTimeout = (error) =>
  axios.isCancel(error) ||
  error?.code === "ERR_CANCELED" ||
  error?.code === "ECONNABORTED" ||
  error?.name === "AbortError" ||
  error?.name === "CanceledError";

/**
 * The student chat input: text box, mode and voice recording/transcription.
 * All keystroke/recording state lives here, so typing re-renders only this
 * component — never the message list above it. (Starter questions are cards
 * on the empty chat, in ChatPage.)
 *
 * onSend(text, mode) -> Promise<{ restore?: boolean }>: `restore` puts the
 * text back (the send failed and the user is still on that chat).
 * `busy`: this chat is waiting for a reply (Send disabled, reason shown).
 */
const ChatComposer = ({ chatId, busy, onSend }) => {
  const token = useSelector((s) => s.auth.token);

  const [prompt, setPrompt] = useState("");
  const [mode] = useState("text");

  // Voice recording states
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  // Timestamp while /api/message/transcribe runs (drives "Transcribing… 12 s").
  const [transcribingSince, setTranscribingSince] = useState(null);
  const isProcessingVoice = transcribingSince !== null;
  const [voiceLanguage, setVoiceLanguage] = useState(savedVoiceLanguage);
  // Read when the recording stops (the choice can change while recording).
  const voiceLanguageRef = useRef(voiceLanguage);
  useEffect(() => {
    voiceLanguageRef.current = voiceLanguage;
  }, [voiceLanguage]);

  const chooseVoiceLanguage = (value) => {
    setVoiceLanguage(value);
    try {
      localStorage.setItem(VOICE_LANGUAGE_KEY, value);
    } catch {
      // storage blocked: the choice lasts for this page only
    }
  };

  const timerRef = useRef(null);
  const recordingTimeRef = useRef(0);
  const audioChunksRef = useRef([]);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  // Set by Cancel (and unmount) so onstop discards the audio instead of
  // transcribing it.
  const cancelledRef = useRef(false);
  const mountedRef = useRef(true);
  const chatIdRef = useRef(chatId);
  useEffect(() => {
    chatIdRef.current = chatId;
  }, [chatId]);

  // Release the microphone if the user navigates away mid-recording.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      if (timerRef.current) clearInterval(timerRef.current);
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // already stopped
        }
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const resetRecordingTime = () => {
    setRecordingTime(0);
    recordingTimeRef.current = 0;
  };

  // Transcribe ONLY and drop the text into the input field. The user
  // reviews/edits it and presses Send themselves.
  const processVoiceMessage = async (audioBlob, duration) => {
    if (!chatIdRef.current) {
      toast.error("Please select a chat to record voice messages");
      return;
    }
    const sizeMB = audioBlob.size / (1024 * 1024);
    if (sizeMB > 2) {
      toast.error(`Voice message is ${sizeMB.toFixed(2)}MB. Maximum size is 2MB.`);
      return;
    }
    if (sizeMB < 0.001 || duration < 1) {
      toast.error("Recording is too short. Please speak for at least 1 second.");
      return;
    }
    if (duration < 2 && sizeMB < 0.01) {
      toast.error("No speech detected. Please speak clearly.");
      return;
    }

    setTranscribingSince(Date.now());
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS);
    try {
      const base64Audio = await blobToBase64(audioBlob);
      const { data } = await axios.post(
        "/api/message/transcribe",
        {
          audioUrl: base64Audio,
          duration,
          fileSize: sizeMB.toFixed(2),
          language: voiceLanguageRef.current,
          chatId: chatIdRef.current,
        },
        {
          headers: { Authorization: token, "Content-Type": "application/json" },
          signal: controller.signal,
        }
      );
      if (!mountedRef.current) return;

      if (data.success && data.transcription) {
        // Added to whatever is already typed, so nothing the user wrote is lost.
        const text = String(data.transcription).trim();
        setPrompt((cur) => (cur.trim() ? `${cur.trimEnd()} ${text}` : text).slice(0, MAX_PROMPT_CHARS));
        toast.success("Voice transcribed. Review and send when ready.");
        if (data.transcriptionDetails?.isFallback) {
          toast("Voice transcribed with basic fallback. Text may be less accurate.", {
            icon: "⚠️",
            duration: 4000,
          });
        }
      } else if (data.message?.includes("No speech detected") || data.message?.includes("too short")) {
        toast.error("No speech detected. Please speak clearly and try again.");
      } else {
        toast.error(data.message || "Failed to transcribe voice message");
      }
    } catch (error) {
      if (!mountedRef.current) return;
      console.error("Error transcribing voice:", error);
      if (isTimeout(error)) {
        toast.error("Transcription took too long. Please try again.");
      } else if (error.response?.status === 413) {
        toast.error("Voice message too large. Please record a shorter message (max 2MB).");
      } else if (error.response?.status === 400) {
        const errorMsg = error.response.data?.message || "Invalid audio format.";
        toast.error(
          errorMsg.includes("too small") || errorMsg.includes("speak longer")
            ? "Recording too short. Please speak for at least 2-3 seconds."
            : errorMsg
        );
      } else if (error.response?.status >= 500) {
        toast.error(error.response.data?.message || "Server error transcribing voice. Please try again.");
      } else if (error.code === "ERR_NETWORK") {
        toast.error("Network error. Please check your connection.");
      } else {
        toast.error("Failed to transcribe voice message. Please try again.");
      }
    } finally {
      clearTimeout(timeoutId);
      if (mountedRef.current) setTranscribingSince(null);
    }
  };

  const startRecording = async () => {
    if (!chatId) {
      toast.error("Please select or create a chat first");
      return;
    }
    // getUserMedia only exists on secure origins (https or localhost).
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice needs HTTPS or localhost");
      return;
    }
    if (typeof window.MediaRecorder === "undefined") {
      toast.error("Voice recording isn't supported in this browser.");
      return;
    }

    try {
      clearTimer();
      audioChunksRef.current = [];

      const stream = await navigator.mediaDevices
        .getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            sampleRate: 16000,
            channelCount: 1,
          },
        })
        .catch((error) => {
          console.error("Microphone access error:", error);
          if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
            toast.error("Microphone access denied. Please check browser permissions.");
          } else if (error.name === "NotFoundError") {
            toast.error("No microphone found on your device.");
          } else {
            toast.error(`Microphone error: ${error.message}`);
          }
          throw error;
        });

      let mimeType = "";
      if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) mimeType = "audio/webm;codecs=opus";
      else if (MediaRecorder.isTypeSupported("audio/webm")) mimeType = "audio/webm";

      streamRef.current = stream;
      let recorder;
      try {
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
      } catch (error) {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        toast.error("Voice recording isn't supported in this browser.");
        throw error;
      }
      recorderRef.current = recorder;
      cancelledRef.current = false;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        if (mountedRef.current) setIsRecording(false);
        clearTimer();
        stream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        if (recorderRef.current === recorder) recorderRef.current = null;

        const duration = recordingTimeRef.current;
        if (mountedRef.current) resetRecordingTime();
        if (cancelledRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType || "audio/webm" });
        audioChunksRef.current = [];
        await processVoiceMessage(audioBlob, duration);
      };

      recorder.onerror = (event) => {
        console.error("Recorder error:", event);
        toast.error("Recording error. Please try again.");
        stream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        clearTimer();
        audioChunksRef.current = [];
        setIsRecording(false);
        resetRecordingTime();
      };

      recorder.start(100);
      setIsRecording(true);
      resetRecordingTime();

      timerRef.current = setInterval(() => {
        recordingTimeRef.current += 1;
        setRecordingTime(recordingTimeRef.current);
        // Stop recording at 30 seconds
        if (recordingTimeRef.current >= 30) {
          clearTimer();
          if (recorder.state === "recording") {
            recorder.stop();
            toast("Recording stopped automatically after 30 seconds.", { icon: "ℹ️" });
          }
        }
      }, 1000);
    } catch (error) {
      console.error("Error starting recording:", error);
      setIsRecording(false);
      resetRecordingTime();
      clearTimer();
    }
  };

  // Stop recording and transcribe
  const stopRecording = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state === "recording") {
      try {
        recorder.stop();
      } catch (error) {
        console.error("Error stopping recording:", error);
      }
    }
    clearTimer();
  };

  const cancelRecording = () => {
    cancelledRef.current = true;
    stopRecording();
    setIsRecording(false);
    resetRecordingTime();
    toast("Recording cancelled", { icon: "ℹ️" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || !chatId || busy || isRecording || isProcessingVoice) return;
    if (trimmed.length > MAX_PROMPT_CHARS) {
      toast.error(`Message is too long (max ${MAX_PROMPT_CHARS} characters).`);
      return;
    }
    setPrompt("");
    const result = await onSend(trimmed, mode);
    // Give the question back so the user can retry without retyping it.
    if (result?.restore && mountedRef.current) setPrompt((cur) => cur || trimmed);
  };

  const sendBlocked = busy || !prompt.trim() || !chatId || isRecording || isProcessingVoice;
  const sendTitle = busy
    ? "Wait for UniAssist to finish replying in this chat"
    : !chatId
    ? "Select or create a chat first"
    : "Send message";

  return (
    <div className="w-full max-w-3xl mx-auto px-4 md:px-6 pb-4 pt-1">
      {isRecording ? (
        <>
          <div className="flex items-center justify-between gap-3 p-2 pl-3 rounded-full border border-danger-border bg-surface shadow-panel">
            <div className="flex items-center gap-3 min-w-0">
              <span className="relative flex w-3 h-3 shrink-0" aria-hidden="true">
                <span className="absolute inset-0 rounded-full bg-danger opacity-60 motion-safe:animate-ping" />
                <span className="relative w-3 h-3 rounded-full bg-danger" />
              </span>
              <span className="font-bold text-heading tabular-nums">{formatTime(recordingTime)}</span>
              <span className="text-sm text-muted truncate">Recording… (up to 30 s)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cancelRecording}
                className="h-10 px-4 text-sm font-semibold rounded-full text-label hover:bg-nav-hover transition-colors focus-ring"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="h-10 px-4 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-bold transition-colors focus-ring"
              >
                Stop &amp; transcribe
              </button>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-muted">
            <span id="voice-language-label">Spoken language</span>
            <div role="radiogroup" aria-labelledby="voice-language-label" className="flex items-center p-0.5 rounded-full bg-nav-hover">
              {VOICE_LANGUAGES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={voiceLanguage === value}
                  onClick={() => chooseVoiceLanguage(value)}
                  className={`h-6 px-2.5 rounded-full text-[11px] font-semibold transition-colors focus-ring ${
                    voiceLanguage === value ? "bg-surface text-heading shadow-sm" : "text-muted hover:text-heading"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="flex items-center gap-1.5 p-1.5 pl-4 rounded-full border border-border bg-surface shadow-panel transition-[border-color,box-shadow] focus-within:border-primary focus-within:shadow-[var(--focus-ring)]">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={MAX_PROMPT_CHARS}
              type="text"
              aria-label="Message"
              enterKeyHint="send"
              placeholder={mode === "email" ? "Write email content…" : "Ask anything, or use the mic…"}
              className="flex-1 min-w-0 h-10 bg-transparent outline-none text-text placeholder:text-placeholder text-[15px]"
              disabled={isProcessingVoice}
            />
            {!isProcessingVoice && (
              <button
                type="button"
                onClick={startRecording}
                disabled={!chatId}
                className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-label hover:text-heading hover:bg-nav-hover transition-colors disabled:text-disabled-text disabled:cursor-not-allowed focus-ring"
                title="Record a voice question"
                aria-label="Record a voice question"
              >
                <Mic className="w-5 h-5" strokeWidth={2} />
              </button>
            )}
            <button
              type="submit"
              disabled={sendBlocked}
              aria-label={sendTitle}
              title={sendTitle}
              className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-colors focus-ring ${
                sendBlocked
                  ? "bg-disabled-bg text-disabled-text cursor-not-allowed"
                  : "bg-primary hover:bg-primary-hover text-on-primary"
              }`}
            >
              {busy ? (
                <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="w-5 h-5" strokeWidth={2.4} aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="mt-2 min-h-4 flex justify-center text-center text-[11px] text-muted">
            {isProcessingVoice ? (
              <ProgressLine label="Transcribing your voice…" startedAt={transcribingSince} className="text-[11px]" />
            ) : busy ? (
              "UniAssist is replying. You can send your next message when it's done."
            ) : (
              "UniAssist can make mistakes. Check important details with the university."
            )}
          </div>
        </form>
      )}
    </div>
  );
};

export default memo(ChatComposer);
