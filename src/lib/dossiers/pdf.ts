import type { DossierViewData } from "./service";

interface PdfLine {
  text: string;
  size: number;
  bold?: boolean;
  spacingAfter?: number;
}

const VERDICT_LABELS: Record<string, string> = {
  go: "GO (Funded Demand Verified)",
  go_hobby_risk: "GO (Hobby-Risk Warning)",
  maybe: "MAYBE (Moderate Signal)",
  rethink: "RETHINK (Low Demand)",
  partial_scan: "PARTIAL SCAN (Degraded Sources)",
};

function sanitizeAscii(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfString(input: string): string {
  return sanitizeAscii(input).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildDossierLines(data: DossierViewData): PdfLine[] {
  const lines: PdfLine[] = [];
  const verdictLabel = data.isExample
    ? data.scan.verdict?.toUpperCase()
    : (VERDICT_LABELS[data.scan.verdict ?? ""] ?? "PENDING");
  const generatedAt =
    (data.scan.completedAt ?? data.dossier.createdAt).toISOString().slice(0, 16).replace("T", " ") +
    " UTC";

  lines.push({
    text: data.whiteLabel ? "VALIDATION DOSSIER" : "PROOF OF PAIN - VALIDATION DOSSIER",
    size: 10,
    bold: true,
    spacingAfter: 6,
  });

  for (const wrapped of wrapText(data.product.name, 52)) {
    lines.push({ text: wrapped, size: 18, bold: true, spacingAfter: 4 });
  }

  lines.push({
    text: `Product URL: ${data.product.canonicalUrl}`,
    size: 9,
    spacingAfter: 2,
  });
  lines.push({
    text: data.isExample
      ? "OFFLINE EXAMPLE - Simulated quotes and metrics, not verified buyer demand."
      : `Artifact Slug: /dossier/${data.dossier.slug}   |   Verified Timestamp: ${generatedAt}`,
    size: 9,
    spacingAfter: 12,
  });

  // Verdict Section
  lines.push({
    text: "1. DETERMINISTIC VERDICT & BUDGET PROOF",
    size: 12,
    bold: true,
    spacingAfter: 4,
  });
  lines.push({
    text: `Verdict: ${verdictLabel}`,
    size: 11,
    bold: true,
    spacingAfter: 4,
  });
  lines.push({
    text: `Strong Matches (Pain >= 4, 90d): ${data.scan.strongCount}   |   With Budget Proof: ${data.scan.fundedCount}   |   Total ${data.isExample ? "Examples" : "Verified Proofs"}: ${data.evidence.length}`,
    size: 10,
    spacingAfter: 6,
  });
  lines.push({
    text: `Budget-Proof 2x2 Matrix: Funded Pain=${data.matrix.funded_pain}, Hobby Trap=${data.matrix.hobby_trap}, Quiet Budget=${data.matrix.quiet_budget}, Low Signal=${data.matrix.low_signal}`,
    size: 9,
    spacingAfter: 10,
  });

  // Source Health Audit
  const healthEntries = Object.values(data.scan.sourceHealthJson ?? {});
  if (healthEntries.length > 0) {
    lines.push({
      text: "2. SOURCE-HEALTH AUDIT (PUBLIC NON-SOCIAL VENUES ONLY)",
      size: 12,
      bold: true,
      spacingAfter: 4,
    });
    const summary = healthEntries
      .map((entry) => `${entry.source}: ${entry.status.toUpperCase()} (${entry.fetchedCount})`)
      .join(" | ");
    for (const wrapped of wrapText(summary, 86)) {
      lines.push({ text: wrapped, size: 9, spacingAfter: 2 });
    }
    lines.push({ text: "", size: 6, spacingAfter: 6 });
  }

  // Optional Anonymized Tracker Stats
  if (data.trackerStats) {
    lines.push({
      text: "3. ANONYMIZED OUTREACH CONVERSION STATS",
      size: 12,
      bold: true,
      spacingAfter: 4,
    });
    lines.push({
      text: `Tracked: ${data.trackerStats.totalTracked} | Sent: ${data.trackerStats.sent} | Replied: ${data.trackerStats.replied} (${data.trackerStats.replyRatePct}%) | Calls Booked: ${data.trackerStats.callBooked} | Paid: ${data.trackerStats.paid} (${data.trackerStats.conversionRatePct}%)`,
      size: 9,
      spacingAfter: 10,
    });
  }

  // Pain Theme Clusters
  if (data.painClusters.length > 0) {
    lines.push({ text: "PAIN THEME CLUSTERS", size: 12, bold: true, spacingAfter: 4 });
    for (const cluster of data.painClusters.slice(0, 6)) {
      const fundedPct = Math.round((cluster.fundedRatio ?? 0) * 100);
      lines.push({
        text: `- ${cluster.label} (${cluster.evidenceIdsJson.length} proofs, ${fundedPct}% funded)`,
        size: 10,
        bold: true,
        spacingAfter: 2,
      });
      for (const wrapped of wrapText(cluster.summary, 84)) {
        lines.push({ text: `  ${wrapped}`, size: 9, spacingAfter: 2 });
      }
      lines.push({ text: "", size: 4, spacingAfter: 4 });
    }
  }

  // Top Verified Verbatim Quotes
  lines.push({
    text: data.isExample ? "ILLUSTRATIVE QUOTES" : "VERIFIED VERBATIM BUYER QUOTES",
    size: 12,
    bold: true,
    spacingAfter: 6,
  });
  for (const item of data.evidence.slice(0, 15)) {
    const dateStr =
      item.publishedAt instanceof Date
        ? item.publishedAt.toISOString().slice(0, 10)
        : String(item.publishedAt).slice(0, 10);

    lines.push({
      text: `[Rank ${item.leadRank}] Pain ${item.painScore}/5 | Budget: ${item.budgetTier} | Source: ${item.source} | Date: ${dateStr}`,
      size: 9,
      bold: true,
      spacingAfter: 2,
    });

    for (const wrapped of wrapText(`"${item.verifiedQuote}"`, 84)) {
      lines.push({ text: wrapped, size: 9, spacingAfter: 2 });
    }

    if (item.budgetQuote) {
      for (const wrapped of wrapText(`Budget proof: "${item.budgetQuote}"`, 84)) {
        lines.push({ text: wrapped, size: 8, spacingAfter: 2 });
      }
    }

    if (!data.isExample)
      lines.push({ text: `Source: ${item.canonicalUrl}`, size: 8, spacingAfter: 8 });
  }

  lines.push({
    text: data.isExample
      ? "Example only. No live sources were checked."
      : "Compliance: Strictly public non-social sources. Zero private PII persisted. Every quote passed verbatim substring verification.",
    size: 8,
    spacingAfter: 4,
  });

  return lines;
}

/**
 * Generates a self-contained, multi-page PDF 1.4 document with zero native/browser dependencies.
 */
export function generateDossierPdf(data: DossierViewData): Uint8Array {
  const allLines = buildDossierLines(data);

  const pageWidth = 612; // Letter width (pt)
  const pageHeight = 792; // Letter height (pt)
  const marginLeft = 48;
  const marginTop = 744;
  const marginBottom = 52;

  // Paginate lines into page content streams
  const pageStreams: string[] = [];
  let currentCommands: string[] = [];
  let cursorY = marginTop;
  const finishPage = () => {
    if (data.isExample)
      currentCommands.push(
        `BT /F2 10 Tf ${marginLeft} 30 Td (OFFLINE EXAMPLE - NOT VERIFIED DEMAND) Tj ET`
      );
    pageStreams.push(currentCommands.join("\n"));
  };

  for (const line of allLines) {
    const lineHeight = line.size + 4 + (line.spacingAfter ?? 0);
    if (cursorY - lineHeight < marginBottom && currentCommands.length > 0) {
      finishPage();
      currentCommands = [];
      cursorY = marginTop;
    }

    if (line.text.length > 0) {
      const fontKey = line.bold ? "/F2" : "/F1";
      currentCommands.push(
        `BT ${fontKey} ${line.size} Tf ${marginLeft} ${cursorY} Td (${escapePdfString(line.text)}) Tj ET`
      );
    }
    cursorY -= lineHeight;
  }

  if (currentCommands.length > 0 || pageStreams.length === 0) {
    finishPage();
  }

  // Assemble PDF objects:
  // 1: Catalog, 2: Pages, 3: Helvetica (/F1), 4: Helvetica-Bold (/F2),
  // then pairs of (Page, Content) objects starting at 5.
  const objects: string[] = [];
  const pageObjectIds: number[] = [];

  objects.push(""); // placeholder 1 (Catalog)
  objects.push(""); // placeholder 2 (Pages)
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  for (const stream of pageStreams) {
    const pageObjId = objects.length + 1;
    const contentObjId = pageObjId + 1;
    pageObjectIds.push(pageObjId);

    const streamBytes = Buffer.byteLength(stream, "utf8");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>`
    );
    objects.push(`<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream`);
  }

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjectIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}
