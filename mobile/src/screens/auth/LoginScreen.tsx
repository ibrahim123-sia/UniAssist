import React, { useEffect, useState } from "react";
import { Text, Alert, Pressable } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { Mail, Lock, ArrowRight } from "lucide-react-native";
import { AuthLayout, AuthSwitch } from "../../components/AuthLayout";
import { Button } from "../../components/Button";
import { Input } from "../../components/Input";
import { useTheme } from "../../hooks/useTheme";
import { login, clearNotice } from "../../redux/slices/authSlice";
import { apiResendOtp } from "../../api/auth";
import { errorMessage } from "../../api/client";
import type { AppDispatch, RootState } from "../../redux/store";

export default function LoginScreen({ navigation }: any) {
  const dispatch = useDispatch<AppDispatch>();
  const { C } = useTheme();
  const loading = useSelector((s: RootState) => s.auth.loading);
  // A stored staff/admin session that restoreSession refused.
  const notice = useSelector((s: RootState) => s.auth.notice);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!notice) return;
    Alert.alert("Students only", notice);
    dispatch(clearNotice());
  }, [notice, dispatch]);

  const onSubmit = async () => {
    if (!email.trim() || !password) return Alert.alert("Both fields required");
    const r = await dispatch(login({ email, password }));
    if (!login.rejected.match(r)) return; // navigator switches on the new token

    const f = r.payload;
    if (f?.needsVerification && f.email) {
      // Unverified account: send a fresh code and continue on the OTP step.
      let justSent = false;
      try {
        await apiResendOtp(f.email);
        justSent = true;
        Alert.alert("Verify your email", "Your email isn't verified yet. We sent you a new code.");
      } catch (e) {
        Alert.alert("Verify your email", errorMessage(e, f.message));
      }
      navigation.navigate("OtpVerify", { email: f.email, cooldown: justSent ? 60 : 0 });
      return;
    }
    Alert.alert(
      f?.notStudent ? "Students only" : f?.blocked ? "Account blocked" : "Login failed",
      f?.message || "Login failed"
    );
  };

  return (
    <AuthLayout
      headline="Your university questions, answered in seconds."
      title="Welcome back"
      subtitle="Sign in with your MAJU email to continue."
      footer={<AuthSwitch text="New to UniAssist?" action="Create a student account" onPress={() => navigation.navigate("Register")} />}
    >
      <Input label="University email" icon={Mail} value={email} onChangeText={setEmail} autoCapitalize="none"
        autoCorrect={false} keyboardType="email-address" autoComplete="email"
        placeholder="sp23bscs0178@maju.edu.pk" />
      <Input label="Password" icon={Lock} value={password} onChangeText={setPassword} secureTextEntry
        autoComplete="password" placeholder="Your password" onSubmitEditing={onSubmit}
        aside={
          <Pressable onPress={() => navigation.navigate("ForgotPassword", { email: email.trim() })} hitSlop={8} accessibilityRole="link">
            <Text style={{ color: C.link, fontSize: 12.5, fontWeight: "700" }}>Forgot password?</Text>
          </Pressable>
        } />
      <Button title="Sign in" onPress={onSubmit} loading={loading} loadingTitle="Signing in…" style={{ marginTop: 4 }}
        iconRight={<ArrowRight color={C.onPrimary} size={17} />} />
    </AuthLayout>
  );
}
