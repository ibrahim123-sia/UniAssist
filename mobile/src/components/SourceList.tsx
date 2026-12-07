import React, { useState } from "react";
import { View, Text, Pressable, Linking, Alert } from "react-native";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react-native";
import { useTheme } from "../hooks/useTheme";

export interface ChatSource { title: string; url?: string | null }

// "Sources (n)" under an answered assistant reply: collapsed by default,
// opens to the pages the answer came from. Links open in the browser;
// title-only sources (an uploaded document) are plain text.
export const SourceList: React.FC<{ sources?: ChatSource[] }> = ({ sources }) => {
  const { C } = useTheme();
  const [open, setOpen] = useState(false);
  if (!sources?.length) return null;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <View style={{ marginTop: 6 }}>
      <Pressable onPress={() => setOpen((o) => !o)} hitSlop={6}
        accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={{ flexDirection: "row", alignItems: "center", gap: 3, alignSelf: "flex-start" }}>
        <Chevron color={C.muted} size={12} />
        <Text style={{ color: C.muted, fontSize: 11, fontWeight: "600" }}>Sources ({sources.length})</Text>
      </Pressable>
      {open ? (
        <View style={{ marginTop: 4, gap: 4, paddingLeft: 15 }}>
          {sources.map((s, i) => s.url ? (
            <Pressable key={i} hitSlop={4} accessibilityRole="link"
              onPress={() => Linking.openURL(s.url as string).catch(() => Alert.alert("Couldn't open the link"))}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text numberOfLines={1} style={{ color: C.aiBubbleLink, fontSize: 12, flexShrink: 1 }}>{s.title}</Text>
              <ExternalLink color={C.aiBubbleLink} size={10} />
            </Pressable>
          ) : (
            <Text key={i} numberOfLines={1} style={{ color: C.muted, fontSize: 12 }}>{s.title}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
};
