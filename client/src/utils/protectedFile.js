import { useEffect, useState } from "react";
import axios from "./axios";

// Complaint attachments (/uploads/issues/...) are served only with the
// Authorization header, so they can't be a plain <img src> or <a href>: they
// are fetched as a blob and shown through an object URL.

export const fetchFileBlobUrl = async (url, token) => {
  const { data } = await axios.get(url, { headers: { Authorization: token }, responseType: "blob" });
  return URL.createObjectURL(data);
};

// Object URL for `url` (null while loading), revoked when url changes or the
// component unmounts. → { src, error }
export const useProtectedFile = (url, token) => {
  const [state, setState] = useState({ src: null, error: null });
  useEffect(() => {
    if (!url) {
      // Closed: drop the old (already revoked) object URL.
      setState({ src: null, error: null });
      return undefined;
    }
    let cancelled = false;
    let objectUrl = null;
    setState({ src: null, error: null });
    fetchFileBlobUrl(url, token).then(
      (src) => {
        objectUrl = src;
        if (cancelled) URL.revokeObjectURL(src);
        else setState({ src, error: null });
      },
      (error) => {
        if (!cancelled) {
          const status = error.response?.status;
          setState({
            src: null,
            error: status === 403 ? "You don't have access to this file." : status === 404 ? "File not found." : "Couldn't load the file.",
          });
        }
      }
    );
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, token]);
  return state;
};

// Open a protected file in a new tab. The tab is opened right away (inside
// the click, so it isn't blocked as a pop-up) and pointed at the blob once it
// has downloaded. Throws when the file can't be fetched.
export const openProtectedFile = async (url, token) => {
  const tab = window.open("", "_blank");
  try {
    const src = await fetchFileBlobUrl(url, token);
    if (tab) tab.location.href = src;
    else window.location.assign(src);
    // Long enough for the tab to load it; the URL is useless afterwards.
    setTimeout(() => URL.revokeObjectURL(src), 60 * 1000);
  } catch (error) {
    tab?.close();
    throw error;
  }
};
