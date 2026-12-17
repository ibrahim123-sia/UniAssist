import React, { useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { registerUser, verifyOtp, resendOtp } from "../redux/slices/authSlice";
import ServiceNotice from "../components/ServiceNotice";
import AuthLayout from "./AuthLayout";
import AuthField, { SecondaryButton, SubmitButton } from "./AuthField";
import { ArrowRight, Check, KeyRound, Lock, Mail, Mic, Sparkles, Ticket, User } from "lucide-react";

// What an account adds over guest chat (left panel on large screens).
const FEATURES = [
  { icon: Sparkles, title: "Everything guests get, saved", text: "Your chats stay in your history across devices." },
  { icon: Mic, title: "Voice questions", text: "Ask out loud instead of typing." },
  { icon: Ticket, title: "Requests to the university", text: "Raise an issue and follow it until it's resolved." },
];

const RESEND_WAIT = 30; // seconds before another code can be requested

// "1 Your details - 2 Verify email"
const Steps = ({ step }) => (
  <ol className="flex items-center gap-2 mb-6 text-sm" aria-label="Sign-up steps">
    {["Your details", "Verify email"].map((label, i) => {
      const n = i + 1;
      const done = step > n;
      const current = step === n;
      return (
        <li key={label} className="flex items-center gap-2" aria-current={current ? "step" : undefined}>
          {i > 0 && <span className={`w-8 h-0.5 rounded-full ${step > i ? "bg-primary" : "bg-border-strong"}`} aria-hidden="true" />}
          <span
            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
              done || current ? "bg-primary text-on-primary" : "bg-nav-hover text-muted"
            }`}
            aria-hidden="true"
          >
            {done ? <Check className="w-3.5 h-3.5" /> : n}
          </span>
          <span className={current ? "font-semibold text-heading" : "text-muted"}>{label}</span>
        </li>
      );
    })}
  </ol>
);

const Register = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  // Login hands unverified users over as { email, step: 2 } so they land
  // directly on the OTP form.
  const handoffEmail = location.state?.email || "";
  const [name, setName] = useState("");
  const [email, setEmail] = useState(handoffEmail);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState(
    handoffEmail && location.state?.step === 2 ? 2 : 1
  );
  const [loading, setLoading] = useState(false);
  // Seconds until "Resend code" is allowed again.
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);
  // Server-side blocker (503: university email not configured), shown inline.
  const [serviceIssue, setServiceIssue] = useState("");

  const handleRegister = async (e) => {
    e.preventDefault();

    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }

    setLoading(true);

    try {
      const result = await dispatch(
        registerUser({ name, email, password })
      ).unwrap();

      if (result.success) {
        setServiceIssue("");
        toast.success("We sent a code to your email");
        setResendIn(RESEND_WAIT);
        setStep(2);
      } else if (result.emailNotConfigured) {
        setServiceIssue(result.message);
      } else {
        setServiceIssue("");
        toast.error(result.message || "Registration failed");
        // A code for this email is still live: let them enter it.
        if (result.otpPending) setStep(2);
      }
    } catch (error) {
      toast.error(error.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const result = await dispatch(
        verifyOtp({ email, otp: otp.replace(/\s/g, "") })
      ).unwrap();

      if (result.success) {
        navigate("/chat", { replace: true });
      } else {
        toast.error(result.message || "Invalid OTP");
      }
    } catch (error) {
      toast.error(error.message || "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    try {
      const result = await dispatch(resendOtp({ email })).unwrap();

      if (result.success) {
        setServiceIssue("");
        toast.success("New code sent to your email");
        setResendIn(RESEND_WAIT);
      } else if (result.emailNotConfigured) {
        setServiceIssue(result.message);
      } else {
        toast.error(result.message || "Failed to resend OTP");
      }
    } catch (error) {
      toast.error(error.message || "Failed to resend OTP");
    }
  };

  return (
    <AuthLayout
      headline="Create your account in under a minute."
      intro="Use your university email. We'll send a 6-digit code to confirm it's you."
      features={FEATURES}
    >
      <h1 className="text-2xl sm:text-[28px] font-extrabold text-heading tracking-tight">
        {step === 1 ? "Create your account" : "Check your email"}
      </h1>
      <p className="mt-1.5 mb-4 text-[15px] text-muted">
        {step === 1 ? (
          "Sign up with your MAJU email address."
        ) : (
          <>
            We sent a 6-digit code to <span className="font-semibold text-heading">{email}</span>.
          </>
        )}
      </p>
      <Steps step={step} />

      <ServiceNotice message={serviceIssue} />

      {step === 1 ? (
        <form onSubmit={handleRegister} className="space-y-4">
          <AuthField
            id="name"
            label="Full name"
            icon={User}
            autoComplete="name"
            enterKeyHint="next"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ayesha Khan"
            required
          />
          <AuthField
            id="email"
            label="University email"
            icon={Mail}
            type="email"
            autoComplete="username"
            spellCheck={false}
            enterKeyHint="next"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@maju.edu.pk"
            required
          />
          <AuthField
            id="new-password"
            label="Password"
            icon={Lock}
            password
            autoComplete="new-password"
            enterKeyHint="done"
            minLength={6}
            hint="At least 6 characters. Use the eye button to check what you typed."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <SubmitButton loading={loading} loadingText="Creating account…" icon={ArrowRight} className="!mt-6">
            Create account
          </SubmitButton>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <AuthField
            id="one-time-code"
            label="6-digit code"
            icon={KeyRound}
            inputMode="numeric"
            autoComplete="one-time-code"
            enterKeyHint="done"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            pattern="\d{6}"
            maxLength={6}
            placeholder="000000"
            className="tracking-[0.4em] font-mono"
            hint="Didn't get it? Check your spam folder, or resend below."
            required
          />
          <SubmitButton loading={loading} loadingText="Verifying…" icon={ArrowRight} className="!mt-6">
            Verify and continue
          </SubmitButton>
          <div className="flex items-center justify-between gap-3 text-sm">
            <SecondaryButton onClick={() => setStep(1)} className="!h-9 !px-3 !text-sm">
              Change email
            </SecondaryButton>
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={loading || resendIn > 0}
              className="py-2 font-semibold text-link hover:text-link-hover disabled:text-muted disabled:cursor-not-allowed rounded-sm focus-ring"
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
          </div>
        </form>
      )}

      <p className="mt-6 rounded-card border border-border bg-surface p-4 text-sm text-muted">
        Already have an account?{" "}
        <Link to="/login" className="font-semibold text-link hover:text-link-hover rounded-sm focus-ring">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
};

export default Register;
