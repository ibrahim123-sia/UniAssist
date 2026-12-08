import React from "react";
import { View, Text } from "react-native";
import { useTheme } from "../hooks/useTheme";
import { isHttpUrl, openLink } from "./ListingParts";

// Just enough Markdown for the assistant's replies, without a dependency:
// **bold**, *italic*, [links](https://…), "#" headings and "-", "*", "1."
// list lines. Anything else shows as plain text.

const INLINE = /\*\*(.+?)\*\*|\*(\S(?:[^*\n]*?\S)?)\*|\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g;

const Inline = ({ text, color, linkColor }: { text: string; color: string; linkColor: string }) => {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  INLINE.lastIndex = 0;
  while ((m = INLINE.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const key = `${m.index}`;
    if (m[1] !== undefined) {
      parts.push(<Text key={key} style={{ fontWeight: "700", color }}>{m[1]}</Text>);
    } else if (m[2] !== undefined) {
      parts.push(<Text key={key} style={{ fontStyle: "italic" }}>{m[2]}</Text>);
    } else {
      const url = m[4];
      parts.push(
        <Text key={key} accessibilityRole="link" style={{ color: linkColor, textDecorationLine: "underline" }}
          onPress={() => isHttpUrl(url) && openLink(url)}>
          {m[3]}
        </Text>
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
};

export const MarkdownText: React.FC<{ content: string; color?: string; fontSize?: number }> = ({
  content, color, fontSize = 15,
}) => {
  const { C } = useTheme();
  const fg = color || C.aiBubbleText;
  const lineHeight = Math.round(fontSize * 1.45);
  const textStyle = { color: fg, fontSize, lineHeight };
  const lines = String(content || "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().split("\n");

  return (
    <View>
      {lines.map((line, i) => {
        const inline = (s: string) => <Inline text={s} color={fg} linkColor={C.aiBubbleLink} />;
        if (!line.trim()) return <View key={i} style={{ height: lineHeight / 2 }} />;
        if (/^\s*(-{3,}|\*{3,}|```\w*)\s*$/.test(line)) return null;

        const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
        if (heading) {
          return (
            <Text key={i} selectable style={[textStyle, { fontWeight: "700", marginTop: i ? 4 : 0 }]}>
              {inline(heading[1])}
            </Text>
          );
        }

        // "- item", "* item", "• item" or "1. item"; indented ones nest a level.
        const item = line.match(/^(\s*)(?:([-*•])|(\d+)[.)])\s+(.*)$/);
        if (item) {
          return (
            <View key={i} style={{ flexDirection: "row", paddingLeft: item[1].length >= 2 ? 16 : 2, marginTop: 2 }}>
              <Text style={[textStyle, { width: item[3] ? 22 : 14 }]}>{item[3] ? `${item[3]}.` : "•"}</Text>
              <Text selectable style={[textStyle, { flex: 1 }]}>{inline(item[4])}</Text>
            </View>
          );
        }

        return <Text key={i} selectable style={textStyle}>{inline(line)}</Text>;
      })}
    </View>
  );
};
