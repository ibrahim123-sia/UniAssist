import { useEffect } from "react";
import { AppState } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { fetchUnreadCount } from "../redux/slices/notificationSlice";
import type { AppDispatch, RootState } from "../redux/store";

// 5 minutes, not 30 seconds: on Cloudflare every request wakes the API
// container and it is billed for at least its 2-minute idle timeout, so a
// 30-second poll kept the container (and its billable memory) awake for as
// long as the app stayed open. The badge also refreshes on launch and when
// the app returns to the foreground (see the AppState listener below).
const POLL_MS = 5 * 60 * 1000;

// One app-wide poll for the bell badge (the bell is rendered in every tab
// header, so polling there ran one interval per mounted tab). Paused while
// the app is in the background.
export const useNotificationPolling = () => {
  const dispatch = useDispatch<AppDispatch>();
  const token = useSelector((s: RootState) => s.auth.token);

  useEffect(() => {
    if (!token) return;
    let active = AppState.currentState === "active";
    const tick = () => {
      if (active) dispatch(fetchUnreadCount());
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    const sub = AppState.addEventListener("change", (next) => {
      const wasActive = active;
      active = next === "active";
      if (active && !wasActive) tick();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [token, dispatch]);
};
