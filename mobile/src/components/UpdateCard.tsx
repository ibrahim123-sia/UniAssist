import React, { useState } from "react";
import { Text, View } from "react-native";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import { RefreshCw, RotateCcw } from "lucide-react-native";

import { Card } from "./Card";
import { Button } from "./Button";
import { useTheme } from "../hooks/useTheme";

type Phase = "idle" | "checking" | "downloading" | "ready" | "current" | "error";

// The JS/UI bundle is delivered by EAS Update (channel "preview"): the app
// checks on launch and applies the new bundle on the next start. This card
// makes that visible and gives a manual "check now" for people who don't want
// to wait for the next launch. A new launcher icon or permission still needs a
// fresh APK - only the JS changes ride along over the air.
export const UpdateCard = () => {
  const { C } = useTheme();
  const [phase, setPhase] = useState<Phase>("idle");
  const [note, setNote] = useState("");

  const version = Constants.expoConfig?.version ?? "1.0.0";
  const build = Constants.expoConfig?.android?.versionCode;
  const running = Updates.updateId ? Updates.updateId.slice(0, 7) : "installed build";

  const check = async () => {
    if (!Updates.isEnabled) {
      setPhase("error");
      setNote("This build can't receive updates (development or a build without OTA).");
      return;
    }
    try {
      setPhase("checking");
      setNote("Checking for a new version…");
      const found = await Updates.checkForUpdateAsync();
      if (!found.isAvailable) {
        setPhase("current");
        setNote("You're on the latest version.");
        return;
      }
      setPhase("downloading");
      setNote("Downloading the update…");
      const fetched = await Updates.fetchUpdateAsync();
      if (fetched.isNew) {
        setPhase("ready");
        setNote("Update downloaded. Restart the app to use it.");
      } else {
        setPhase("current");
        setNote("You're on the latest version.");
      }
    } catch (e: any) {
      setPhase("error");
      setNote(e?.message || "Couldn't check for updates. Try again on Wi-Fi.");
    }
  };

  const busy = phase === "checking" || phase === "downloading";

  return (
    <Card style={{ marginTop: 12 }}>
      <Text style={{ color: C.heading, fontWeight: "700", fontSize: 14 }}>App updates</Text>
      <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>
        Version {version}{build ? ` (build ${build})` : ""} · running {running}
      </Text>
      {note ? (
        <Text style={{
          color: phase === "error" ? C.danger : phase === "ready" ? C.success : C.muted,
          fontSize: 12, marginTop: 8,
        }}>
          {note}
        </Text>
      ) : null}
      <View style={{ marginTop: 12 }}>
        {phase === "ready" ? (
          <Button
            title="Restart now"
            onPress={() => Updates.reloadAsync()}
            icon={<RotateCcw color={C.onPrimary} size={16} />}
          />
        ) : (
          <Button
            title="Check for updates"
            variant="secondary"
            onPress={check}
            loading={busy}
            loadingTitle={phase === "downloading" ? "Downloading…" : "Checking…"}
            icon={<RefreshCw color={C.label} size={16} />}
          />
        )}
      </View>
      <Text style={{ color: C.muted, fontSize: 11, marginTop: 8 }}>
        Updates install automatically when the app starts; close and reopen it after a change.
      </Text>
    </Card>
  );
};
