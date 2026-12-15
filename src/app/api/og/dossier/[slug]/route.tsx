import { ImageResponse } from "next/og";
import { getDb } from "@/db";
import { loadDossierBySlug } from "@/lib/dossiers";

export const runtime = "nodejs";

const VERDICT_OG_META: Record<string, { label: string; accent: string; bg: string }> = {
  go: { label: "GO", accent: "#10b981", bg: "#064e3b" },
  go_hobby_risk: { label: "GO · HOBBY RISK", accent: "#f59e0b", bg: "#78350f" },
  maybe: { label: "MAYBE", accent: "#38bdf8", bg: "#0c4a6e" },
  rethink: { label: "RETHINK", accent: "#f87171", bg: "#7f1d1d" },
  partial_scan: { label: "PARTIAL SCAN", accent: "#fbbf24", bg: "#78350f" },
};

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;

  let isExample = false;
  let productName = "Validation Dossier";
  let verdictKey = "go";
  let strongCount = 0;
  let fundedCount = 0;
  let whiteLabel = false;

  try {
    let db = null;
    try {
      db = getDb();
    } catch {
      db = null;
    }
    const loaded = await loadDossierBySlug(db, slug, { incrementViews: false });
    if (loaded.status === "ok") {
      isExample = Boolean(loaded.data.isExample);
      productName = loaded.data.product.name;
      verdictKey = loaded.data.scan.verdict ?? "maybe";
      strongCount = loaded.data.scan.strongCount;
      fundedCount = loaded.data.scan.fundedCount;
      whiteLabel = loaded.data.whiteLabel;
    }
  } catch {
    // Graceful fallback when DB is unavailable
  }

  const meta = VERDICT_OG_META[verdictKey] ?? VERDICT_OG_META.maybe!;
  const headline =
    fundedCount > 0
      ? `${meta.label}: ${fundedCount} Funded Pain Proofs in 90 Days`
      : `${meta.label}: ${strongCount} Strong Pain Proofs in 90 Days`;

  return new ImageResponse(
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "56px 64px",
        background: "linear-gradient(135deg, #09090b 0%, #18181b 60%, #0f172a 100%)",
        color: "#fafafa",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "10px",
              background: "#fafafa",
              color: "#09090b",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 800,
              fontSize: "20px",
            }}
          >
            {whiteLabel ? "VD" : "PP"}
          </div>
          <div style={{ fontSize: "24px", fontWeight: 700, letterSpacing: "-0.02em" }}>
            {isExample
              ? "Offline example dossier"
              : whiteLabel
                ? "Validation Dossier"
                : "Proof of Pain · Validation Dossier"}
          </div>
        </div>

        <div
          style={{
            padding: "10px 22px",
            borderRadius: "999px",
            background: meta.bg,
            border: `2px solid ${meta.accent}`,
            color: meta.accent,
            fontSize: "20px",
            fontWeight: 800,
            letterSpacing: "0.04em",
          }}
        >
          {meta.label}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        <div style={{ fontSize: "28px", color: "#a1a1aa", fontWeight: 600 }}>{productName}</div>
        <div
          style={{
            fontSize: "58px",
            fontWeight: 800,
            lineHeight: 1.08,
            letterSpacing: "-0.03em",
            color: "#ffffff",
          }}
        >
          {headline}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1px solid #27272a",
          paddingTop: "24px",
          fontSize: "20px",
          color: "#a1a1aa",
        }}
      >
        <div style={{ display: "flex", gap: "36px" }}>
          <span>Strong Matches: {strongCount}</span>
          <span>Budget Proof: {fundedCount}</span>
        </div>
        <div>
          {isExample
            ? "Illustrative data · Not verified demand"
            : "Public Non-Social Venues · Verbatim Quote Lock"}
        </div>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
    }
  );
}
