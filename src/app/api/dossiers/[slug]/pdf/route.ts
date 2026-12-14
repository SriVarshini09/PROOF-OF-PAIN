import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { generateDossierPdf, loadDossierBySlug } from "@/lib/dossiers";

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!slug || slug.length > 120) {
    return NextResponse.json({ error: "Invalid dossier slug" }, { status: 400 });
  }

  const db = getDb();
  const viewerCtx = await resolveActiveWorkspace(request, db);
  const result = await loadDossierBySlug(db, slug, {
    viewerWorkspaceId: viewerCtx.workspace?.id ?? null,
    incrementViews: false,
  });

  if (result.status === "not_found" || result.status === "forbidden") {
    return NextResponse.json({ error: "Dossier not found" }, { status: 404 });
  }

  const pdfBytes = generateDossierPdf(result.data);
  const safeFilename = `proof-of-pain-${slug.replace(/[^a-z0-9-_]/gi, "")}.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
