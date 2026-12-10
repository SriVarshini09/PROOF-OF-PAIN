"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import "./landing.css";

type PresetKey = "go" | "maybe" | "rethink";
type SourceKey = "hn" | "github" | "stackexchange" | "web";
type CardStatus = "new" | "sent" | "replied" | "call_booked" | "paid" | "not_fit";

interface DemoCard {
  id: string;
  source: SourceKey;
  sourceLabel: string;
  author: string;
  date: string;
  pain: number;
  quote: string;
  reason: string;
  url: string;
  status: CardStatus;
  draft: string;
}

interface PresetData {
  verdict: PresetKey;
  verdictLine: string;
  ruleTag: string;
  productText: string;
  cards: DemoCard[];
}

const INITIAL_PRESETS: Record<PresetKey, PresetData> = {
  go: {
    verdict: "go",
    verdictLine: "Go: 34 people with strong proof. Start with these 10.",
    ruleTag: "34 strong >= 20 threshold",
    productText:
      "Orderbook is a simple inbox for small local shops that take orders over WhatsApp. It turns buried chat messages into a clean order list so staff never miss a pickup or double-book.",
    cards: [
      {
        id: "g1",
        source: "hn",
        sourceLabel: "Hacker News",
        author: "marta_bakes",
        date: "14 days ago",
        pain: 5,
        quote:
          "We lost three wholesale orders last week because customer messages got buried in WhatsApp threads.",
        reason:
          "Losing direct revenue weekly and actively describing the exact chat-burial pain.",
        url: "https://news.ycombinator.com/",
        status: "sent",
        draft:
          "Hi Marta — saw your comment on HN about losing wholesale orders in buried WhatsApp threads. I built a lightweight tool that turns WhatsApp order chats into one shared list for small shops. Would you be open to a quick 10-minute chat to see if it fits how your team works?",
      },
      {
        id: "g2",
        source: "github",
        sourceLabel: "GitHub Issues",
        author: "dev-kieran",
        date: "29 days ago",
        pain: 5,
        quote:
          "Every Monday we spend 4 hours copying order screenshots into a spreadsheet. Is there anything simpler?",
        reason:
          "Spending 4 hours/week on manual workarounds and explicitly asking for a tool.",
        url: "https://github.com/",
        status: "replied",
        draft:
          "Hi Kieran — saw your GitHub note about spending 4 hours every Monday copying order screenshots into a spreadsheet. I am building a simple tool that pulls those chats into an order list automatically. Want to try an early version and tell me what is missing?",
      },
      {
        id: "g3",
        source: "stackexchange",
        sourceLabel: "Stack Exchange",
        author: "shopkeeper_jo",
        date: "2 months ago",
        pain: 4,
        quote:
          "Our staff misses pickup changes whenever two people reply from the same shop phone.",
        reason:
          "Clear operational pain with multi-staff coordination on a single messaging inbox.",
        url: "https://webapps.stackexchange.com/",
        status: "new",
        draft:
          "Hi Jo — read your post about staff missing pickup changes when two people reply on one shop phone. I made a tiny shared order board for small shops that take chat orders. Would you be willing to take a 5-minute look?",
      },
    ],
  },
  maybe: {
    verdict: "maybe",
    verdictLine:
      "Maybe: 12 people with strong proof. Worth testing, but sharpen your problem statement.",
    ruleTag: "12 strong · 5–19 range",
    productText:
      "ShipNote reads merged pull requests and writes a plain-English weekly changelog for indie SaaS founders so customers actually see what shipped.",
    cards: [
      {
        id: "m1",
        source: "hn",
        sourceLabel: "Hacker News",
        author: "indie_sam",
        date: "21 days ago",
        pain: 4,
        quote:
          "I ship every week but our changelog has not been updated since March because writing release notes takes my Friday afternoon.",
        reason:
          "Real friction, though mild urgency compared to revenue-blocking problems.",
        url: "https://news.ycombinator.com/",
        status: "sent",
        draft:
          "Hi Sam — saw your HN post about your changelog sitting stale since March. I built a small tool that drafts plain-English release notes straight from merged PRs. Worth a 10-minute look to see if it saves your Friday afternoon?",
      },
      {
        id: "m2",
        source: "web",
        sourceLabel: "Public Web",
        author: "claire_ops",
        date: "3 months ago",
        pain: 3,
        quote:
          "Wish there was an easier way to tell enterprise users what changed without spamming everyone.",
        reason: "Mentions the annoyance, but has not tried paying for a fix yet.",
        url: "https://example.com/",
        status: "new",
        draft:
          "Hi Claire — read your post about keeping enterprise users updated without spamming them. I am building a lightweight PR-to-changelog tool for small teams. Would you be open to sharing how you handle release notes today?",
      },
    ],
  },
  rethink: {
    verdict: "rethink",
    verdictLine:
      "Rethink: only 3 people with strong proof. Check your problem before you build more.",
    ruleTag: "3 strong < 5 threshold",
    productText:
      "DormFridge uses phone camera scans to track shared mini-fridge groceries for college roommates and sends alerts before milk expires.",
    cards: [
      {
        id: "r1",
        source: "web",
        sourceLabel: "Public Web",
        author: "alex_u",
        date: "5 months ago",
        pain: 2,
        quote:
          "My roommate forgot their oat milk in the mini-fridge again, classic dorm life.",
        reason:
          "Casual mention, not a painful problem anyone is looking to pay to solve.",
        url: "https://example.com/",
        status: "not_fit",
        draft:
          "Hi Alex — saw your post about forgotten groceries in a dorm mini-fridge. Before I build anything, is this something you would actually use an app for, or just a minor annoyance?",
      },
    ],
  },
};

