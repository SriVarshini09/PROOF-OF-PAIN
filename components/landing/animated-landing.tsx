"use client";

import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PublicFooter } from "@/components/public-shell";

type VerdictKey = "go" | "maybe" | "rethink";
type SourceKey = "all" | "hn" | "github" | "stackexchange" | "web";

interface PlaygroundCard {
  id: string;
  source: Exclude<SourceKey, "all">;
  sourceLabel: string;
  author: string;
  date: string;
  pain: number;
  quote: string;
  reason: string;
  draft: string;
}

interface VerdictPreset {
  key: VerdictKey;
  tabLabel: string;
  count: number;
  verdictTitle: string;
  verdictSummary: string;
  ruleChip: string;
  productLabel: string;
  productSummary: string;
  avgPain: number;
  meterFillPercent: number;
  cards: PlaygroundCard[];
}

const SPRING_SNAPPY = { type: "spring" as const, stiffness: 380, damping: 30 };
const SPRING_SOFT = { type: "spring" as const, stiffness: 260, damping: 26 };

const PRESETS: Record<VerdictKey, VerdictPreset> = {
  go: {
    key: "go",
    tabLabel: "Go (34)",
    count: 34,
    verdictTitle: "Go: 34 people with strong proof. Start with these 10.",
    verdictSummary:
      "Clear, repeated public complaints in the last 365 days across four independent sources.",
    ruleChip: "34 strong >= 20 threshold",
    productLabel: "Orderbook — WhatsApp order inbox for local shops",
    productSummary:
      "Turns buried customer WhatsApp messages into a clean pickup list so small shops never double-book or miss an order.",
    avgPain: 4.7,
    meterFillPercent: 94,
    cards: [
      {
        id: "go-1",
        source: "hn",
        sourceLabel: "Hacker News",
        author: "marta_bakes",
        date: "14 days ago",
        pain: 5,
        quote:
          "We lost three wholesale orders last week because customer messages got buried in WhatsApp threads.",
        reason:
          "Explicit lost revenue directly caused by unstructured chat orders.",
        draft:
          "Saw your note on HN about losing wholesale orders in WhatsApp threads. We are building a tiny shared pickup list that pulls orders out of chat without making customers change how they message. Open to a 10-minute look?",
      },
      {
        id: "go-2",
        source: "github",
        sourceLabel: "GitHub",
        author: "dev-kiosk",
        date: "22 days ago",
        pain: 5,
        quote:
          "Is there any lightweight tool to turn incoming WhatsApp Business messages into a daily fulfillment queue without a full CRM?",
        reason:
          "Actively asking for a simpler alternative to bloated CRM software.",
        draft:
          "Came across your GitHub thread looking for a lightweight fulfillment queue for WhatsApp Business. I am testing a simple inbox built just for daily pickup lists—happy to share a quick demo if useful.",
      },
      {
        id: "go-3",
        source: "stackexchange",
        sourceLabel: "Stack Exchange",
        author: "floral_ops",
        date: "31 days ago",
        pain: 4,
        quote:
          "Staff keep double-booking Saturday bouquet pickups because two people reply to the same chat thread.",
        reason:
          "Operational pain with concrete team coordination breakdown.",
        draft:
          "Read your Stack Exchange post on double-booked Saturday pickups. We are mapping out a simple status tagger for shared shop chats—would love to hear what you tried so far.",
      },
      {
        id: "go-4",
        source: "web",
        sourceLabel: "Public Web",
        author: "samir_roasts",
        date: "9 days ago",
        pain: 5,
        quote:
          "Every Friday night I spend two hours copying coffee bag orders from chat into a spreadsheet by hand.",
        reason:
          "Recurring weekly manual workaround with clear time cost.",
        draft:
          "Saw your post about spending Friday nights copying coffee orders into a spreadsheet. Curious if you found a faster workflow yet—I am building a small tool specifically for that step.",
      },
    ],
  },
  maybe: {
    key: "maybe",
    tabLabel: "Maybe (12)",
    count: 12,
    verdictTitle: "Maybe: 12 people with strong proof. Narrow the angle.",
    verdictSummary:
      "Real complaints exist, but mostly in one sub-niche. Talk to 5–8 people before writing code.",
    ruleChip: "12 strong · 5–19 range",
    productLabel: "ReleaseNote — automated changelog writer for agencies",
    productSummary:
      "Drafts client-ready weekly progress summaries directly from merged pull requests.",
    avgPain: 3.6,
    meterFillPercent: 62,
    cards: [
      {
        id: "maybe-1",
        source: "hn",
        sourceLabel: "Hacker News",
        author: "studio_north",
        date: "19 days ago",
        pain: 4,
        quote:
          "Writing plain-English Friday updates for non-technical retainer clients takes our leads an hour every week.",
        reason:
          "Clear recurring agency friction, though narrower than general SaaS.",
        draft:
          "Saw your HN comment about Friday client updates taking an hour per lead. Are you still writing those manually from PRs, or did you find a clean workflow?",
      },
      {
        id: "maybe-2",
        source: "github",
        sourceLabel: "GitHub",
        author: "pm-lin",
        date: "41 days ago",
        pain: 4,
        quote:
          "Standard git changelogs are unreadable for stakeholders. We end up rewriting every release note from scratch.",
        reason:
          "Highlights the translation gap between commits and stakeholder updates.",
        draft:
          "Noticed your GitHub comment on rewriting release notes for non-technical stakeholders. I am exploring a small tool for that—what does your ideal weekly summary include?",
      },
      {
        id: "maybe-3",
        source: "web",
        sourceLabel: "Public Web",
        author: "agency_ops",
        date: "27 days ago",
        pain: 3,
        quote:
          "Clients rarely read our Jira board, so we still paste screenshots into a Friday recap email.",
        reason: "Moderate inconvenience; worth testing willingness to pay.",
        draft:
          "Saw your note about pasting Jira screenshots into Friday recap emails. Would a 1-click draft from merged PRs save enough time to matter for your team?",
      },
    ],
  },
  rethink: {
    key: "rethink",
    tabLabel: "Rethink (3)",
    count: 3,
    verdictTitle: "Rethink: only 3 strong matches found in the last 365 days.",
    verdictSummary:
      "Almost nobody is publicly complaining about this problem right now. Save months and test a sharper pain.",
    ruleChip: "3 strong < 5 threshold",
    productLabel: "TabMood — ambient music synced to browser tab count",
    productSummary:
      "Changes background lo-fi playlists dynamically based on how many browser tabs you have open.",
    avgPain: 2.1,
    meterFillPercent: 24,
    cards: [
      {
        id: "rethink-1",
        source: "hn",
        sourceLabel: "Hacker News",
        author: "tab_hoarder",
        date: "64 days ago",
        pain: 3,
        quote:
          "I have 90 tabs open and zero focus, though honestly I just close the window and start over.",
        reason: "Mild annoyance with an existing free habit—weak buying intent.",
        draft:
          "Saw your comment about tab overload. Curious—do you ever pay for focus tools, or is closing the window good enough?",
      },
      {
        id: "rethink-2",
        source: "stackexchange",
        sourceLabel: "Stack Exchange",
        author: "audio_tinker",
        date: "88 days ago",
        pain: 2,
        quote:
          "Is there an extension that changes background audio automatically? Mostly asking out of curiosity.",
        reason: "Curiosity question, not urgent recurring pain.",
        draft:
          "Saw your Stack Exchange question about automatic background audio. Was that for a daily workflow or just a fun experiment?",
      },
    ],
  },
};

