import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { generateDossierPdf, loadDossierBySlug } from "@/lib/dossiers";

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!slug || slug.length > 120) {
    return NextResponse.json({ error: "Invalid dossier slug" }, { status: 400 });
  }

  let db = null;
  let viewerWorkspaceId: string | null = null;
  try {
    db = getDb();
    const viewerCtx = await resolveActiveWorkspace(request, db);
    viewerWorkspaceId = viewerCtx.workspace?.id ?? null;
  } catch {
    db = null;
  }
  const result = await loadDossierBySlug(db, slug, {
    viewerWorkspaceId,
    incrementViews: false,
  });

  if (result.status === "not_found" || result.status === "forbidden") {
    return NextResponse.json({ error: "Dossier not found" }, { status: 404 });
  }

  const pdfBytes = generateDossierPdf(result.data);
  const safeFilename = `proof-of-pain-${result.data.isExample ? "example-" : ""}${slug.replace(/[^a-z0-9-_]/gi, "")}.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