const MARQUEE_ITEMS = [
  { pillClass: "pop-source-hn", label: "HN", text: "Lost 3 wholesale orders in buried WhatsApp threads", score: "5/5", mid: false },
  { pillClass: "pop-source-gh", label: "GitHub", text: "Spending 4 hours every Monday copying screenshots", score: "5/5", mid: false },
  { pillClass: "pop-source-se", label: "Stack Exchange", text: "Staff misses pickup changes on shared shop phone", score: "4/5", mid: false },
  { pillClass: "pop-source-web", label: "Public Web", text: "Hiring someone part-time just to reconcile orders", score: "5/5", mid: false },
  { pillClass: "pop-source-hn", label: "HN", text: "Changelog has not been updated since March", score: "4/5", mid: true },
];

function sourcePillClass(src: SourceKey): string {
  switch (src) {
    case "hn":
      return "pop-source-hn";
    case "github":
      return "pop-source-gh";
    case "stackexchange":
      return "pop-source-se";
    case "web":
      return "pop-source-web";
  }
}

function handleSpotlightMove(e: React.MouseEvent<HTMLElement>, tilt: boolean) {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  el.style.setProperty("--mx", `${x}px`);
  el.style.setProperty("--my", `${y}px`);
  if (tilt) {
    const rx = (y / rect.height - 0.5) * -7;
    const ry = (x / rect.width - 0.5) * 7;
    el.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translateY(-2px)`;
  }
}

function handleTiltLeave(e: React.MouseEvent<HTMLElement>) {
  e.currentTarget.style.transform = "rotateX(0deg) rotateY(0deg)";
}

export function AnimatedLanding() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [preset, setPreset] = useState<PresetKey>("go");
  const [filter, setFilter] = useState<string>("all");
  const [scanning, setScanning] = useState(false);
  const [scanPct, setScanPct] = useState(0);
  const [scanBars, setScanBars] = useState<[number, number, number, number]>([0, 0, 0, 0]);
  const [openDrafts, setOpenDrafts] = useState<Record<string, boolean>>({});
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [statusOverrides, setStatusOverrides] = useState<Record<string, CardStatus>>({});
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl");
    if (!gl) return;

    const vsSrc = "attribute vec2 a_pos; void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }";
    const fsSrc = `
      precision mediump float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform vec2 u_mouse;
      float wave(vec2 p, float t) {
        return sin(p.x * 2.1 + t * 0.7) * cos(p.y * 1.9 - t * 0.5)
             + 0.5 * sin(p.x * 4.3 - p.y * 3.1 + t * 0.9);
      }
      void main() {
        vec2 uv = gl_FragCoord.xy / u_res.xy;
        vec2 p = uv * 2.0 - 1.0;
        p.x *= u_res.x / max(u_res.y, 1.0);
        vec2 m = u_mouse * 2.0 - 1.0;
        float distMouse = length(p - vec2(m.x * 1.2, -m.y * 0.9));
        float t = u_time * 0.45;
        float f1 = wave(p + vec2(0.25 * sin(t), 0.2 * cos(t)), t);
        float f2 = wave(p * 1.35 + f1 * 0.42, t * 1.15);
        vec3 col = vec3(0.027, 0.031, 0.047);
        float g1 = smoothstep(-0.2, 1.1, f2);
        float g2 = smoothstep(0.15, 1.2, f1);
        float glowMouse = exp(-distMouse * 2.2) * 0.35;
        col += vec3(0.06, 0.58, 0.42) * g1 * 0.34;
        col += vec3(0.08, 0.32, 0.46) * (1.0 - g1) * 0.18;
        col += vec3(0.76, 0.46, 0.12) * g2 * 0.16;
        col += vec3(0.20, 0.82, 0.60) * glowMouse;
        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");

    let mx = 0.65;
    let my = 0.42;
    const onMove = (e: MouseEvent) => {
      mx = e.clientX / window.innerWidth;
      my = e.clientY / window.innerHeight;
    };
    window.addEventListener("mousemove", onMove, { passive: true });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let rafId = 0;

    const frame = (now: number) => {
      const elapsed = (now - start) * 0.001;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, reduced ? 1.5 : elapsed);
      gl.uniform2f(uMouse, mx, my);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!reduced) {
        rafId = requestAnimationFrame(frame);
      }
    };
    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("resize", resize);
    };
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2200);
  }

  function triggerScan(nextPreset: PresetKey) {
    setPreset(nextPreset);
    setFilter("all");
    setScanning(true);
    setScanPct(0);
    setScanBars([0, 0, 0, 0]);
    setTimeout(() => {
      setScanPct(28);
      setScanBars([60, 35, 25, 20]);
    }, 100);
    setTimeout(() => {
      setScanPct(64);
      setScanBars([100, 80, 65, 55]);
    }, 380);
    setTimeout(() => {
      setScanPct(100);
      setScanBars([100, 100, 100, 100]);
    }, 700);
    setTimeout(() => {
      setScanning(false);
    }, 950);
  }

  const currentData = INITIAL_PRESETS[preset];
  const filteredCards = currentData.cards.filter((c) => {
    if (filter === "all") return true;
    if (filter === "strong") return c.pain >= 4;
    return c.source === filter;
  });

  const startedCount = currentData.cards.filter((c) => {
    const st = statusOverrides[c.id] ?? c.status;
    return st === "sent" || st === "replied" || st === "call_booked" || st === "paid";
  }).length;

  const verdictStyle =
    currentData.verdict === "go"
      ? { background: "var(--pop-go-bg)", borderColor: "var(--pop-go-border)", color: "#6ee7b7" }
      : currentData.verdict === "maybe"
      ? { background: "var(--pop-maybe-bg)", borderColor: "var(--pop-maybe-border)", color: "#fde68a" }
      : { background: "var(--pop-rethink-bg)", borderColor: "var(--pop-rethink-border)", color: "#fca5a5" };

  return (
    <div className="pop-landing">
      <header className="pop-header">
        <div className="pop-nav-inner">
          <Link className="pop-brand" href="/">
            <span className="pop-brand-mark">PP</span>
            <span>Proof of Pain</span>
          </Link>
          <nav className="pop-nav-links" aria-label="Primary">
            <Link href="/demo">Live demo</Link>
            <a href="#how">How it works</a>
            <a href="#verdict">Honest verdict</a>
            <a href="#pricing">Pricing</a>
          </nav>
          <Link className="pop-btn pop-btn-primary pop-btn-sm" href="/login">
            Start free check
          </Link>
        </div>
      </header>

      <main>
        <section className="pop-hero-wrap">
          <canvas ref={canvasRef} className="pop-shader-canvas" aria-hidden="true" />
          <div className="pop-hero-vignette" aria-hidden="true" />

          <div className="pop-container pop-hero-grid">
            <div>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 9,
                  padding: "6px 14px",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  fontSize: 12.5,
                  color: "#d1d5db",
                  marginBottom: 22,
                }}
              >
                <span className="pop-pulse-dot" aria-hidden="true" />
                <span>Public proof from Hacker News, GitHub, Stack Exchange &amp; Web</span>
              </div>

              <h1 className="pop-h1">
                Find the people who already have the{" "}
                <span className="pop-serif-accent">problem</span> you solve.
              </h1>

              <p style={{ fontSize: 17.5, color: "#c2c8d2", maxWidth: 530, marginBottom: 18 }}>
                Describe your product in 3 to 5 sentences. We find real people who complained about
                that exact problem in public, rank the strongest proof, and draft your first
                message.
              </p>

              <div
                style={{
                  padding: "13px 16px",
                  borderRadius: 11,
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(52,211,153,0.28)",
                  fontSize: 14,
                  color: "#f3f4f6",
                  fontWeight: 500,
                  maxWidth: 530,
                  marginBottom: 28,
                }}
              >
                If almost nobody has this problem, we tell you before you spend more months
                building.
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 26 }}>
                <Link className="pop-btn pop-btn-primary pop-btn-lg" href="/login">
                  Start free check →
                </Link>
                <Link className="pop-btn pop-btn-secondary pop-btn-lg" href="/demo">
                  Try live demo
                </Link>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: 14,
                  maxWidth: 470,
                  paddingTop: 18,
                  borderTop: "1px solid var(--pop-border)",
                }}
              >
                <div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 22, fontWeight: 700 }}>4</div>
                  <div style={{ fontSize: 12, color: "var(--pop-muted)" }}>Public sources only</div>
                </div>
                <div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 22, fontWeight: 700 }}>365d</div>
                  <div style={{ fontSize: 12, color: "var(--pop-muted)" }}>Recency window</div>
                </div>
                <div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 22, fontWeight: 700 }}>0</div>
                  <div style={{ fontSize: 12, color: "var(--pop-muted)" }}>Auto-sent spam</div>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14, perspective: 1100 }}>
              <article
                className="pop-tilt-card"
                onMouseMove={(e) => handleSpotlightMove(e, true)}
                onMouseLeave={handleTiltLeave}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                  <span className="pop-source-pill pop-source-hn">Hacker News</span>
                  <span className="pop-pain-badge">Pain 5/5 · Strong</span>
                </div>
                <p style={{ fontSize: 15, fontWeight: 500, color: "#f3f4f6", marginBottom: 10 }}>
                  “We lost three wholesale orders last week because customer messages got buried in
                  WhatsApp threads.”
                </p>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--pop-muted)" }}>
                  <span>@marta_bakes · 14 days ago</span>
                  <span>Exact quote verified</span>
                </div>
              </article>

              <article
                className="pop-tilt-card"
                onMouseMove={(e) => handleSpotlightMove(e, true)}
                onMouseLeave={handleTiltLeave}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                  <span className="pop-source-pill pop-source-gh">GitHub Issues</span>
                  <span className="pop-pain-badge">Pain 4/5 · Strong</span>
                </div>
                <p style={{ fontSize: 15, fontWeight: 500, color: "#f3f4f6", marginBottom: 10 }}>
                  “Every Monday we spend 4 hours copying order screenshots into a spreadsheet. Is
                  there anything simpler?”
                </p>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--pop-muted)" }}>
                  <span>@dev-kieran · 29 days ago</span>
                  <span>Actively looking</span>
                </div>
              </article>

              <article
                className="pop-tilt-card"
                onMouseMove={(e) => handleSpotlightMove(e, true)}
                onMouseLeave={handleTiltLeave}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                  <span className="pop-source-pill pop-source-se">Stack Exchange</span>
                  <span className="pop-pain-badge pop-pain-badge-mid">Verdict: Go · 34 strong</span>
                </div>
                <p style={{ fontSize: 15, fontWeight: 500, color: "#f3f4f6", marginBottom: 10 }}>
                  “Our staff misses pickup changes whenever two people reply from the same shop
                  phone.”
                </p>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--pop-muted)" }}>
                  <span>shopkeeper_jo · 2 months ago</span>
                  <span>Draft ready · 62 words</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        <div className="pop-marquee-section" aria-label="Sample public pain signals">
          <div className="pop-marquee-track">
            {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 16px",
                  borderRadius: 12,
                  background: "rgba(255,255,255,0.035)",
                  border: "1px solid var(--pop-border)",
                  whiteSpace: "nowrap",
                  fontSize: 13.5,
                  color: "#d1d5db",
                }}
              >
                <span className={`pop-source-pill ${item.pillClass}`}>{item.label}</span>
                <span>“{item.text}”</span>
                <span className={`pop-pain-badge ${item.mid ? "pop-pain-badge-mid" : ""}`}>{item.score}</span>
              </div>
            ))}
          </div>
        </div>

        {/* INTERACTIVE VERDICT SIMULATOR */}
        <section id="demo" style={{ padding: "84px 0" }}>
          <div className="pop-container">
            <div style={{ maxWidth: 660, marginBottom: 34 }}>
              <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--pop-go)", marginBottom: 10 }}>
                Interactive preview
              </div>
              <h2 style={{ fontSize: "clamp(28px, 3.8vw, 42px)", fontWeight: 700, letterSpacing: "-0.03em", marginBottom: 10 }}>
                See an honest verdict in action.
              </h2>
              <p style={{ fontSize: 16, color: "var(--pop-muted)" }}>
                Switch between three founder ideas to watch the 4-source scan, fixed-rule Go / Maybe / Rethink verdict, editable drafts, and weekly conversation tracker.
              </p>
            </div>

            <div
              style={{
                background: "rgba(14,16,23,0.92)",
                border: "1px solid var(--pop-border-strong)",
                borderRadius: 22,
                overflow: "hidden",
                boxShadow: "0 30px 90px -20px rgba(0,0,0,0.75)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "14px 20px",
                  background: "rgba(255,255,255,0.03)",
                  borderBottom: "1px solid var(--pop-border)",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", gap: 7 }} aria-hidden="true">
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: "rgba(255,255,255,0.16)" }} />
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: "rgba(255,255,255,0.16)" }} />
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: "rgba(255,255,255,0.16)" }} />
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {(
                    [
                      { key: "go", label: "WhatsApp Order Tracker (Go)", dot: "var(--pop-go)" },
                      { key: "maybe", label: "Indie Changelog Tool (Maybe)", dot: "var(--pop-maybe)" },
                      { key: "rethink", label: "Dorm Fridge AI (Rethink)", dot: "var(--pop-rethink)" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => triggerScan(tab.key)}
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        padding: "7px 14px",
                        borderRadius: 999,
                        border: "1px solid",
                        borderColor: preset === tab.key ? "#fff" : "var(--pop-border)",
                        background: preset === tab.key ? "#fff" : "rgba(255,255,255,0.03)",
                        color: preset === tab.key ? "#07080c" : "var(--pop-muted)",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                      }}
                    >
                      <span style={{ width: 7, height: 7, borderRadius: "50%", background: tab.dot }} />
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ padding: 24 }}>
                <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
                  <div
                    style={{
                      flex: 1,
                      minWidth: 260,
                      padding: "14px 16px",
                      borderRadius: 11,
                      border: "1px solid var(--pop-border)",
                      background: "rgba(255,255,255,0.025)",
                      fontSize: 14.5,
                      color: "#e5e7eb",
                    }}
                  >
                    <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "var(--pop-faint)", textTransform: "uppercase", marginBottom: 4 }}>
                      Product description
                    </div>
                    {currentData.productText}
                  </div>
                  <button
                    type="button"
                    className="pop-btn pop-btn-primary"
                    onClick={() => triggerScan(preset)}
                  >
                    Run check ↻
                  </button>
                </div>

                {scanning && (
                  <div
                    style={{
                      marginBottom: 20,
                      padding: 18,
                      borderRadius: 11,
                      background: "rgba(255,255,255,0.03)",
                      border: "1px solid var(--pop-border)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
                      <span>Searching public sources from the last 12 months…</span>
                      <span style={{ fontFamily: "ui-monospace, monospace" }}>{scanPct}%</span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
                      {["Hacker News", "GitHub Issues", "Stack Exchange", "Public Web"].map((label, idx) => (
                        <div key={label} style={{ background: "rgba(7,8,12,0.65)", border: "1px solid var(--pop-border)", borderRadius: 10, padding: "10px 12px", fontSize: 12.5 }}>
                          {label}
                          <div style={{ height: 5, borderRadius: 999, background: "rgba(255,255,255,0.08)", overflow: "hidden", marginTop: 8 }}>
                            <div style={{ height: "100%", width: `${scanBars[idx]}%`, background: "linear-gradient(90deg, #34d399, #6ee7b7)", transition: "width 0.3s ease" }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ opacity: scanning ? 0.35 : 1, transition: "opacity 0.2s ease" }}>
                  <div
                    style={{
                      padding: "18px 20px",
                      borderRadius: 14,
                      border: "1px solid",
                      ...verdictStyle,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 12,
                      marginBottom: 16,
                    }}
                  >
                    <div>
                      <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, opacity: 0.85, marginBottom: 4 }}>
                        FIXED-RULE VERDICT
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 700 }}>{currentData.verdictLine}</div>
                    </div>
                    <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12.5, fontWeight: 600 }}>
                      {currentData.ruleTag}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 16,
                      flexWrap: "wrap",
                      padding: "12px 16px",
                      background: "rgba(255,255,255,0.03)",
                      border: "1px solid var(--pop-border)",
                      borderRadius: 11,
                      marginBottom: 16,
                      fontSize: 13.5,
                    }}
                  >
                    <div>
                      <strong>This week: {startedCount} of 10 conversations started</strong>
                      <span style={{ color: "var(--pop-muted)", marginLeft: 8 }}>
                        Update any card&apos;s status below
                      </span>
                    </div>
                    <div style={{ width: 170, height: 8, borderRadius: 999, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${Math.min(100, startedCount * 10)}%`, background: "linear-gradient(90deg, #10b981, #34d399)", transition: "width 0.3s ease" }} />
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
                    {[
                      { key: "all", label: "All sources" },
                      { key: "hn", label: "Hacker News" },
                      { key: "github", label: "GitHub" },
                      { key: "stackexchange", label: "Stack Exchange" },
                      { key: "web", label: "Web" },
                      { key: "strong", label: "Pain 4–5 only" },
                    ].map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setFilter(f.key)}
                        style={{
                          fontSize: 12.5,
                          fontWeight: 500,
                          padding: "5px 12px",
                          borderRadius: 999,
                          border: "1px solid",
                          borderColor: filter === f.key ? "#fff" : "var(--pop-border)",
                          background: filter === f.key ? "#fff" : "rgba(255,255,255,0.03)",
                          color: filter === f.key ? "#07080c" : "var(--pop-muted)",
                          cursor: "pointer",
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: "grid", gap: 14 }}>
                    {filteredCards.length === 0 ? (
                      <div style={{ border: "1px solid var(--pop-border)", borderRadius: 14, padding: 24, textAlign: "center", color: "var(--pop-muted)" }}>
                        No proof cards match this filter for the selected example.
                      </div>
                    ) : (
                      filteredCards.map((card) => {
                        const cardStatus = statusOverrides[card.id] ?? card.status;
                        const draftVal = draftEdits[card.id] ?? card.draft;
                        return (
                          <article
                            key={card.id}
                            style={{
                              border: "1px solid var(--pop-border)",
                              borderRadius: 14,
                              padding: 18,
                              background: "rgba(255,255,255,0.025)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5 }}>
                                <span className={`pop-source-pill ${sourcePillClass(card.source)}`}>
                                  {card.sourceLabel}
                                </span>
                                <span style={{ color: "#e5e7eb", fontWeight: 500 }}>@{card.author}</span>
                                <span style={{ color: "var(--pop-muted)" }}>· {card.date}</span>
                              </div>
                              <span className={`pop-pain-badge ${card.pain < 4 ? "pop-pain-badge-mid" : ""}`}>
                                Pain {card.pain}/5
                              </span>
                            </div>

                            <p style={{ fontSize: 17, fontWeight: 600, color: "#fff", marginBottom: 8, lineHeight: 1.4 }}>
                              “{card.quote}”
                            </p>
                            <p style={{ fontSize: 13.5, color: "var(--pop-muted)", marginBottom: 12 }}>
                              {card.reason}
                            </p>

                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 12,
                                flexWrap: "wrap",
                                paddingTop: 12,
                                borderTop: "1px solid var(--pop-border)",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <button
                                  type="button"
                                  className="pop-btn pop-btn-secondary pop-btn-sm"
                                  onClick={() =>
                                    setOpenDrafts((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                                  }
                                >
                                  Message draft ▾
                                </button>
                                <a
                                  href={card.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: "var(--pop-muted)", fontSize: 13, fontWeight: 500 }}
                                >
                                  See the original ↗
                                </a>
                              </div>
                              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--pop-muted)" }}>
                                Status
                                <select
                                  value={cardStatus}
                                  onChange={(e) => {
                                    const next = e.target.value as CardStatus;
                                    setStatusOverrides((prev) => ({ ...prev, [card.id]: next }));
                                    showToast(`Status updated to ${next.replace("_", " ")}`);
                                  }}
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    padding: "5px 10px",
                                    borderRadius: 8,
                                    border: "1px solid var(--pop-border-strong)",
                                    background: "#11141d",
                                    color: "#fff",
                                  }}
                                >
                                  <option value="new">New</option>
                                  <option value="sent">Sent</option>
                                  <option value="replied">Replied</option>
                                  <option value="call_booked">Call booked</option>
                                  <option value="paid">Paid</option>
                                  <option value="not_fit">Not a fit</option>
                                </select>
                              </label>
                            </div>

                            {openDrafts[card.id] && (
                              <div
                                style={{
                                  marginTop: 12,
                                  padding: 14,
                                  borderRadius: 11,
                                  background: "rgba(7,8,12,0.7)",
                                  border: "1px dashed var(--pop-border-strong)",
                                }}
                              >
                                <textarea
                                  value={draftVal}
                                  onChange={(e) =>
                                    setDraftEdits((prev) => ({ ...prev, [card.id]: e.target.value }))
                                  }
                                  style={{
                                    width: "100%",
                                    minHeight: 78,
                                    border: "1px solid var(--pop-border)",
                                    borderRadius: 8,
                                    padding: "10px 12px",
                                    fontSize: 13.5,
                                    color: "#f3f4f6",
                                    background: "rgba(255,255,255,0.03)",
                                    marginBottom: 8,
                                  }}
                                />
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12, color: "var(--pop-muted)" }}>
                                  <span>
                                    Send this yourself, from your own account. Change it so it sounds
                                    like you.
                                  </span>
                                  <button
                                    type="button"
                                    className="pop-btn pop-btn-primary pop-btn-sm"
                                    onClick={() => {
                                      if (navigator.clipboard?.writeText) {
                                        void navigator.clipboard.writeText(draftVal);
                                      }
                                      showToast("Draft copied — personalize before sending.");
                                    }}
                                  >
                                    Copy draft
                                  </button>
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3 STEPS */}
        <section id="how" style={{ padding: "72px 0" }}>
          <div className="pop-container">
            <div style={{ maxWidth: 640, marginBottom: 34 }}>
              <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--pop-go)", marginBottom: 10 }}>
                How it works
              </div>
              <h2 style={{ fontSize: "clamp(28px, 3.8vw, 42px)", fontWeight: 700, letterSpacing: "-0.03em" }}>
                Three plain steps. Zero hype.
              </h2>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20 }}>
              {[
                {
                  num: "01",
                  title: "Describe your product",
                  desc: "Write 3 to 5 sentences and drop an optional website link. We turn it into customer-worded problem statements you can edit and approve.",
                },
                {
                  num: "02",
                  title: "See the proof",
                  desc: "We search public posts from the last 12 months, check exact quotes for real pain (1 to 5), and give you a blunt Go, Maybe, or Rethink verdict.",
                },
                {
                  num: "03",
                  title: "Start real conversations",
                  desc: "Get short, plain drafts for the top 20 people, send them yourself, hit your weekly goal of 10 conversations, and see which problem statements get replies.",
                },
              ].map((step) => (
                <div
                  key={step.num}
                  className="pop-bento-card"
                  onMouseMove={(e) => handleSpotlightMove(e, false)}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: "var(--pop-go-bg)",
                      border: "1px solid var(--pop-go-border)",
                      color: "var(--pop-go)",
                      display: "grid",
                      placeItems: "center",
                      fontFamily: "ui-monospace, monospace",
                      fontSize: 13,
                      fontWeight: 700,
                      marginBottom: 16,
                    }}
                  >
                    {step.num}
                  </div>
                  <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>{step.title}</h3>
                  <p style={{ fontSize: 14.5, color: "var(--pop-muted)" }}>{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* VERDICT RULES & PRIVACY */}
        <section id="verdict" style={{ padding: "72px 0" }}>
          <div className="pop-container" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 24 }}>
            <div className="pop-bento-card" onMouseMove={(e) => handleSpotlightMove(e, false)}>
              <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--pop-go)", marginBottom: 10 }}>
                Fixed rules in code
              </div>
              <h3 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>The verdict never flatters you.</h3>
              <p style={{ fontSize: 14.5, color: "var(--pop-muted)", marginBottom: 14 }}>
                AI never decides the verdict. A result counts as <strong style={{ color: "#fff" }}>strong</strong> only when it matches your problem, scores 4 or 5 on pain, and was posted within the last 365 days.
              </p>
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 15px", borderRadius: 11, background: "var(--pop-go-bg)", border: "1px solid var(--pop-go-border)", color: "#6ee7b7", fontSize: 14 }}>
                  <strong style={{ flexShrink: 0 }}>Go</strong>
                  <span style={{ fontFamily: "ui-monospace, monospace", textAlign: "right" }}>20+ strong results</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 15px", borderRadius: 11, background: "var(--pop-maybe-bg)", border: "1px solid var(--pop-maybe-border)", color: "#fde68a", fontSize: 14 }}>
                  <strong style={{ flexShrink: 0 }}>Maybe</strong>
                  <span style={{ fontFamily: "ui-monospace, monospace", textAlign: "right" }}>5 to 19 strong results</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 15px", borderRadius: 11, background: "var(--pop-rethink-bg)", border: "1px solid var(--pop-rethink-border)", color: "#fca5a5", fontSize: 14 }}>
                  <strong style={{ flexShrink: 0 }}>Rethink</strong>
                  <span style={{ fontFamily: "ui-monospace, monospace", textAlign: "right" }}>Fewer than 5 strong results</span>
                </div>
              </div>
            </div>

            <div className="pop-bento-card" onMouseMove={(e) => handleSpotlightMove(e, false)}>
              <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--pop-go)", marginBottom: 10 }}>
                Public data &amp; hard rules
              </div>
              <h3 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Built for real outreach, not spam.</h3>
              <ul style={{ listStyle: "none", display: "grid", gap: 12, marginTop: 16, fontSize: 14.5, color: "var(--pop-muted)" }}>
                <li><strong style={{ color: "#fff" }}>4 public sources only:</strong> Hacker News, GitHub Issues, Stack Exchange, and public web pages.</li>
                <li><strong style={{ color: "#fff" }}>Blocked domains:</strong> Never collects data from Reddit, LinkedIn, or X / Twitter.</li>
                <li><strong style={{ color: "#fff" }}>No emails or phone numbers:</strong> Stores only public text, URL, date, public name or username, and public profile URL.</li>
                <li><strong style={{ color: "#fff" }}>You stay in control:</strong> Short drafts under 80 words. We never send messages for you.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* PRICING */}
        <section id="pricing" style={{ padding: "72px 0 96px" }}>
          <div className="pop-container">
            <div style={{ maxWidth: 660, marginBottom: 34 }}>
              <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--pop-go)", marginBottom: 10 }}>
                Simple one-time pricing
              </div>
              <h2 style={{ fontSize: "clamp(28px, 3.8vw, 42px)", fontWeight: 700, letterSpacing: "-0.03em", marginBottom: 10 }}>
                No subscriptions. Pay only when a check is worth unlocking.
              </h2>
              <p style={{ fontSize: 16, color: "var(--pop-muted)" }}>
                Every new search gives you the honest verdict and top 3 proof cards free.
              </p>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20 }}>
              {[
                {
                  label: "FREE CHECK",
                  price: "$0",
                  note: "Test an idea before you pay a cent",
                  featured: false,
                  items: [
                    "Full honest verdict (Go / Maybe / Rethink)",
                    "Top 3 ranked proof cards",
                    "Editable customer problem statements",
                  ],
                },
                {
                  label: "PROOF PACK",
                  price: "$29",
                  note: "One-time · 1 search credit",
                  featured: true,
                  items: [
                    "Unlock every proof card for 1 search",
                    "Short outreach drafts for the top 20 people",
                    "Conversation tracker & What Worked report",
                  ],
                },
                {
                  label: "3 PACKS",
                  price: "$69",
                  note: "One-time · 3 search credits (save $18)",
                  featured: false,
                  items: [
                    "Unlock 3 full searches or problem pivots",
                    "All drafts, tracker, and reply-rate analytics",
                    "Search again with what worked loop",
                  ],
                },
              ].map((tier) => (
                <div
                  key={tier.label}
                  style={{
                    position: "relative",
                    background: tier.featured
                      ? "linear-gradient(180deg, rgba(16,185,129,0.12), rgba(14,16,23,0.96) 55%)"
                      : "var(--pop-card)",
                    border: tier.featured
                      ? "1px solid rgba(52,211,153,0.5)"
                      : "1px solid var(--pop-border)",
                    borderRadius: 20,
                    padding: 28,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  {tier.featured && (
                    <span
                      style={{
                        position: "absolute",
                        top: -12,
                        right: 20,
                        background: "linear-gradient(90deg, #10b981, #34d399)",
                        color: "#04130d",
                        fontSize: 11.5,
                        fontWeight: 700,
                        padding: "3px 11px",
                        borderRadius: 999,
                      }}
                    >
                      Most popular
                    </span>
                  )}
                  <div>
                    <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, color: tier.featured ? "var(--pop-go)" : "var(--pop-muted)" }}>
                      {tier.label}
                    </div>
                    <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: "-0.04em", margin: "10px 0 6px" }}>
                      {tier.price}
                    </div>
                    <div style={{ fontSize: 13.5, color: "var(--pop-muted)", marginBottom: 18 }}>
                      {tier.note}
                    </div>
                    <ul style={{ listStyle: "none", display: "grid", gap: 9, marginBottom: 24, fontSize: 14, color: "#d1d5db" }}>
                      {tier.items.map((it) => (
                        <li key={it}>✓ {it}</li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    className={`pop-btn ${tier.featured ? "pop-btn-primary" : "pop-btn-secondary"}`}
                    href="/login"
                  >
                    Start free check
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer style={{ borderTop: "1px solid var(--pop-border)", padding: "36px 0 52px", fontSize: 13.5, color: "var(--pop-muted)" }}>
        <div className="pop-container" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
          <div>
            <strong style={{ color: "#fff" }}>Proof of Pain</strong> · Public proof for founders before they build more.
          </div>
          <div style={{ display: "flex", gap: 20 }}>
            <Link href="/privacy" style={{ color: "#d1d5db", textDecoration: "underline", textUnderlineOffset: 3 }}>
              Privacy
            </Link>
            <Link href="/terms" style={{ color: "#d1d5db", textDecoration: "underline", textUnderlineOffset: 3 }}>
              Terms
            </Link>
          </div>
        </div>
      </footer>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            background: "#fff",
            color: "#07080c",
            padding: "11px 16px",
            borderRadius: 10,
            fontSize: 13.5,
            fontWeight: 600,
            boxShadow: "0 18px 40px rgba(0,0,0,0.45)",
            zIndex: 70,
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
