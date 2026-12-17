import React, { useState } from "react";
import { View, Text, TextInput, TextInputProps, Pressable } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";

interface Props extends TextInputProps {
  label: string;
  hint?: string;
  // Leading icon inside the field, as on the web forms.
  icon?: LucideIcon;
  // A label-row link on the right ("Forgot password?").
  aside?: React.ReactNode;
}

// Labelled text field. secureTextEntry fields get a show/hide eye button.
export const Input: React.FC<Props> = ({
  label, hint, icon: Icon, aside, style, onFocus, onBlur, secureTextEntry, ...rest
}) => {
  const { C } = useTheme();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const EyeIcon = shown ? EyeOff : Eye;
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <Text style={{ color: C.label, fontSize: 13, fontWeight: "600" }}>{label}</Text>
        {aside}
      </View>
      <View style={{
        flexDirection: "row", alignItems: "center",
        backgroundColor: C.inputBg, borderColor: focused ? C.primary : C.inputBorder, borderWidth: 1,
        borderRadius: radius.control, paddingLeft: Icon ? 12 : 0,
      }}>
        {Icon ? <Icon color={focused ? C.navActiveText : C.placeholder} size={17} /> : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={C.placeholder}
          secureTextEntry={secureTextEntry && !shown}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={[{
            flex: 1, color: C.text, paddingHorizontal: Icon ? 10 : 14, paddingVertical: 12, fontSize: 15,
          }, style]}
          {...rest}
        />
        {secureTextEntry ? (
          <Pressable onPress={() => setShown((v) => !v)} hitSlop={8}
            accessibilityRole="button" accessibilityLabel={shown ? "Hide password" : "Show password"}
            style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <EyeIcon color={C.muted} size={18} />
          </Pressable>
        ) : null}
      </View>
      {hint ? <Text style={{ color: C.muted, fontSize: 12, marginTop: 5 }}>{hint}</Text> : null}
    </View>
  );
};
