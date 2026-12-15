"use client";

import { useState } from "react";
import { Check, Copy, Edit3, Loader2, RefreshCw, Save, Sparkles, X } from "lucide-react";
import type { OutreachDraft } from "@/db/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OUTREACH_TONES, type OutreachTone } from "@/lib/validation/scanSchemas";

const TONE_LABELS: Record<OutreachTone, string> = {
  helpful_direct: "Helpful & Direct",
  technical_peer: "Technical Peer",
  founder_casual: "Founder Casual",
  concise_exec: "Concise Exec",
};

interface OutreachDraftPanelProps {
  evidenceId: string;
  authorPublicLink: string | null;
  drafts: OutreachDraft[];
  defaultTone?: string;
  onDraftsUpdated: (evidenceId: string, drafts: OutreachDraft[]) => void;
}

export function OutreachDraftPanel({
  evidenceId,
  authorPublicLink,
  drafts,
  defaultTone = "helpful_direct",
  onDraftsUpdated,
}: OutreachDraftPanelProps) {
  const [activeMode, setActiveMode] = useState<"public_reply" | "direct_note">("public_reply");
  const [selectedTone, setSelectedTone] = useState<string>(defaultTone);
  const [isEditing, setIsEditing] = useState(false);
  const [editBody, setEditBody] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const publicDraft = drafts.find((d) => d.mode === "public_reply") ?? null;
  const directDraft = drafts.find((d) => d.mode === "direct_note") ?? null;
  const activeDraft = activeMode === "public_reply" ? publicDraft : directDraft;
  const hasPublicLink = Boolean(authorPublicLink && authorPublicLink.trim().length > 0);

  const handleCopy = async (draft: OutreachDraft) => {
    try {
      await navigator.clipboard.writeText(draft.body);
      setCopiedId(draft.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError("Clipboard copy failed. Select and copy manually.");
    }
  };

  const handleStartEdit = () => {
    if (!activeDraft) return;
    setEditBody(activeDraft.body);
    setIsEditing(true);
    setError(null);
  };

  const handleSaveEdit = async () => {
    if (!activeDraft) return;
    setIsSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/drafts/${encodeURIComponent(activeDraft.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: editBody, tone: selectedTone }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        draft?: OutreachDraft;
        error?: string;
      };
      if (!res.ok || !payload.draft) {
        throw new Error(payload.error ?? "Failed to save draft edit");
      }
      const nextDrafts = drafts.map((d) => (d.id === payload.draft!.id ? payload.draft! : d));
      onDraftsUpdated(evidenceId, nextDrafts);
      setIsEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save draft");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/evidence/${encodeURIComponent(evidenceId)}/drafts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tone: selectedTone,
          mode: activeMode,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        drafts?: OutreachDraft[];
        error?: string;
      };
      if (!res.ok || !payload.drafts) {
        throw new Error(payload.error ?? "Failed to regenerate draft");
      }
      onDraftsUpdated(evidenceId, payload.drafts);
      setIsEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to regenerate draft");
    } finally {
      setIsRegenerating(false);
    }
  };

  return (
    <div className="bg-secondary/35 space-y-3 rounded-lg border p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveMode("public_reply");
              setIsEditing(false);
            }}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              activeMode === "public_reply"
                ? "bg-primary text-primary-foreground"
                : "bg-background hover:bg-secondary text-muted-foreground border"
            }`}
          >
            Public Helpful Reply (Zero Pitch)
          </button>
          <button
            type="button"
            disabled={!hasPublicLink}
            onClick={() => {
              setActiveMode("direct_note");
              setIsEditing(false);
            }}
            title={
              hasPublicLink
                ? "Warm 1:1 note using public bio link"
                : "Unavailable: author has no public bio/website link"
            }
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              activeMode === "direct_note"
                ? "bg-primary text-primary-foreground"
                : hasPublicLink
                  ? "bg-background hover:bg-secondary text-muted-foreground border"
                  : "bg-muted text-muted-foreground/60 cursor-not-allowed border"
            }`}
          >
            Warm Direct Note
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedTone}
            onChange={(e) => setSelectedTone(e.target.value)}
            aria-label="Outreach tone"
            className="border-input bg-background rounded-md border px-2 py-1 text-xs"
          >
            {OUTREACH_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {TONE_LABELS[tone]}
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleRegenerate}
            disabled={isRegenerating || (activeMode === "direct_note" && !hasPublicLink)}
          >
            {isRegenerating ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            {activeDraft ? "Regenerate" : "Generate Draft"}
          </Button>
        </div>
      </div>

      {!hasPublicLink && activeMode === "public_reply" ? (
        <p className="text-muted-foreground text-[11px]">
          Warm Direct Note is omitted because this author has no public bio/website link
          (draft-only, zero private PII).
        </p>
      ) : null}

      {activeDraft?.threadContextSummary ? (
        <div className="bg-background/80 text-muted-foreground rounded-md border px-2.5 py-1.5 text-[11px]">
          <span className="text-foreground font-medium">Thread-aware context: </span>
          {activeDraft.threadContextSummary}
        </div>
      ) : null}

      {error ? (
        <p className="text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {activeDraft ? (
        isEditing ? (
          <div className="space-y-2">
            <textarea
              rows={5}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="border-input bg-background w-full rounded-md border p-2.5 text-sm leading-relaxed outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setIsEditing(false)}
                disabled={isSaving}
              >
                <X className="size-3.5" />
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleSaveEdit} disabled={isSaving}>
                {isSaving ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Save className="size-3.5" />
                )}
                Save Edit
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="bg-background rounded-md border p-3 text-sm leading-relaxed whitespace-pre-wrap">
              {activeDraft.body}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px]">
                <Badge variant="outline">{activeDraft.wordCount} words</Badge>
                {activeDraft.editedByUser ? <Badge variant="secondary">Edited by you</Badge> : null}
              </div>
              <div className="flex items-center gap-1.5">
                <Button type="button" size="sm" variant="outline" onClick={handleStartEdit}>
                  <Edit3 className="size-3.5" />
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleCopy(activeDraft)}
                >
                  {copiedId === activeDraft.id ? (
                    <>
                      <Check className="size-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" />
                      Copy Draft
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="text-muted-foreground flex items-center justify-between rounded-md border border-dashed p-3 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="size-3.5" />
            No draft generated yet for this mode.
          </span>
        </div>
      )}
    </div>
  );
}
