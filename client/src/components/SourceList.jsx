import React from "react";
import { ChevronRight, ExternalLink } from "lucide-react";

const isWebLink = (url) => typeof url === "string" && /^https?:\/\//i.test(url);

// "Sources (n)" under an answered assistant reply: a collapsed disclosure
// listing the pages the answer came from. Links open in a new tab;
// title-only sources (an uploaded document) are plain text.
const SourceList = ({ sources }) => {
  if (!Array.isArray(sources) || sources.length === 0) return null;
  return (
    <details className="group mt-1.5 text-xs">
      <summary className="inline-flex items-center gap-1 cursor-pointer select-none list-none rounded text-muted hover:text-text focus-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight className="w-3 h-3 transition-transform group-open:rotate-90" aria-hidden="true" />
        Sources ({sources.length})
      </summary>
      <ul className="mt-1 ml-4 space-y-0.5">
        {sources.map((s, i) => (
          <li key={i} className="min-w-0">
            {isWebLink(s.url) ? (
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                title={s.url}
                className="inline-flex items-center gap-1 max-w-full text-ai-bubble-link hover:underline focus-ring rounded"
              >
                <span className="truncate">{s.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <span className="block truncate text-muted">{s.title}</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
};

export default SourceList;
