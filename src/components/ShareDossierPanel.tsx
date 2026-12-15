"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Download, ExternalLink, Globe, Loader2, Lock, Share2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Dossier } from "@/db/schema";

interface ShareDossierPanelProps {
  scanId: string;
  initialDossier: Dossier | null;
  canShareDossier: boolean;
  onDossierChange?: (dossier: Dossier) => void;
}

export function ShareDossierPanel({
  scanId,
  initialDossier,
  canShareDossier,
  onDossierChange,
}: ShareDossierPanelProps) {
  const [dossier, setDossier] = useState<Dossier | null>(initialDossier);
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateOrFetch = async () => {
    setError(null);
    setIsBusy(true);
    try {
      const res = await fetch(`/api/scans/${encodeURIComponent(scanId)}/dossier`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: canShareDossier, includeTrackerStats: false }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        dossier?: Dossier;
        error?: string;
      };
      if (!res.ok || !payload.dossier) {
        throw new Error(payload.error ?? "Unable to create Validation Dossier");
      }
      setDossier(payload.dossier);
      onDossierChange?.(payload.dossier);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create dossier");
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggle = async (patch: { isPublic?: boolean; includeTrackerStats?: boolean }) => {
    if (!dossier) return;
    setError(null);
    setIsBusy(true);
    try {
      const res = await fetch(`/api/dossiers/${encodeURIComponent(dossier.slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        dossier?: Dossier;
        error?: string;
      };
      if (!res.ok || !payload.dossier) {
        throw new Error(payload.error ?? "Unable to update dossier settings");
      }
      setDossier(payload.dossier);
      onDossierChange?.(payload.dossier);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update dossier");
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyLink = async () => {
    if (!dossier) return;
    const shareUrl = `${window.location.origin}/dossier/${dossier.slug}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setIsOpen((prev) => !prev);
          if (!dossier && !isOpen) {
            void handleCreateOrFetch();
          }
        }}
      >
        <Share2 className="size-4" />
        Share Validation Dossier
      </Button>

      {isOpen ? (
        <Card className="border-primary/20">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Shareable Validation Dossier</CardTitle>
                <CardDescription>
                  Publish a timestamped proof artifact with dynamic OG preview card and PDF export.
                </CardDescription>
              </div>
              {dossier ? (
                <Badge variant={dossier.isPublic ? "default" : "secondary"}>
                  {dossier.isPublic ? (
                    <>
                      <Globe className="mr-1 size-3" /> Public
                    </>
                  ) : (
                    <>
                      <Lock className="mr-1 size-3" /> Private
                    </>
                  )}
                </Badge>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!canShareDossier ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <span>
                  Public Validation Dossiers require the <strong>Validation Pack ($29)</strong> or
                  higher. You can still preview &amp; download a private PDF.
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link href="/pricing">Upgrade Plan</Link>
                </Button>
              </div>
            ) : null}

            {isBusy && !dossier ? (
              <div className="text-muted-foreground flex items-center gap-2 text-xs">
                <Loader2 className="size-4 animate-spin" />
                Preparing dossier link…
              </div>
            ) : dossier ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
                    <div>
                      <div className="font-medium">Public read-only link</div>
                      <div className="text-muted-foreground">
                        Anyone with the link can view verified quotes
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={dossier.isPublic}
                      disabled={isBusy || (!canShareDossier && !dossier.isPublic)}
                      onChange={(e) => void handleToggle({ isPublic: e.target.checked })}
                      className="size-4"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-xs">
                    <div>
                      <div className="font-medium">Include anonymized tracker stats</div>
                      <div className="text-muted-foreground">
                        Show reply &amp; paid conversion rates (zero PII)
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={dossier.includeTrackerStats}
                      disabled={isBusy}
                      onChange={(e) => void handleToggle({ includeTrackerStats: e.target.checked })}
                      className="size-4"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <code className="bg-secondary flex-1 truncate rounded-md px-3 py-1.5 text-xs">
                    /dossier/{dossier.slug}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleCopyLink()}
                  >
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {copied ? "Copied" : "Copy Link"}
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/dossier/${dossier.slug}`} target="_blank">
                      <ExternalLink className="size-4" />
                      Open
                    </Link>
                  </Button>
                  <Button asChild size="sm">
                    <a href={`/api/dossiers/${encodeURIComponent(dossier.slug)}/pdf`}>
                      <Download className="size-4" />
                      Download PDF
                    </a>
                  </Button>
                </div>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => void handleCreateOrFetch()}
                disabled={isBusy}
              >
                Create Validation Dossier
              </Button>
            )}

            {error ? (
              <p role="alert" className="text-xs text-red-700">
                {error}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
