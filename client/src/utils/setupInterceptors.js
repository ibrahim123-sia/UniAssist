import toast from "react-hot-toast";
import axios from "./axios";
import { logoutUser } from "../redux/slices/authSlice";

// Endpoints whose 401/403 is an expected answer for the form that called
// them (wrong password, unverified account, bad OTP), not an expired session.
const AUTH_FORM_ENDPOINTS = [
  "/api/user/login",
  "/api/user/register",
  "/api/user/verify-otp",
  "/api/user/resend-otp",
  "/api/user/forgot-password",
  "/api/user/reset-password",
  "/api/user/change-password",
];

const requestToken = (config) =>
  config?.headers?.get?.("Authorization") ?? config?.headers?.Authorization;

// Wired up from main.jsx (rather than importing the store here) so the
// axios modules stay free of a store -> slice -> axios import cycle.
export const setupInterceptors = (store) => {
  const onError = (error) => {
    const { response, config } = error;
    const status = response?.status;
    const blocked = status === 403 && response?.data?.blocked;
    const token = requestToken(config);
    const url = config?.url || "";

    if (
      (status === 401 || blocked) &&
      token &&
      // A stale response for a token we've since replaced (re-login,
      // password change) must not log out the new session.
      token === store.getState().auth.token &&
      !AUTH_FORM_ENDPOINTS.some((path) => url.includes(path))
    ) {
      toast.error(
        blocked
          ? response.data.message || "Your account has been blocked."
          : "Your session has expired. Please log in again.",
        { id: "session-ended" }
      );
      // Clearing the token makes ProtectedRoute redirect to /login (keeping
      // the current page as `from`); public pages, /login included, are
      // left alone, so this can't loop.
      store.dispatch(logoutUser());
    }
    return Promise.reject(error);
  };

  axios.interceptors.response.use((response) => response, onError);
};