const VERDICT_TAB_STYLES: Record<
  VerdictKey,
  {
    pillBg: string;
    bannerBg: string;
    bannerBorder: string;
    badgeBg: string;
    badgeText: string;
    barColor: string;
  }
> = {
  go: {
    pillBg: "bg-[#15803D] text-white",
    bannerBg: "bg-[#DCFCE7]",
    bannerBorder: "border-[#15803D]",
    badgeBg: "bg-[#15803D]",
    badgeText: "text-white",
    barColor: "bg-[#15803D]",
  },
  maybe: {
    pillBg: "bg-[#D97706] text-white",
    bannerBg: "bg-[#FEF3C7]",
    bannerBorder: "border-[#D97706]",
    badgeBg: "bg-[#D97706]",
    badgeText: "text-white",
    barColor: "bg-[#D97706]",
  },
  rethink: {
    pillBg: "bg-[#E11D48] text-white",
    bannerBg: "bg-[#FFE4E6]",
    bannerBorder: "border-[#E11D48]",
    badgeBg: "bg-[#E11D48]",
    badgeText: "text-white",
    barColor: "bg-[#E11D48]",
  },
};

const SOURCE_PILLS: ReadonlyArray<{
  key: SourceKey;
  label: string;
  activeClass: string;
  idleClass: string;
}> = [
  {
    key: "all",
    label: "All sources",
    activeClass: "bg-[#161513] text-[#FAF8F4] border-[#161513]",
    idleClass: "bg-white text-[#161513] border-[#161513]/20 hover:border-[#161513]",
  },
  {
    key: "hn",
    label: "Hacker News",
    activeClass: "bg-[#EA580C] text-white border-[#161513]",
    idleClass: "bg-[#FFEDD5] text-[#9A3412] border-[#EA580C]/40 hover:border-[#EA580C]",
  },
  {
    key: "github",
    label: "GitHub",
    activeClass: "bg-[#2563EB] text-white border-[#161513]",
    idleClass: "bg-[#DBEAFE] text-[#1E40AF] border-[#2563EB]/40 hover:border-[#2563EB]",
  },
  {
    key: "stackexchange",
    label: "Stack Exchange",
    activeClass: "bg-[#D97706] text-white border-[#161513]",
    idleClass: "bg-[#FEF3C7] text-[#92400E] border-[#D97706]/40 hover:border-[#D97706]",
  },
  {
    key: "web",
    label: "Public Web",
    activeClass: "bg-[#15803D] text-white border-[#161513]",
    idleClass: "bg-[#DCFCE7] text-[#166534] border-[#15803D]/40 hover:border-[#15803D]",
  },
];

