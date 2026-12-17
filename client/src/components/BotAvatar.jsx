import React from "react";
import { BrandGlyph } from "./BrandMark";

// The assistant's avatar: the brand glyph on the theme gradient, so every
// chat (guest, student, previews) shows the same face for UniAssist.
const BotAvatar = ({ size = 32, className = "" }) => (
  <div
    className={`hero-gradient shrink-0 rounded-full text-on-hero flex items-center justify-center shadow-card ${className}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <BrandGlyph className="w-[62%] h-[62%]" />
  </div>
);

export default BotAvatar;
