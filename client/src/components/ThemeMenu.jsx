import React, { useEffect, useId, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Check, ChevronDown, Palette } from "lucide-react";
import { CUSTOM, DEFAULT_PALETTE, PALETTES, setCustomColor, setPalette } from "../redux/slices/themeSlice";
import { buildPalette, hexToHsl, hslToHex, mix, themeColor } from "../theme/customPalette";

// Ready-made colours for the custom palette (each becomes a full theme).
const SWATCHES_RAW = [
  ["Crimson", "#C81E4A"], ["Rose", "#D6336C"], ["Maroon", "#9F1239"], ["Fuchsia", "#A21CAF"], ["Purple", "#7E22CE"],
  ["Violet", "#6D28D9"], ["Indigo", "#4338CA"], ["Royal blue", "#1D4ED8"], ["Blue", "#2563EB"], ["Ocean", "#0369A1"],
  ["Cyan", "#0E7490"], ["Teal", "#0F766E"], ["Emerald", "#047857"], ["Green", "#15803D"], ["Olive", "#4D7C0F"],
  ["Amber", "#B45309"], ["Orange", "#C2410C"], ["Brown", "#92400E"], ["Slate", "#334155"], ["Charcoal", "#3F3F46"],
];
// Shown exactly as the dashboard will use them.
const SWATCHES = SWATCHES_RAW.map(([name, hex]) => [name, themeColor(hex)]);
// Colour families, light to dark. Every shade keeps white text readable, so
// the dashboard shows exactly the colour in the list. The first shade is the
// lightest one that does; e.g. #2290C3 itself is too light and becomes #1E7EAB.
const family = (name, base, names) => {
  const top = themeColor(base);
  return [0, 0.12, 0.24, 0.36, 0.48].map((t, i) => [`${name} ${names[i]}`, t ? mix(top, "#000000", t) : top]);
};
const FAMILIES = [
  { id: "blue", name: "Ocean Blue", shades: family("Ocean Blue", "#2290C3", ["Deep", "Dark", "Marine", "Navy", "Ink"]) },
  { id: "green", name: "Emerald Green", shades: family("Emerald Green", "#21A16C", ["Deep", "Dark", "Forest", "Pine", "Ink"]) },
];
const ALL_SHADES = FAMILIES.flatMap((f) => f.shades);
// The default theme's colour: picking it in a family selects that theme.
const DEFAULT_COLOR = PALETTES[0].swatches[0];

// Wheel / hue slider colours: vivid but deep enough for a primary.
const WHEEL_S = 0.7;
const WHEEL_L = 0.45;
const fromHue = (h) => themeColor(hslToHex(Math.round(h) % 360, WHEEL_S, WHEEL_L));
// Wheel ring and hue track drawn in the colours the dashboard will use.
const HUE_STOPS = Array.from({ length: 25 }, (_, i) => fromHue(i * 15)).join(", ");

// Primary, accent and background of a palette as overlapping dots. The hex
// values preview *other* palettes, so they can't come from the current tokens.
const Swatches = ({ colors, size = "w-4 h-4" }) => (
  <span className="flex -space-x-1.5 shrink-0" aria-hidden="true">
    {colors.map((c, i) => (
      <span key={i} className={`${size} rounded-full border-2 border-surface`} style={{ backgroundColor: c }} />
    ))}
  </span>
);

