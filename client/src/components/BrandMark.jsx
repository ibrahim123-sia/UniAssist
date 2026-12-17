import React from "react";

// The UniAssist glyph (graduation cap over a chat bubble, as in the app
// icon), drawn with currentColor so it can sit on any surface.
export const BrandGlyph = ({ className = "", strokeWidth = 2.2 }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    {/* chat bubble */}
    <path
      d="M7.5 17.5c0-3.6 3.8-6.1 8.5-6.1s8.5 2.5 8.5 6.1-3.8 6.1-8.5 6.1c-1.1 0-2.1-.1-3.1-.4l-3.7 2.3.9-3.6c-1.6-1.1-2.6-2.6-2.6-4.4Z"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    />
    {/* mortarboard */}
    <path d="M16 4.5 27 9l-11 4.5L5 9l11-4.5Z" fill="currentColor" />
  </svg>
);

// The brand mark: the glyph in white on a primary-coloured rounded square.
// size is the box edge in px (34 by default).
const BrandMark = ({ size = 34, className = "" }) => (
  <div
    className={`shrink-0 rounded-logo bg-primary text-on-primary flex items-center justify-center ${className}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <BrandGlyph className="w-[72%] h-[72%]" />
  </div>
);

export default BrandMark;
