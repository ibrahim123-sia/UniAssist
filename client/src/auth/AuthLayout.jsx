import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import BrandMark, { BrandGlyph } from "../components/BrandMark";
import BotAvatar from "../components/BotAvatar";
import ThemeToggle from "../components/ThemeToggle";

// Shared frame for sign-in and sign-up: a brand panel on the left (large
// screens) that says what UniAssist is, and the form on the right. On small
// screens only a compact logo sits above the form, so the fields and the
// main button stay near the top.
//
// features: [{ icon, title, text }]
const AuthLayout = ({ headline, intro, features, children }) => (
  <div className="min-h-screen bg-bg lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
    {/* Brand panel */}
    <aside className="hero-gradient relative hidden lg:flex flex-col overflow-hidden p-10 xl:p-14 text-on-hero">
      {/* Decorative rings */}
      <span aria-hidden="true" className="absolute -right-24 -top-24 w-80 h-80 rounded-full border-[40px] border-white/[0.07]" />
      <span aria-hidden="true" className="absolute -left-16 bottom-10 w-56 h-56 rounded-full bg-white/[0.05]" />

      <Link to="/" className="relative flex items-center gap-3 w-fit rounded-control focus-ring">
        <span className="w-11 h-11 rounded-logo bg-white/15 border border-white/25 flex items-center justify-center">
          <BrandGlyph className="w-7 h-7" />
        </span>
        <span>
          <span className="block text-xl font-extrabold leading-tight">UniAssist</span>
          <span className="block text-xs text-white/80">Muhammad Ali Jinnah University</span>
        </span>
      </Link>

      <div className="relative max-w-md my-auto py-8 [@media(max-height:760px)]:py-5">
        <h2 className="text-3xl xl:text-[2.5rem] font-extrabold leading-[1.15] tracking-tight">{headline}</h2>
        {intro && <p className="mt-4 text-base text-white/85 leading-relaxed">{intro}</p>}

        <ul className="motion-stagger mt-8 space-y-4">
          {features.map((f) => (
            <li key={f.title} className="flex items-start gap-3">
              <span className="w-10 h-10 shrink-0 rounded-control bg-white/15 border border-white/20 flex items-center justify-center">
                <f.icon className="w-5 h-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-bold">{f.title}</span>
                <span className="block text-sm text-white/80">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* A small chat preview, so it's clear what you get after signing in */}
      <div className="motion-float relative max-w-md [@media(max-height:760px)]:hidden rounded-card bg-surface text-text p-4 shadow-panel" aria-hidden="true">
        <div className="flex justify-end mb-2">
          <p className="max-w-[80%] rounded-2xl rounded-br-[4px] bg-primary text-on-primary text-sm px-3 py-2">
            What documents do I need for admission?
          </p>
        </div>
        <div className="flex items-start gap-2">
          <BotAvatar size={28} />
          <p className="max-w-[85%] rounded-2xl rounded-tl-[4px] bg-ai-bubble text-ai-bubble-text text-sm px-3 py-2">
            Here is the checklist from the admissions page, with the official source linked below.
          </p>
        </div>
      </div>
    </aside>

    {/* Form side */}
    <main className="flex flex-col min-h-screen">
      <div className="flex items-center justify-between gap-3 px-4 sm:px-8 pt-4 sm:pt-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-label hover:text-heading rounded-control px-2 py-1.5 -ml-2 hover:bg-nav-hover transition-colors focus-ring"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Continue as guest
        </Link>
        <ThemeToggle />
      </div>

      <div className="flex-1 flex items-start justify-center px-4 sm:px-8 py-6 sm:py-10 md:pt-[10vh]">
        <div className="w-full max-w-[26rem]">
          {/* Compact brand on small screens */}
          <div className="lg:hidden flex items-center gap-3 mb-6">
            <BrandMark size={40} />
            <div>
              <p className="text-lg font-extrabold text-heading leading-tight">UniAssist</p>
              <p className="text-xs text-muted">Your MAJU student assistant</p>
            </div>
          </div>
          <div className="motion-fade-up">{children}</div>
        </div>
      </div>

      <p className="flex items-center justify-center gap-1.5 px-4 pb-6 text-xs text-muted">
        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
        Only MAJU email addresses can sign up. Your data stays with the university.
      </p>
    </main>
  </div>
);

export default AuthLayout;
