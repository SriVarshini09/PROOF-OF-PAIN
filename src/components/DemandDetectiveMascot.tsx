"use client";

import { cn } from "@/lib/utils";

export type MascotMood = "searching" | "guiding" | "inspecting" | "celebrating" | "alert";

interface DemandDetectiveMascotProps {
  mood?: MascotMood;
  size?: "sm" | "md" | "lg";
  speech?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: "size-16",
  md: "size-24 sm:size-28",
  lg: "size-28 sm:size-36",
} as const;

const MOOD_ACCENT: Record<MascotMood, { pill: string; dot: string; label: string }> = {
  searching: {
    pill: "border-indigo-200 bg-white/95 text-indigo-950",
    dot: "bg-indigo-500",
    label: "Scanning",
  },
  guiding: {
    pill: "border-emerald-200 bg-white/95 text-emerald-950",
    dot: "bg-emerald-500",
    label: "Ready",
  },
  inspecting: {
    pill: "border-violet-200 bg-white/95 text-violet-950",
    dot: "bg-violet-500",
    label: "Inspecting",
  },
  celebrating: {
    pill: "border-teal-200 bg-white/95 text-teal-950",
    dot: "bg-teal-500",
    label: "Found proof",
  },
  alert: {
    pill: "border-amber-200 bg-white/95 text-amber-950",
    dot: "bg-amber-500",
    label: "Follow-up",
  },
};

export function DemandDetectiveMascot({
  mood = "searching",
  size = "md",
  speech,
  className,
}: DemandDetectiveMascotProps) {
  const accent = MOOD_ACCENT[mood];
  const bodyAnim = mood === "celebrating" ? "animate-mascot-hop" : "animate-mascot-float";

  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <div className={cn("relative shrink-0 select-none", SIZE_MAP[size])} aria-hidden="true">
        <svg
          viewBox="0 0 128 128"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="size-full overflow-visible drop-shadow-sm"
        >
          <defs>
            <linearGradient
              id="pip-body"
              x1="24"
              y1="36"
              x2="96"
              y2="108"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="55%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#0D9488" />
            </linearGradient>
            <linearGradient
              id="pip-hat"
              x1="28"
              y1="16"
              x2="92"
              y2="44"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#312E81" />
              <stop offset="100%" stopColor="#4338CA" />
            </linearGradient>
            <linearGradient
              id="pip-lens"
              x1="78"
              y1="54"
              x2="114"
              y2="90"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#99F6E4" stopOpacity="0.82" />
            </linearGradient>
            <linearGradient
              id="pip-rim"
              x1="76"
              y1="52"
              x2="116"
              y2="92"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#FB7185" />
            </linearGradient>
          </defs>

          {/* Soft ground shadow */}
          <ellipse cx="58" cy="116" rx="28" ry="6" fill="#4F46E5" fillOpacity="0.14" />

          {/* Twinkling discovery sparkles */}
          <g className="animate-mascot-sparkle">
            <path
              d="M18 32L20.2 37.8L26 40L20.2 42.2L18 48L15.8 42.2L10 40L15.8 37.8L18 32Z"
              fill="#F59E0B"
            />
          </g>
          <g className="animate-mascot-sparkle" style={{ animationDelay: "1.1s" }}>
            <path
              d="M106 24L107.6 28.4L112 30L107.6 31.6L106 36L104.4 31.6L100 30L104.4 28.4L106 24Z"
              fill="#10B981"
            />
          </g>

          {/* Animated detective character group */}
          <g className={bodyAnim}>
            {/* Rounded body / trench-coat silhouette */}
            <rect x="26" y="42" width="64" height="62" rx="28" fill="url(#pip-body)" />

            {/* Cozy detective collar */}
            <path
              d="M36 86L58 95L80 86C78 96 70 103 58 103C46 103 38 96 36 86Z"
              fill="#312E81"
              fillOpacity="0.35"
            />
            <path
              d="M47 88L58 96L69 88"
              stroke="#FDE68A"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Detective cap (deerstalker-inspired) */}
            <path
              d="M22 44C26 37 40 34 58 34C76 34 90 37 94 44C84 48 32 48 22 44Z"
              fill="#1E1B4B"
            />
            <path d="M32 42C33 25 44 17 58 17C72 17 83 25 84 42H32Z" fill="url(#pip-hat)" />
            <rect x="33" y="36" width="50" height="5" rx="2.5" fill="#F59E0B" />
            <circle cx="58" cy="17" r="3.5" fill="#F59E0B" />

            {/* Faceplate */}
            <rect x="35" y="51" width="46" height="33" rx="16" fill="#FFFFFF" fillOpacity="0.96" />

            {/* Blinking expressive eyes */}
            <g className="animate-mascot-blink">
              <circle cx="49" cy="65" r="4.6" fill="#0F172A" />
              <circle cx="50.5" cy="63.4" r="1.5" fill="#FFFFFF" />
              <circle cx="67" cy="65" r="4.6" fill="#0F172A" />
              <circle cx="68.5" cy="63.4" r="1.5" fill="#FFFFFF" />
            </g>

            {/* Rosy cheeks */}
            <ellipse cx="42.5" cy="71.5" rx="3.4" ry="2" fill="#FDA4AF" fillOpacity="0.7" />
            <ellipse cx="73.5" cy="71.5" rx="3.4" ry="2" fill="#FDA4AF" fillOpacity="0.7" />

            {/* Mood-reactive mouth */}
            {mood === "celebrating" ? (
              <path
                d="M51 73.5C53.5 78.5 62.5 78.5 65 73.5"
                stroke="#0F172A"
                strokeWidth="2.6"
                strokeLinecap="round"
                fill="#FEF08A"
              />
            ) : mood === "inspecting" ? (
              <circle cx="58" cy="75" r="2.3" fill="#0F172A" />
            ) : mood === "alert" ? (
              <path
                d="M53 76C55.5 73.5 60.5 73.5 63 76"
                stroke="#0F172A"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M52.5 74C55 77.2 61 77.2 63.5 74"
                stroke="#0F172A"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            )}

            {/* Animated magnifying glass arm */}
            <g className="animate-mascot-lens">
              {/* Handle */}
              <path d="M84 82L73 96" stroke="#312E81" strokeWidth="6.5" strokeLinecap="round" />
              <path d="M84 82L73 96" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
              {/* Lens rim & glass */}
              <circle
                cx="96"
                cy="69"
                r="17"
                fill="url(#pip-lens)"
                stroke="url(#pip-rim)"
                strokeWidth="4.5"
              />
              {/* Lens glare */}
              <path
                d="M87 62C89.5 58.5 94 57 98.5 58"
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              {/* Tiny signal glyph inside lens */}
              {mood === "celebrating" ? (
                <path
                  d="M90.5 69.5L94.2 73.2L101.8 65.2"
                  stroke="#059669"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <text
                  x="96"
                  y="73.5"
                  textAnchor="middle"
                  fill="#4338CA"
                  fontSize="12"
                  fontWeight="800"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                >
                  $
                </text>
              )}
            </g>
          </g>
        </svg>
      </div>

      {speech ? (
        <div
          className={cn(
            "relative max-w-xs rounded-xl border px-3.5 py-2 text-xs leading-snug shadow-xs",
            accent.pill
          )}
        >
          <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-bold tracking-wide uppercase opacity-80">
            <span className={cn("size-1.5 rounded-full", accent.dot)} />
            <span>Pip · {accent.label}</span>
          </div>
          <p className="font-medium">{speech}</p>
        </div>
      ) : null}
    </div>
  );
}
