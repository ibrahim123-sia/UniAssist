import React from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme/palette";

// The UniAssist glyph (graduation cap over a chat bubble, as in the app icon),
// the same drawing as the web's BrandGlyph.
export const BrandGlyph: React.FC<{ size: number; color: string; strokeWidth?: number }> = ({
  size, color, strokeWidth = 2.2,
}) => (
  <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
    <Path
      d="M7.5 17.5c0-3.6 3.8-6.1 8.5-6.1s8.5 2.5 8.5 6.1-3.8 6.1-8.5 6.1c-1.1 0-2.1-.1-3.1-.4l-3.7 2.3.9-3.6c-1.6-1.1-2.6-2.6-2.6-4.4Z"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    />
    <Path d="M16 4.5 27 9l-11 4.5L5 9l11-4.5Z" fill={color} />
  </Svg>
);

// The brand mark: the glyph in white on a primary rounded square.
export const BrandMark: React.FC<{ size?: number }> = ({ size = 36 }) => {
  const { C } = useTheme();
  return (
    <View
      accessible={false}
      style={{
        width: size, height: size, borderRadius: size >= 48 ? 16 : radius.logo,
        backgroundColor: C.primary, alignItems: "center", justifyContent: "center",
      }}
    >
      <BrandGlyph size={size * 0.72} color={C.onPrimary} />
    </View>
  );
};

// The assistant's face in every chat: the glyph on the hero gradient.
export const BotAvatar: React.FC<{ size?: number }> = ({ size = 30 }) => {
  const { C } = useTheme();
  const id = `bot-${size}`;
  return (
    <View accessible={false} style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={C.heroFrom} />
            <Stop offset="1" stopColor={C.heroTo} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <BrandGlyph size={size * 0.62} color={C.onHero} />
      </View>
    </View>
  );
};