const CARD_SOURCE_BADGE: Record<Exclude<SourceKey, "all">, string> = {
  hn: "bg-[#FFEDD5] text-[#9A3412] border-[#EA580C]/40",
  github: "bg-[#DBEAFE] text-[#1E40AF] border-[#2563EB]/40",
  stackexchange: "bg-[#FEF3C7] text-[#92400E] border-[#D97706]/40",
  web: "bg-[#DCFCE7] text-[#166534] border-[#15803D]/40",
};

const STEPS = [
  {
    number: "01",
    title: "Describe your product",
    body: "Paste a short description and optional URL. We turn it into concrete, everyday problem statements you can edit before we search.",
    cardBg: "bg-[#FEF9C3]",
    badgeBg: "bg-[#161513] text-[#FEF9C3]",
    tag: "2 minutes",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    ),
  },
  {
    number: "02",
    title: "See the proof",
    body: "We scan Hacker News, GitHub issues, Stack Exchange, and public web posts, score real pain from 1 to 5, and compute an honest Go, Maybe, or Rethink verdict.",
    cardBg: "bg-[#DBEAFE]",
    badgeBg: "bg-[#2563EB] text-white",
    tag: "4 public sources",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
        <path d="M8 11h6" />
        <path d="M11 8v6" />
      </svg>
    ),
  },
  {
    number: "03",
    title: "Start real conversations",
    body: "Review short, human outreach drafts grounded in each person’s exact quote. Edit them, send them yourself, and track every reply toward your weekly goal.",
    cardBg: "bg-[#DCFCE7]",
    badgeBg: "bg-[#15803D] text-white",
    tag: "Zero spam",
    icon: (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <path d="M8 10h8" />
        <path d="M8 14h5" />
      </svg>
    ),
  },
] as const;

const PRICING_TIERS = [
  {
    name: "Free check",
    price: "$0",
    cadence: "No credit card",
    description:
      "Test any product idea and see if real public pain exists before paying a cent.",
    features: [
      "Full Go, Maybe, or Rethink verdict",
      "Top 3 verified public matches",
      "Editable problem statements",
    ],
    cta: "Start free check",
    href: "/app/new",
    featured: false,
    cardClass:
      "border-2 border-[#161513]/20 bg-white shadow-[4px_4px_0px_#161513]",
    ctaClass:
      "border-2 border-[#161513] bg-white text-[#161513] hover:bg-[#FAF8F4]",
  },
  {
    name: "Proof Pack",
    price: "$29",
    cadence: "One-time payment",
    description:
      "Unlock every match for one product idea, plus custom outreach drafts and tracking.",
    features: [
      "All matched public complaints & scores",
      "Editable human outreach drafts",
      "Conversation tracker & CSV/Markdown export",
      "Weekly new-complaint alerts",
    ],
    cta: "Start free check",
    href: "/app/new",
    featured: true,
    cardClass:
      "border-2 border-[#E84D2B] bg-white shadow-[6px_6px_0px_#E84D2B]",
    ctaClass:
      "border-2 border-[#161513] bg-[#E84D2B] text-white shadow-[3px_3px_0px_#161513] hover:bg-[#D44020]",
  },
  {
    name: "3 Packs",
    price: "$69",
    cadence: "One-time · Save $18",
    description:
      "For studios and founders validating multiple angles or products side by side.",
    features: [
      "3 full Proof Pack unlocks ($23 each)",
      "Never expires — use credits anytime",
      "All drafts, exports, and reply analytics",
    ],
    cta: "Start free check",
    href: "/app/new",
    featured: false,
    cardClass:
      "border-2 border-[#161513] bg-[#FEF9C3] shadow-[4px_4px_0px_#161513]",
    ctaClass:
      "border-2 border-[#161513] bg-[#161513] text-[#FAF8F4] hover:bg-[#2E2C29]",
  },
] as const;