// A row/grid of colour circles acting as one radio group.
const ColorGrid = ({ labelId, title, colors, selected, onSelect, cols }) => {
  const selectedIndex = colors.findIndex(([, hex]) => hex === selected);
  return (
    <div>
      <p id={labelId} className="px-1 pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
      <div role="radiogroup" aria-labelledby={labelId} className={`grid ${cols} gap-1.5 px-1`}>
        {colors.map(([name, hex], i) => {
          const checked = i === selectedIndex;
          return (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${name} ${hex}`}
              title={`${name} ${hex}`}
              tabIndex={checked || (selectedIndex === -1 && i === 0) ? 0 : -1}
              onClick={() => onSelect(hex)}
              onKeyDown={(e) => onRadioKeys(e, colors.length, i, (n) => onSelect(colors[n][1]))}
              className={`aspect-square rounded-full flex items-center justify-center transition-transform focus-ring hover:scale-110 motion-reduce:hover:scale-100 ${
                checked ? "ring-2 ring-offset-2 ring-offset-surface ring-[var(--text)]" : ""
              }`}
              style={{ backgroundColor: hex, forcedColorAdjust: "none" }}
            >
              {checked && <Check className="w-3.5 h-3.5" style={{ color: "#FFFFFF" }} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// A colour family's shades as named rows, with a switch between families.
const ShadeList = ({ labelId, selected, onSelect }) => {
  const owner = FAMILIES.find((f) => f.shades.some(([, hex]) => hex === selected));
  const [familyId, setFamilyId] = useState(owner?.id || FAMILIES[0].id);
  const fam = FAMILIES.find((f) => f.id === familyId);
  const selectedIndex = fam.shades.findIndex(([, hex]) => hex === selected);
  return (
    <div>
      <div className="flex items-center justify-between gap-2 px-1 pb-1.5">
        <p id={labelId} className="text-xs font-semibold uppercase tracking-wide text-muted">
          {fam.name}
        </p>
        <div className="flex gap-1" role="group" aria-label="Colour family">
          {FAMILIES.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={f.id === familyId}
              onClick={() => setFamilyId(f.id)}
              className={`flex items-center gap-1.5 h-7 px-2 rounded-full border text-xs font-medium transition-colors focus-ring ${
                f.id === familyId ? "bg-nav-active-bg border-primary-200 text-nav-active-text" : "border-border text-label hover:bg-nav-hover"
              }`}
            >
              <span className="w-3 h-3 rounded-full" style={{ backgroundColor: f.shades[0][1], forcedColorAdjust: "none" }} aria-hidden="true" />
              {f.name.split(" ").pop()}
            </button>
          ))}
        </div>
      </div>
      <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
        {fam.shades.map(([name, hex], i) => {
          const checked = i === selectedIndex;
          const base = i === 0;
          return (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${name} ${hex}`}
              tabIndex={checked || (selectedIndex === -1 && base) ? 0 : -1}
              onClick={() => onSelect(hex)}
              onKeyDown={(e) => onRadioKeys(e, fam.shades.length, i, (n) => onSelect(fam.shades[n][1]))}
              className={`flex items-center gap-2 px-2 py-1.5 rounded-control text-left transition-colors focus-ring hover:bg-nav-hover ${
                checked ? "bg-nav-active-bg" : ""
              } ${base ? "sm:col-span-2" : ""}`}
            >
              <span
                className="w-6 h-6 shrink-0 rounded-full border border-border flex items-center justify-center"
                style={{ backgroundColor: hex, forcedColorAdjust: "none" }}
                aria-hidden="true"
              >
                {checked && <Check className="w-3.5 h-3.5" style={{ color: "#FFFFFF" }} />}
              </span>
              <span className="min-w-0">
                <span className={`block text-sm ${base ? "font-bold" : "font-semibold"} ${checked ? "text-nav-active-text" : "text-heading"}`}>
                  {base ? name : name.slice(fam.name.length + 1)}
                  {base && fam.id === "blue" && <span className="ml-1.5 text-xs font-medium text-muted">(your pick)</span>}
                </span>
                <span className="block text-xs text-muted font-mono">{hex}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// Arrow keys move and select inside a radio group (one Tab stop per group).
const onRadioKeys = (e, count, index, select) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  let next = null;
  if (step) next = (index + step + count) % count;
  else if (e.key === "Home") next = 0;
  else if (e.key === "End") next = count - 1;
  if (next === null) return;
  e.preventDefault();
  select(next);
  e.currentTarget.parentElement.children[next]?.focus();
};

// Theme panel in the admin header: named themes, more colours, a colour wheel
// with a hue slider, and an exact colour picker. Every choice applies at once
// and the panel stays open, so colours can be compared back to back.
const ThemeMenu = () => {
  const dispatch = useDispatch();
  const { palette, customColor, theme } = useSelector((s) => s.theme);
  const isDark = theme === "dark";
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const wheelRef = useRef(null);
  const panelId = useId();

  const isCustom = palette === CUSTOM;
  const named = PALETTES.find((p) => p.id === palette) || PALETTES[0];
  const custom = buildPalette(customColor);
  const currentName = isCustom ? ALL_SHADES.find(([, hex]) => hex === customColor)?.[0] || `Custom ${customColor}` : named.name;
  const triggerColors = isCustom ? [custom.brand, custom.accent, custom.bg] : named.swatches;
  const currentHue = Math.round(hexToHsl(isCustom ? custom.brand : named.swatches[0])[0]);
  const namedIndex = isCustom ? -1 : PALETTES.findIndex((p) => p.id === palette);

  // A press outside closes the panel; Escape closes it and returns focus.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const onPanelKeyDown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  // Colour wheel: the angle from the centre is the hue (0° at the top).
  const pickFromWheel = (e) => {
    const r = wheelRef.current.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const hue = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    dispatch(setCustomColor(fromHue(hue)));
  };

  const sectionTitle = "px-1 pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Theme: ${currentName}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-2 h-9 px-3 rounded-control border text-sm font-medium transition-colors focus-ring ${
          open ? "bg-nav-active-bg border-primary-200 text-nav-active-text" : "bg-surface border-border text-label hover:bg-nav-hover"
        }`}
      >
        <Palette className="w-4 h-4" aria-hidden="true" />
        <span className="hidden sm:inline">{currentName}</span>
        <Swatches colors={triggerColors} size="w-3.5 h-3.5" />
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Colour theme"
          onKeyDown={onPanelKeyDown}
          className="absolute right-0 top-full mt-2 z-30 w-[min(23rem,calc(100vw-2rem))] max-h-[calc(100vh-7rem)] overflow-y-auto p-3 space-y-4 rounded-card border border-border bg-surface shadow-panel"
        >
          {/* 1. Colour families (Ocean Blue, Emerald Green) in all their shades */}
          <ShadeList
            labelId={`${panelId}-shades`}
            selected={isCustom ? customColor : palette === DEFAULT_PALETTE ? DEFAULT_COLOR : null}
            onSelect={(hex) => dispatch(hex === DEFAULT_COLOR ? setPalette(DEFAULT_PALETTE) : setCustomColor(hex))}
          />

          {/* 2. Named themes */}
          <div>
            <p id={`${panelId}-themes`} className={sectionTitle}>Themes</p>
            <div role="radiogroup" aria-labelledby={`${panelId}-themes`} className="space-y-0.5">
              {PALETTES.map((p, i) => {
                const checked = i === namedIndex;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    tabIndex={checked || (namedIndex === -1 && i === 0) ? 0 : -1}
                    onClick={() => dispatch(setPalette(p.id))}
                    onKeyDown={(e) => onRadioKeys(e, PALETTES.length, i, (n) => dispatch(setPalette(PALETTES[n].id)))}
                    className={`w-full flex items-center gap-3 px-2 py-1.5 rounded-control text-left transition-colors focus-ring hover:bg-nav-hover ${
                      checked ? "bg-nav-active-bg" : ""
                    }`}
                  >
                    <span className="w-4 shrink-0 text-nav-active-text" aria-hidden="true">
                      {checked && <Check className="w-4 h-4" />}
                    </span>
                    <Swatches colors={p.swatches} />
                    <span className="min-w-0">
                      <span className={`block text-sm font-semibold ${checked ? "text-nav-active-text" : "text-heading"}`}>{p.name}</span>
                      <span className="block text-xs text-muted truncate">{p.note}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. More colours */}
          <ColorGrid
            labelId={`${panelId}-more`}
            title="More colours"
            colors={SWATCHES}
            selected={isCustom ? customColor : null}
            onSelect={(hex) => dispatch(setCustomColor(hex))}
            cols="grid-cols-10"
          />

          {/* 4. Colour wheel, hue slider and exact colour */}
          <div>
            <p className={sectionTitle}>Colour wheel</p>
            <div className="flex items-center gap-4 px-1">
              {/* Pointer shortcut; the hue slider beside it is the accessible control. */}
              <div
                ref={wheelRef}
                aria-hidden="true"
                className="relative w-28 h-28 shrink-0 rounded-full cursor-crosshair touch-none select-none"
                style={{
                  backgroundImage: `conic-gradient(${HUE_STOPS})`,
                  forcedColorAdjust: "none",
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pickFromWheel(e);
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) pickFromWheel(e);
                }}
              >
                {/* Inner disc shows the colour in use */}
                <span
                  className="absolute inset-[22%] rounded-full border-4 border-surface shadow-card"
                  style={{ backgroundColor: isCustom ? custom.brand : named.swatches[0] }}
                />
                {/* Marker on the ring at the current hue */}
                <span
                  className="absolute left-1/2 top-1/2 w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full border-2 border-white shadow"
                  style={{ transform: `rotate(${currentHue}deg) translateY(-48px)` }}
                />
              </div>
              <div className="flex-1 min-w-0 space-y-3">
                <label className="block">
                  <span className="block text-xs font-medium text-label mb-1">Hue: {currentHue}°</span>
                  <input
                    type="range"
                    min="0"
                    max="359"
                    step="1"
                    value={currentHue}
                    onChange={(e) => dispatch(setCustomColor(fromHue(Number(e.target.value))))}
                    aria-valuetext={`${currentHue} degrees`}
                    className="hue-slider w-full"
                    style={{ "--hue-track": `linear-gradient(to right, ${HUE_STOPS})` }}
                  />
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="color"
                    value={isCustom ? customColor.toLowerCase() : named.swatches[0].toLowerCase()}
                    onChange={(e) => dispatch(setCustomColor(e.target.value))}
                    className="w-9 h-9 shrink-0 rounded-control border border-border bg-surface p-0.5 cursor-pointer"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-label">Exact colour</span>
                    <span className="block text-xs text-muted font-mono">
                      {isCustom ? customColor : named.swatches[0]}
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </div>

          <p className="pt-2 border-t border-border text-xs text-muted">
            {isDark
              ? "You are in dark mode. Picking a colour switches back to light."
              : "Every colour here is exactly what the dashboard shows. Colours too light for white text are deepened just enough."}
          </p>
        </div>
      )}
    </div>
  );
};

export default ThemeMenu;
