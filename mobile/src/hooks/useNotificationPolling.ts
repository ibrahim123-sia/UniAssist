import { useEffect } from "react";
import { AppState } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { fetchUnreadCount } from "../redux/slices/notificationSlice";
import type { AppDispatch, RootState } from "../redux/store";

// No timer at all. The bell badge refreshes:
//   - when the app starts with a signed-in user (the effect below),
//   - when the app comes back to the foreground, and
//   - when the Notifications screen is opened (it fetches the count itself).
// A recurring poll cannot work here: on Cloudflare every request wakes the API
// container, which is billed for at least its 2-minute idle timeout on its
// full 1 GiB of memory. A 30-second poll kept it awake for as long as the app
// stayed open (~24 GiB-hours a day against a 25 GiB-hours/month allowance);
// even a 5-minute one only lets it sleep 3 minutes out of every 5. Opening or
// resuming the app is exactly when the badge matters, so a timer buys nothing.
export const useNotificationPolling = () => {
  const dispatch = useDispatch<AppDispatch>();
  const token = useSelector((s: RootState) => s.auth.token);

  useEffect(() => {
    if (!token) return;
    dispatch(fetchUnreadCount());
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") dispatch(fetchUnreadCount());
    });
    return () => sub.remove();
  }, [token, dispatch]);
};