export function AnimatedLanding() {
  const router = useRouter();
  const [heroUrl, setHeroUrl] = useState("");
  const [activeVerdict, setActiveVerdict] = useState<VerdictKey>("go");
  const [activeSource, setActiveSource] = useState<SourceKey>("all");
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>("go-1");
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const preset = PRESETS[activeVerdict];
  const theme = VERDICT_TAB_STYLES[activeVerdict];

  const visibleCards = preset.cards.filter(
    (card) => activeSource === "all" || card.source === activeSource
  );

  const sentCount = Object.values(sentIds).filter(Boolean).length;

  function handleVerdictSelect(next: VerdictKey) {
    setActiveVerdict(next);
    setActiveSource("all");
    setExpandedDraftId(PRESETS[next].cards[0]?.id ?? null);
  }

  function handleHeroUrlSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = heroUrl.trim();
    if (trimmed) {
      router.push(`/app/new?url=${encodeURIComponent(trimmed)}`);
      return;
    }
    router.push("/app/new");
  }

  function handleToggleSent(id: string) {
    setSentIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleCopyDraft(id: string, draft: string) {
    try {
      await navigator.clipboard.writeText(draft);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 1600);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#FAF8F4] text-[#161513]">
        <header className="sticky top-0 z-40 border-b border-[#161513]/12 bg-[#FAF8F4]/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
            <Link
              href="/"
              className="group inline-flex items-center gap-2.5 text-[#161513]"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#161513] bg-[#E84D2B] font-mono text-xs font-bold tracking-tight text-white shadow-[2px_2px_0px_#161513] transition-transform group-hover:-translate-y-0.5">
                PP
              </span>
              <span className="font-serif text-lg font-semibold tracking-tight">
                Proof of Pain
              </span>
            </Link>

            <nav
              aria-label="Primary"
              className="hidden items-center gap-6 text-sm font-medium text-[#57534E] md:flex"
            >
              <Link
                href="/demo"
                className="transition-colors hover:text-[#161513]"
              >
                Live demo
              </Link>
              <a
                href="#how"
                className="transition-colors hover:text-[#161513]"
              >
                How it works
              </a>
              <a
                href="#verdict"
                className="transition-colors hover:text-[#161513]"
              >
                Honest verdict
              </a>
              <a
                href="#pricing"
                className="transition-colors hover:text-[#161513]"
              >
                Pricing
              </a>
            </nav>

            <div className="flex items-center gap-2.5">
              <Link
                href="/login"
                className="hidden rounded-lg px-2.5 py-1.5 text-sm font-medium text-[#57534E] transition-colors hover:bg-[#EFECE5] hover:text-[#161513] sm:inline-flex"
              >
                Sign in
              </Link>
              <motion.div whileTap={{ scale: 0.97 }}>
                <Link
                  href="/app/new"
                  className="inline-flex items-center justify-center rounded-lg border-2 border-[#161513] bg-[#E84D2B] px-3.5 py-2 text-sm font-semibold text-white shadow-[3px_3px_0px_#161513] transition-colors hover:bg-[#D44020]"
                >
                  Start free check
                </Link>
              </motion.div>
            </div>
          </div>
        </header>

        <main>
          <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:pb-24">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_SOFT}
              className="mx-auto max-w-3xl text-center"
            >
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border-2 border-[#161513] bg-[#FEF3C7] px-3.5 py-1 text-xs font-semibold text-[#161513] shadow-[2px_2px_0px_#161513]">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#E84D2B]"
                />
                <span>
                  Real public complaints before you write another line of code
                </span>
              </div>

              <h1 className="mt-6 font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-[#161513] sm:text-5xl lg:text-[3.5rem]">
                Find the people who{" "}
                <span className="relative inline-block italic text-[#E84D2B] underline decoration-[#161513] decoration-4 underline-offset-4">
                  already have the problem
                </span>{" "}
                you solve.
              </h1>

              <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#57534E] sm:text-lg">
                We search public posts on Hacker News, GitHub, Stack Exchange,
                and the open web, score pain honestly, and draft short messages
                you send yourself.
              </p>

              <form
                onSubmit={handleHeroUrlSubmit}
                className="mx-auto mt-8 max-w-xl"
              >
                <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#161513] bg-white p-2 shadow-[5px_5px_0px_#161513] sm:flex-row sm:items-center">
                  <input
                    type="text"
                    inputMode="url"
                    aria-label="Product website URL"
                    value={heroUrl}
                    onChange={(event) => setHeroUrl(event.target.value)}
                    placeholder="https://yourproduct.com"
                    className="w-full flex-1 rounded-xl bg-[#FAF8F4] px-4 py-3 text-sm text-[#161513] placeholder:text-[#78716C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#161513]/15"
                  />
                  <motion.button
                    type="submit"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-[#161513] bg-[#E84D2B] px-5 py-3 text-sm font-semibold text-white shadow-[2px_2px_0px_#161513] transition-colors hover:bg-[#D44020]"
                  >
                    <span>Check my product</span>
                    <span aria-hidden="true">&rarr;</span>
                  </motion.button>
                </div>
              </form>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm font-medium text-[#57534E]">
                <Link
                  href="/app/new"
                  className="underline decoration-[#161513]/30 underline-offset-4 transition-colors hover:text-[#161513] hover:decoration-[#161513]"
                >
                  Start free check
                </Link>
                <span aria-hidden="true" className="text-[#161513]/25">
                  &middot;
                </span>
                <Link
                  href="/demo"
                  className="underline decoration-[#161513]/30 underline-offset-4 transition-colors hover:text-[#161513] hover:decoration-[#161513]"
                >
                  Try live demo
                </Link>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-[#57534E]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#15803D]" />
                  Public posts only
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                  No Reddit, LinkedIn, or X
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                  One-time packs, no subscription
                </span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SOFT, delay: 0.08 }}
              className="mt-12 rounded-2xl border-2 border-[#161513] bg-white shadow-[6px_6px_0px_#161513]"
              aria-label="Interactive Proof Playground"
            >
              <div className="flex flex-col gap-4 rounded-t-[14px] border-b-2 border-[#161513] bg-[#F3EFE7] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-3 w-3 rounded-full border border-[#161513] bg-[#E84D2B]" />
                    <span className="h-3 w-3 rounded-full border border-[#161513] bg-[#FACC15]" />
                    <span className="h-3 w-3 rounded-full border border-[#161513] bg-[#15803D]" />
                  </div>
                  <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#161513]">
                    Interactive Verdict Playground
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Sample verdicts"
                  className="inline-flex flex-wrap items-center gap-1 rounded-xl border-2 border-[#161513] bg-white p-1"
                >
                  {(["go", "maybe", "rethink"] as const).map((key) => {
                    const isActive = activeVerdict === key;
                    const item = PRESETS[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => handleVerdictSelect(key)}
                        className={`relative rounded-lg px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                          isActive
                            ? "text-white"
                            : "text-[#161513] hover:bg-[#FAF8F4]"
                        }`}
                      >
                        {isActive ? (
                          <motion.span
                            layoutId="hero-verdict-pill"
                            transition={SPRING_SNAPPY}
                            className={`absolute inset-0 rounded-lg ${VERDICT_TAB_STYLES[key].pillBg}`}
                          />
                        ) : null}
                        <span className="relative z-10">{item.tabLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-6 p-4 sm:p-6">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={preset.key}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={SPRING_SNAPPY}
                    className={`rounded-xl border-2 p-4 sm:p-5 ${theme.bannerBg} ${theme.bannerBorder}`}
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-xs font-bold uppercase ${theme.badgeBg} ${theme.badgeText}`}
                          >
                            {preset.key}
                          </span>
                          <span className="rounded-md border border-[#161513]/20 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#161513]">
                            {preset.ruleChip}
                          </span>
                        </div>
                        <h2 className="font-serif text-xl font-semibold text-[#161513] sm:text-2xl">
                          {preset.verdictTitle}
                        </h2>
                        <p className="text-sm text-[#161513]/80">
                          {preset.verdictSummary}
                        </p>
                      </div>

                      <div className="shrink-0 rounded-xl border-2 border-[#161513] bg-white p-3.5 sm:min-w-[230px]">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                            Signal strength
                          </span>
                          <span className="font-mono text-sm font-bold text-[#161513]">
                            {preset.avgPain.toFixed(1)} / 5.0
                          </span>
                        </div>
                        <div className="mt-2 h-3 w-full overflow-hidden rounded-full border border-[#161513] bg-[#FAF8F4]">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${preset.meterFillPercent}%` }}
                            transition={SPRING_SOFT}
                            className={`h-full ${theme.barColor}`}
                          />
                        </div>
                        <p className="mt-2 font-mono text-[11px] text-[#57534E]">
                          {preset.productLabel}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="group"
                    aria-label="Filter sample proof by source"
                    className="flex flex-wrap items-center gap-2"
                  >
                    {SOURCE_PILLS.map((pill) => {
                      const isActive = activeSource === pill.key;
                      return (
                        <motion.button
                          key={pill.key}
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => setActiveSource(pill.key)}
                          className={`rounded-full border px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                            isActive ? pill.activeClass : pill.idleClass
                          }`}
                        >
                          {pill.label}
                        </motion.button>
                      );
                    })}
                  </div>

                  <div className="inline-flex items-center gap-2 rounded-full border border-[#161513]/15 bg-[#FAF8F4] px-3 py-1 font-mono text-xs font-medium text-[#161513]">
                    <span className="h-2 w-2 rounded-full bg-[#15803D]" />
                    <span>
                      Conversations started:{" "}
                      <strong className="font-bold">{sentCount}</strong> / 10
                    </span>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <AnimatePresence mode="popLayout">
                    {visibleCards.length > 0 ? (
                      visibleCards.map((card) => {
                        const isExpanded = expandedDraftId === card.id;
                        const isSent = Boolean(sentIds[card.id]);
                        return (
                          <motion.article
                            key={card.id}
                            layout
                            initial={{ opacity: 0, y: 14, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            whileHover={{ y: -3 }}
                            transition={SPRING_SNAPPY}
                            className="flex flex-col justify-between rounded-xl border-2 border-[#161513]/15 bg-[#FAF8F4] p-4 transition-colors hover:border-[#161513]"
                          >
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono font-semibold ${CARD_SOURCE_BADGE[card.source]}`}
                                  >
                                    {card.sourceLabel}
                                  </span>
                                  <span className="font-semibold text-[#161513]">
                                    @{card.author}
                                  </span>
                                  <span className="font-mono text-[#78716C]">
                                    {card.date}
                                  </span>
                                </div>
                                <span
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${
                                    card.pain >= 5
                                      ? "border-[#E11D48] bg-[#FFE4E6] text-[#BE123C]"
                                      : card.pain >= 4
                                        ? "border-[#D97706] bg-[#FEF3C7] text-[#B45309]"
                                        : "border-[#161513]/20 bg-white text-[#57534E]"
                                  }`}
                                >
                                  Pain {card.pain}/5
                                </span>
                              </div>

                              <blockquote className="text-sm font-medium leading-relaxed text-[#161513] sm:text-base">
                                &ldquo;{card.quote}&rdquo;
                              </blockquote>

                              <p className="text-xs leading-relaxed text-[#57534E]">
                                <span className="font-semibold text-[#161513]">
                                  Why it matches:
                                </span>{" "}
                                {card.reason}
                              </p>
                            </div>

                            <div className="mt-4 border-t border-[#161513]/10 pt-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedDraftId(
                                      isExpanded ? null : card.id
                                    )
                                  }
                                  className="font-mono text-xs font-semibold text-[#161513] underline decoration-[#E84D2B] decoration-2 underline-offset-4 hover:text-[#E84D2B]"
                                >
                                  {isExpanded
                                    ? "Hide outreach draft"
                                    : "Preview outreach draft"}
                                </button>

                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.95 }}
                                  onClick={() => handleToggleSent(card.id)}
                                  className={`rounded-full border px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                                    isSent
                                      ? "border-[#15803D] bg-[#15803D] text-white"
                                      : "border-[#161513]/25 bg-white text-[#161513] hover:border-[#161513]"
                                  }`}
                                >
                                  {isSent ? "Marked sent ✓" : "Mark sent"}
                                </motion.button>
                              </div>

                              <AnimatePresence initial={false}>
                                {isExpanded ? (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="overflow-hidden"
                                  >
                                    <div className="mt-3 space-y-2 rounded-lg border border-[#161513]/15 bg-white p-3">
                                      <p className="text-xs leading-relaxed text-[#161513]">
                                        {card.draft}
                                      </p>
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-[11px] text-[#78716C]">
                                          Editable · You send it yourself
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleCopyDraft(card.id, card.draft)
                                          }
                                          className="rounded-md border border-[#161513] bg-[#FAF8F4] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#161513] hover:bg-[#FEF3C7]"
                                        >
                                          {copiedId === card.id
                                            ? "Copied"
                                            : "Copy draft"}
                                        </button>
                                      </div>
                                    </div>
                                  </motion.div>
                                ) : null}
                              </AnimatePresence>
                            </div>
                          </motion.article>
                        );
                      })
                    ) : (
                      <motion.div
                        key="empty-filter"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="col-span-full rounded-xl border-2 border-dashed border-[#161513]/20 bg-[#FAF8F4] p-6 text-center"
                      >
                        <p className="text-sm text-[#57534E]">
                          No sample posts from this source in the{" "}
                          <strong className="text-[#161513]">
                            {preset.key.toUpperCase()}
                          </strong>{" "}
                          preset.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveSource("all")}
                          className="mt-2 rounded-lg border border-[#161513] bg-white px-3 py-1 font-mono text-xs font-semibold text-[#161513] hover:bg-[#FEF3C7]"
                        >
                          Show all sources
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          </section>

          <section
            id="how"
            className="border-y border-[#161513]/12 bg-white py-16 sm:py-24"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={SPRING_SOFT}
                className="max-w-2xl"
              >
                <span className="inline-flex items-center rounded-full border border-[#161513] bg-[#FAF8F4] px-3 py-1 font-mono text-xs font-semibold uppercase tracking-wider text-[#161513]">
                  How it works
                </span>
                <h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-[#161513] sm:text-4xl">
                  From raw idea to real conversations in three plain steps.
                </h2>
              </motion.div>

              <div className="mt-10 grid gap-6 md:grid-cols-3">
                {STEPS.map((step, index) => (
                  <motion.div
                    key={step.number}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ ...SPRING_SOFT, delay: index * 0.08 }}
                    whileHover={{ y: -4 }}
                    className={`flex flex-col justify-between rounded-2xl border-2 border-[#161513] p-6 shadow-[4px_4px_0px_#161513] ${step.cardBg}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${step.badgeBg}`}
                        >
                          {step.icon}
                          <span>STEP {step.number}</span>
                        </span>
                        <span className="rounded-full border border-[#161513]/20 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#161513]">
                          {step.tag}
                        </span>
                      </div>

                      <h3 className="mt-5 font-serif text-2xl font-semibold text-[#161513]">
                        {step.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-[#161513]/80">
                        {step.body}
                      </p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          </section>

          <section id="verdict" className="py-16 sm:py-24">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={SPRING_SOFT}
                className="rounded-2xl border-2 border-[#161513] bg-[#161513] p-8 text-[#FAF8F4] shadow-[6px_6px_0px_#E84D2B] sm:p-12"
              >
                <div className="max-w-3xl">
                  <span className="inline-flex items-center rounded-md bg-[#FACC15] px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider text-[#161513]">
                    Honest verdict · Fixed code rules
                  </span>

                  <h2 className="mt-5 font-serif text-3xl font-semibold leading-tight tracking-tight text-[#FAF8F4] sm:text-4xl">
                    If almost nobody has this problem, we tell you before you
                    spend more months building.
                  </h2>

                  <p className="mt-4 text-base leading-relaxed text-[#D6D3D1]">
                    Verdicts never come from an overly polite AI summary. They
                    are computed strictly by deterministic rules from strong
                    public matches in the last 365 days.
                  </p>
                </div>

                <div className="mt-8 grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border-2 border-[#22C55E] bg-[#1E1C1A] p-4">
                    <span className="inline-flex rounded-md bg-[#22C55E] px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-[#161513]">
                      Go
                    </span>
                    <p className="mt-2.5 font-mono text-lg font-bold text-[#FAF8F4]">
                      20+ strong matches
                    </p>
                    <p className="mt-1 text-xs text-[#D6D3D1]">
                      Clear, repeated pain. Start talking to the top 10 people.
                    </p>
                  </div>

                  <div className="rounded-xl border-2 border-[#FACC15] bg-[#1E1C1A] p-4">
                    <span className="inline-flex rounded-md bg-[#FACC15] px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-[#161513]">
                      Maybe
                    </span>
                    <p className="mt-2.5 font-mono text-lg font-bold text-[#FAF8F4]">
                      5 to 19 matches
                    </p>
                    <p className="mt-1 text-xs text-[#D6D3D1]">
                      Some signal, likely niche. Narrow the audience and verify.
                    </p>
                  </div>

                  <div className="rounded-xl border-2 border-[#E84D2B] bg-[#1E1C1A] p-4">
                    <span className="inline-flex rounded-md bg-[#E84D2B] px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-white">
                      Rethink
                    </span>
                    <p className="mt-2.5 font-mono text-lg font-bold text-[#FAF8F4]">
                      Under 5 matches
                    </p>
                    <p className="mt-1 text-xs text-[#D6D3D1]">
                      Weak public demand. Pivot early instead of losing months.
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          </section>

          <section
            id="pricing"
            className="border-t border-[#161513]/12 bg-white py-16 sm:py-24"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={SPRING_SOFT}
                className="max-w-2xl"
              >
                <span className="inline-flex items-center rounded-full border border-[#161513] bg-[#DCFCE7] px-3 py-1 font-mono text-xs font-semibold uppercase tracking-wider text-[#161513]">
                  Simple pricing
                </span>
                <h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-[#161513] sm:text-4xl">
                  Pay only when you find an idea worth unlocking.
                </h2>
                <p className="mt-3 text-base text-[#57534E]">
                  No recurring subscriptions. Run a free check first, then unlock
                  full proof and outreach drafts with a one-time pack.
                </p>
              </motion.div>

              <div className="mt-10 grid gap-6 lg:grid-cols-3">
                {PRICING_TIERS.map((tier, index) => (
                  <motion.div
                    key={tier.name}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ ...SPRING_SOFT, delay: index * 0.08 }}
                    whileHover={{ y: -4 }}
                    className={`relative flex flex-col justify-between rounded-2xl p-6 ${tier.cardClass}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-serif text-2xl font-semibold text-[#161513]">
                          {tier.name}
                        </h3>
                        {tier.featured ? (
                          <span className="rounded-md bg-[#E84D2B] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-white">
                            Popular
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-4 flex items-baseline gap-2">
                        <span className="font-mono text-4xl font-bold tracking-tight text-[#161513]">
                          {tier.price}
                        </span>
                        <span className="font-mono text-xs font-medium text-[#57534E]">
                          {tier.cadence}
                        </span>
                      </div>

                      <p className="mt-3 text-sm leading-relaxed text-[#57534E]">
                        {tier.description}
                      </p>

                      <ul className="mt-6 space-y-2.5 text-sm text-[#161513]">
                        {tier.features.map((feature) => (
                          <li key={feature} className="flex items-start gap-2.5">
                            <span
                              aria-hidden="true"
                              className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#15803D] font-mono text-[10px] font-bold text-white"
                            >
                              ✓
                            </span>
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <motion.div whileTap={{ scale: 0.98 }} className="mt-8">
                      <Link
                        href={tier.href}
                        className={`inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${tier.ctaClass}`}
                      >
                        {tier.cta}
                      </Link>
                    </motion.div>
                  </motion.div>
                ))}
              </div>
            </div>
          </section>

          <section className="bg-[#FAF8F4] py-16">
            <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
              <h2 className="font-serif text-3xl font-semibold tracking-tight text-[#161513] sm:text-4xl">
                Check your idea against real public pain today.
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-base text-[#57534E]">
                See your honest verdict and top 3 matches for free, or explore a
                complete report in the interactive demo.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
                  <Link
                    href="/app/new"
                    className="inline-flex items-center justify-center rounded-xl border-2 border-[#161513] bg-[#E84D2B] px-6 py-3 text-sm font-semibold text-white shadow-[4px_4px_0px_#161513] transition-colors hover:bg-[#D44020]"
                  >
                    Start free check
                  </Link>
                </motion.div>
                <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
                  <Link
                    href="/demo"
                    className="inline-flex items-center justify-center rounded-xl border-2 border-[#161513] bg-white px-6 py-3 text-sm font-semibold text-[#161513] shadow-[4px_4px_0px_#161513] transition-colors hover:bg-[#DBEAFE]"
                  >
                    Try live demo
                  </Link>
                </motion.div>
              </div>
            </div>
          </section>
        </main>

        <PublicFooter />
      </div>
    </MotionConfig>
  );
}
