import React from "react";
import { View, Text, KeyboardAvoidingView, Platform, ScrollView, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { ArrowLeft, Check } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { BrandGlyph } from "./Brand";
import { radius, cardShadow } from "../theme/palette";

// Shared frame of the sign-in, sign-up, verify and reset screens: a green
// brand band with the headline (the web's left panel, folded on top), and
// the form in a card that overlaps it.
export const AuthLayout: React.FC<{
  headline: string;
  title: string;
  subtitle?: string;
  // "1 Your details · 2 Verify email" on the sign-up flow.
  step?: 1 | 2;
  onBack?: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ headline, title, subtitle, step, onBack, footer, children }) => {
  const { C, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 56, overflow: "hidden" }}>
          <Svg style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} width="100%" height="100%">
            <Defs>
              <LinearGradient id="auth-hero" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={C.heroFrom} />
                <Stop offset="1" stopColor={C.heroTo} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#auth-hero)" />
            {/* Two soft rings, as on the web's brand panel */}
            <Circle cx="88%" cy="18%" r="90" stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={22} fill="none" />
            <Circle cx="6%" cy="105%" r="70" stroke="#FFFFFF" strokeOpacity={0.08} strokeWidth={18} fill="none" />
          </Svg>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {onBack ? (
              <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back"
                style={{
                  width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center",
                  backgroundColor: "rgba(255,255,255,0.16)",
                }}>
                <ArrowLeft color={C.onHero} size={18} />
              </Pressable>
            ) : null}
            <View style={{
              width: 38, height: 38, borderRadius: radius.logo, backgroundColor: "rgba(255,255,255,0.18)",
              alignItems: "center", justifyContent: "center",
            }}>
              <BrandGlyph size={27} color={C.onHero} />
            </View>
            <View>
              <Text style={{ color: C.onHero, fontSize: 17, fontWeight: "800" }}>UniAssist</Text>
              <Text style={{ color: C.onHero, opacity: 0.85, fontSize: 11.5 }}>Muhammad Ali Jinnah University</Text>
            </View>
          </View>
          <Text accessibilityRole="header" style={{ color: C.onHero, fontSize: 26, fontWeight: "800", lineHeight: 32, marginTop: 26 }}>
            {headline}
          </Text>
        </View>

        <View style={{
          marginTop: -34, marginHorizontal: 16, padding: 20, borderRadius: radius.panel,
          backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
          ...(isDark ? {} : { ...cardShadow(false), shadowOpacity: 0.14, shadowRadius: 24, elevation: 6 }),
        }}>
          {step ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 14 }}
              accessibilityLabel={`Step ${step} of 2`}>
              {[{ n: 1, label: "Your details" }, { n: 2, label: "Verify email" }].map((s, i) => {
                const done = s.n < step;
                const on = s.n === step;
                return (
                  <React.Fragment key={s.n}>
                    {i ? <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: done || on ? C.primary : C.border }} /> : null}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <View style={{
                        width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center",
                        backgroundColor: done || on ? C.primary : C.surfaceMuted, borderWidth: done || on ? 0 : 1, borderColor: C.borderStrong,
                      }}>
                        {done ? <Check color={C.onPrimary} size={13} strokeWidth={3} />
                          : <Text style={{ color: on ? C.onPrimary : C.muted, fontSize: 11, fontWeight: "800" }}>{s.n}</Text>}
                      </View>
                      <Text style={{ color: on ? C.heading : C.muted, fontSize: 12, fontWeight: on ? "800" : "600" }}>{s.label}</Text>
                    </View>
                  </React.Fragment>
                );
              })}
            </View>
          ) : null}
          <Text style={{ color: C.heading, fontSize: 22, fontWeight: "800" }}>{title}</Text>
          {subtitle ? <Text style={{ color: C.muted, fontSize: 13.5, marginTop: 4, lineHeight: 19 }}>{subtitle}</Text> : null}
          <View style={{ marginTop: 18 }}>{children}</View>
        </View>

        {footer ? <View style={{ marginHorizontal: 16, marginTop: 14 }}>{footer}</View> : null}
        <Text style={{ color: C.muted, fontSize: 11.5, textAlign: "center", marginTop: 18, marginHorizontal: 28 }}>
          Only MAJU student email addresses can sign up. Your data stays with the university.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

// "New to UniAssist? Create a student account" box under the card.
export const AuthSwitch: React.FC<{ text: string; action: string; onPress: () => void }> = ({ text, action, onPress }) => {
  const { C } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={action}
      style={({ pressed }) => ({
        padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: C.border, alignItems: "center",
        backgroundColor: pressed ? C.navHover : C.surface,
      })}>
      <Text style={{ color: C.muted, fontSize: 13.5 }}>
        {text} <Text style={{ color: C.link, fontWeight: "800" }}>{action}</Text>
      </Text>
    </Pressable>
  );
};
