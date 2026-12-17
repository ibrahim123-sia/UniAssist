import React, { useState } from "react";
import { toast } from "react-hot-toast";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import {
  loginUser,
  forgotPassword,
  resetPassword,
  resendOtp,
} from "../redux/slices/authSlice";
import ServiceNotice from "../components/ServiceNotice";
import AuthLayout from "./AuthLayout";
import AuthField, { SecondaryButton, SubmitButton } from "./AuthField";
import { ArrowRight, Briefcase, KeyRound, Lock, Mail, MessageSquareText, Ticket } from "lucide-react";

// What a signed-in student gets (left panel on large screens).
const FEATURES = [
  { icon: MessageSquareText, title: "Answers with sources", text: "Admissions, fees, programs and deadlines from official MAJU pages." },
  { icon: Ticket, title: "Raise and track issues", text: "Your request goes to the right department, and you see every update." },
  { icon: Briefcase, title: "Jobs, scholarships and events", text: "Matched to your program and profile." },
];

// Top-level path sections each role may open; mirrors the role guards in
// App.jsx so a stale `from` can't bounce the user through a redirect.
const ROLE_PATHS = {
  student: ["/chat", "/jobs", "/events", "/scholarships", "/issues", "/questions", "/applications", "/career-profile", "/profile"],
  staff: ["/staff", "/profile"],
  admin: ["/admin", "/profile"],
};

const roleHome = (role) =>
  role === "staff" ? "/staff/dashboard" : role === "admin" ? "/admin/dashboard" : "/chat";

const isPathAllowed = (pathname, role) =>
  (ROLE_PATHS[role] || ROLE_PATHS.student).some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
  );

const Login = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetStep, setResetStep] = useState(0);
  // Server-side blocker (503: university email not configured), shown inline.
  const [serviceIssue, setServiceIssue] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    const result = await dispatch(loginUser({ email, password })).unwrap();

    if (result.success) {
      const role = result.user?.role;
      const from = location.state?.from;
      const dest =
        from?.pathname && isPathAllowed(from.pathname, role)
          ? `${from.pathname}${from.search || ""}${from.hash || ""}`
          : roleHome(role);
      navigate(dest, { replace: true });
    } else if (result.needsVerification) {
      // Send a fresh code and hand off to Register's OTP step.
      const resent = await dispatch(resendOtp({ email: result.email })).unwrap();
      if (resent.success) {
        toast.success("Your email isn't verified yet. We sent you a new code.");
      } else {
        toast.error(resent.message || result.message);
      }
      navigate("/register", { state: { email: result.email, step: 2 } });
    } else {
      toast.error(result.message || "Login failed");
    }

    setLoading(false);
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setLoading(true);

    const result = await dispatch(forgotPassword({ email: resetEmail })).unwrap();

    if (result.success) {
      setServiceIssue("");
      toast.success("OTP sent to your email");
      setResetStep(2);
    } else if (result.emailNotConfigured) {
      setServiceIssue(result.message);
    } else {
      setServiceIssue("");
      toast.error(result.message || "Failed to send OTP");
    }

    setLoading(false);
  };

  const handlePasswordReset = async (e) => {
    e.preventDefault();

    setLoading(true);

    const result = await dispatch(
      resetPassword({ email: resetEmail, otp: resetOtp, newPassword })
    ).unwrap();

    if (result.success) {
      toast.success("Password reset successfully!");
      setResetStep(0);
      setResetEmail("");
      setResetOtp("");
      setNewPassword("");
      setTimeout(() => navigate("/login", { replace: true }), 2000);
    } else {
      toast.error(result.message || "Password reset failed");
    }

    setLoading(false);
  };

  const headings = [
    ["Welcome back", "Sign in with your MAJU email to continue."],
    ["Reset your password", "Enter your account email and we'll send you a 6-digit code."],
    ["Set a new password", `Enter the code we sent to ${resetEmail} and choose a new password.`],
  ][resetStep];

  return (
    <AuthLayout
      headline="Your university questions, answered in seconds."
      intro="Sign in to chat with UniAssist, follow up on your requests and find opportunities made for you."
      features={FEATURES}
    >
      <h1 className="text-2xl sm:text-[28px] font-extrabold text-heading tracking-tight">{headings[0]}</h1>
      <p className="mt-1.5 mb-6 text-[15px] text-muted">{headings[1]}</p>

      {resetStep === 0 ? (
        <>
          <form onSubmit={handleSubmit} className="space-y-4">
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
              id="current-password"
              label="Password"
              icon={Lock}
              password
              autoComplete="current-password"
              enterKeyHint="done"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              trailing={
                <button
                  type="button"
                  onClick={() => setResetStep(1)}
                  className="inline-block py-1 -my-1 text-sm font-semibold text-link hover:text-link-hover rounded-sm focus-ring"
                >
                  Forgot password?
                </button>
              }
            />
            <SubmitButton loading={loading} loadingText="Signing in…" icon={ArrowRight} className="!mt-6">
              Sign in
            </SubmitButton>
          </form>

          <p className="mt-6 rounded-card border border-border bg-surface p-4 text-sm text-muted">
            New to UniAssist?{" "}
            <Link to="/register" className="font-semibold text-link hover:text-link-hover rounded-sm focus-ring">
              Create a student account
            </Link>
          </p>
        </>
      ) : resetStep === 1 ? (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <ServiceNotice message={serviceIssue} />
          <AuthField
            id="email"
            label="Account email"
            icon={Mail}
            type="email"
            autoComplete="username"
            spellCheck={false}
            enterKeyHint="send"
            value={resetEmail}
            onChange={(e) => setResetEmail(e.target.value)}
            placeholder="you@maju.edu.pk"
            required
          />
          <div className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
            <SecondaryButton
              onClick={() => {
                setServiceIssue("");
                setResetStep(0);
              }}
              className="sm:w-28"
            >
              Back
            </SecondaryButton>
            <SubmitButton loading={loading} loadingText="Sending code…" className="sm:flex-1">
              Send code
            </SubmitButton>
          </div>
        </form>
      ) : (
        <form onSubmit={handlePasswordReset} className="space-y-4">
          <AuthField
            id="one-time-code"
            label="6-digit code"
            icon={KeyRound}
            inputMode="numeric"
            autoComplete="one-time-code"
            enterKeyHint="next"
            value={resetOtp}
            onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            pattern="\d{6}"
            maxLength={6}
            placeholder="123456"
            className="tracking-[0.4em] font-mono"
            required
          />
          <AuthField
            id="new-password"
            label="New password"
            icon={Lock}
            password
            autoComplete="new-password"
            enterKeyHint="done"
            minLength={6}
            hint="At least 6 characters."
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <div className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
            <SecondaryButton onClick={() => setResetStep(1)} className="sm:w-28">
              Back
            </SecondaryButton>
            <SubmitButton loading={loading} loadingText="Saving…" className="sm:flex-1">
              Save new password
            </SubmitButton>
          </div>
        </form>
      )}
    </AuthLayout>
  );
};

export default Login;
