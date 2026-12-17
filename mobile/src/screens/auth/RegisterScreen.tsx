import React, { useState } from "react";
import { Alert } from "react-native";
import { UserRound, Mail, Lock, ArrowRight } from "lucide-react-native";
import { AuthLayout, AuthSwitch } from "../../components/AuthLayout";
import { Button } from "../../components/Button";
import { Input } from "../../components/Input";
import { useTheme } from "../../hooks/useTheme";
import { apiRegister } from "../../api/auth";
import { errorMessage } from "../../api/client";
import { isStudentEmail, STUDENT_EMAIL_HINT } from "../../utils/validation";

export default function RegisterScreen({ navigation }: any) {
  const { C } = useTheme();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    const trimmedName = name.trim();
    const normalized = email.trim().toLowerCase();
    if (!trimmedName || !normalized || !password) return Alert.alert("All fields required");
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      return Alert.alert("Name must be between 2 and 80 characters");
    }
    if (!isStudentEmail(normalized)) return Alert.alert("Invalid email", STUDENT_EMAIL_HINT);
    if (password.length < 6) return Alert.alert("Password must be at least 6 characters");
    if (password !== confirm) return Alert.alert("Passwords don't match");

    setLoading(true);
    try {
      await apiRegister(trimmedName, normalized, password);
      navigation.navigate("OtpVerify", { email: normalized, cooldown: 60 });
    } catch (e: any) {
      if (e?.response?.status === 429) {
        // A code for this email is still live — enter it instead of re-registering.
        Alert.alert("Code already sent", errorMessage(e));
        navigation.navigate("OtpVerify", { email: normalized });
      } else {
        // 503 = the university email isn't configured yet; the server's
        // message says so.
        Alert.alert("Registration failed", errorMessage(e, "Try again"));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      headline="Create your account in under a minute."
      title="Create your account"
      subtitle="Sign up with your MAJU student email. We'll send a 6-digit code to confirm it's you."
      step={1}
      onBack={() => navigation.goBack()}
      footer={<AuthSwitch text="Already have an account?" action="Sign in" onPress={() => navigation.navigate("Login")} />}
    >
      <Input label="Full name" icon={UserRound} value={name} onChangeText={setName} maxLength={80}
        placeholder="Ayesha Khan" autoComplete="name" />
      <Input label="University email" icon={Mail} value={email} onChangeText={setEmail}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email"
        placeholder="sp23bscs0178@maju.edu.pk" />
      <Input label="Password" icon={Lock} value={password} onChangeText={setPassword} secureTextEntry
        placeholder="At least 6 characters" autoComplete="new-password" />
      <Input label="Confirm password" icon={Lock} value={confirm} onChangeText={setConfirm} secureTextEntry
        placeholder="Type it again" autoComplete="new-password" />
      <Button title="Create account" onPress={onSubmit} loading={loading} loadingTitle="Sending code…"
        iconRight={<ArrowRight color={C.onPrimary} size={17} />} />
    </AuthLayout>
  );
}
