"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Plus, Trash2, Sparkles } from "lucide-react";
import type { InferredIcp } from "@/db/schema";
import { OUTREACH_TONES, type OutreachTone } from "@/lib/validation/scanSchemas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface EditableProblem {
  id?: string;
  statement: string;
  searchPhrasesText: string;
}

const TONE_LABELS: Record<OutreachTone, { label: string; desc: string }> = {
  helpful_direct: {
    label: "Helpful & Direct",
    desc: "Plain-spoken, zero fluff, answers the thread first.",
  },
  technical_peer: {
    label: "Technical Peer",
    desc: "Engineer-to-engineer precision with concrete implementation detail.",
  },
  founder_casual: {
    label: "Founder Casual",
    desc: "Warm, concise builder tone suited for HN and Indie Hackers.",
  },
  concise_exec: {
    label: "Concise Executive",
    desc: "ROI-focused, brief, respects VP/CTO time.",
  },
};

export default function ScanProblemsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: scanId } = use(params);
  const router = useRouter();

  const [productName, setProductName] = useState("");
  const [icp, setIcp] = useState<InferredIcp>({
    targetRole: "",
    companySize: "",
    category: "",
    coreValueProp: "",
    painHypotheses: [],
  });
  const [problems, setProblems] = useState<EditableProblem[]>([]);
  const [tone, setTone] = useState<OutreachTone>("helpful_direct");
  const [isLoading, setIsLoading] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/scans/${encodeURIComponent(scanId)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`Failed to load scan (HTTP ${res.status})`);
        }
        const data = (await res.json()) as {
          product?: { name: string; inferredIcpJson: InferredIcp | null };
          problemStatements?: Array<{
            id: string;
            statement: string;
            searchPhrasesJson: string[];
          }>;
        };

        if (!active) return;
        setProductName(data.product?.name ?? "Your Product");
        if (data.product?.inferredIcpJson) {
          setIcp(data.product.inferredIcpJson);
          if (
            data.product.inferredIcpJson.outreachTone &&
            OUTREACH_TONES.includes(data.product.inferredIcpJson.outreachTone as OutreachTone)
          ) {
            setTone(data.product.inferredIcpJson.outreachTone as OutreachTone);
          }
        }
        setProblems(
          (data.problemStatements ?? []).map((p) => ({
            id: p.id,
            statement: p.statement,
            searchPhrasesText: (p.searchPhrasesJson ?? []).join(", "),
          }))
        );
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Unable to load problems");
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [scanId]);

  const addProblem = () => {
    if (problems.length >= 5) return;
    setProblems((prev) => [...prev, { statement: "", searchPhrasesText: "" }]);
  };

  const removeProblem = (idx: number) => {
    if (problems.length <= 1) return;
    setProblems((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateProblem = (idx: number, patch: Partial<EditableProblem>) => {
    setProblems((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleSaveAndRun = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const formattedProblems = problems.map((p) => ({
      ...(p.id ? { id: p.id } : {}),
      statement: p.statement.trim(),
      searchPhrases: p.searchPhrasesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    }));

    if (
      formattedProblems.length === 0 ||
      formattedProblems.some((p) => p.statement.length < 5 || p.searchPhrases.length === 0)
    ) {
      setError("Each problem statement needs at least 5 characters and one search phrase.");
      return;
    }

    setIsRunning(true);
    try {
      const patchRes = await fetch(`/api/scans/${encodeURIComponent(scanId)}/problems`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          icp,
          problems: formattedProblems,
          tone,
        }),
      });

      if (!patchRes.ok) {
        const errData = (await patchRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error ?? `Failed to save problems (HTTP ${patchRes.status})`);
      }

      const runRes = await fetch(`/api/scans/${encodeURIComponent(scanId)}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          forceFresh: new URLSearchParams(window.location.search).get("fresh") === "1",
        }),
      });
      if (!runRes.ok) {
        const errData = (await runRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error ?? `Failed to trigger scan (HTTP ${runRes.status})`);
      }

      const result = await runRes.json();
      router.push(`/app/search/${encodeURIComponent(result.scanId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run scan");
      setIsRunning(false);
    }
  };

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center gap-2 py-20 text-sm">
        <Loader2 className="size-4 animate-spin" />
        Loading extracted ICP and problem statements…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-2">
        <Badge variant="secondary">Step 2 of 3 · Review ICP &amp; Search Phrases</Badge>
        <h1 className="text-3xl font-bold tracking-tight">{productName}</h1>
        <p className="text-muted-foreground text-sm">
          Tune your inferred Ideal Customer Profile and 1–5 buyer problem statements. Search phrases
          drive all 4 public non-social discovery connectors.
        </p>
      </div>

      <form onSubmit={handleSaveAndRun} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4" />
              Inferred Ideal Customer Profile
            </CardTitle>
            <CardDescription>Edit any field to sharpen scoring relevance.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="icp-role" className="text-xs font-medium">
                Target Role
              </label>
              <input
                id="icp-role"
                type="text"
                value={icp.targetRole}
                onChange={(e) => setIcp((prev) => ({ ...prev, targetRole: e.target.value }))}
                className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="icp-size" className="text-xs font-medium">
                Company Size
              </label>
              <input
                id="icp-size"
                type="text"
                value={icp.companySize}
                onChange={(e) => setIcp((prev) => ({ ...prev, companySize: e.target.value }))}
                className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="icp-category" className="text-xs font-medium">
                Category
              </label>
              <input
                id="icp-category"
                type="text"
                value={icp.category}
                onChange={(e) => setIcp((prev) => ({ ...prev, category: e.target.value }))}
                className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="icp-valueprop" className="text-xs font-medium">
                Core Value Proposition
              </label>
              <textarea
                id="icp-valueprop"
                rows={2}
                value={icp.coreValueProp}
                onChange={(e) => setIcp((prev) => ({ ...prev, coreValueProp: e.target.value }))}
                className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm outline-none"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base">Problem Statements (1–5)</CardTitle>
              <CardDescription>
                Separate search phrases with commas. Use real buyer wording rather than marketing
                copy.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addProblem}
              disabled={problems.length >= 5}
            >
              <Plus className="size-4" />
              Add Problem
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {problems.map((problem, idx) => (
              <div key={idx} className="space-y-3 rounded-lg border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wide uppercase">
                    Problem #{idx + 1}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeProblem(idx)}
                    disabled={problems.length <= 1}
                  >
                    <Trash2 className="size-3.5" />
                    Remove
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Problem Statement</label>
                  <input
                    type="text"
                    value={problem.statement}
                    onChange={(e) => updateProblem(idx, { statement: e.target.value })}
                    placeholder="What painful operational bottleneck is the buyer experiencing?"
                    className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Search Phrases (comma-separated)</label>
                  <input
                    type="text"
                    value={problem.searchPhrasesText}
                    onChange={(e) => updateProblem(idx, { searchPhrasesText: e.target.value })}
                    placeholder="e.g., migrating off datadog, datadog bill too high, open source alternative"
                    className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Outreach Tone</CardTitle>
            <CardDescription>
              Saved with this scan for downstream thread-safe outreach drafts.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {OUTREACH_TONES.map((option) => {
              const meta = TONE_LABELS[option];
              const selected = tone === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setTone(option)}
                  className={`rounded-lg border p-3 text-left transition ${
                    selected
                      ? "border-primary bg-secondary/70 ring-primary ring-1"
                      : "hover:bg-secondary/40"
                  }`}
                >
                  <div className="text-sm font-semibold">{meta.label}</div>
                  <div className="text-muted-foreground mt-0.5 text-xs">{meta.desc}</div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-3">
          <Button type="submit" size="lg" disabled={isRunning}>
            {isRunning ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Queueing Discovery Scan…
              </>
            ) : (
              <>
                Run Scan
                <ArrowRight className="size-4" />
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
