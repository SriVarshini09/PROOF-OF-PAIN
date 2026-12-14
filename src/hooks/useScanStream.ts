"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import type {
  Competitor,
  Conversation,
  Dossier,
  HomepageAudit,
  InferredIcp,
  OutreachDraft,
  PainCluster,
  ProblemStatement,
  SourceHealthEntry,
} from "@/db/schema";
import type { PlanTier } from "@/lib/billing/plans";
import type { BudgetTier, IntentType } from "@/lib/scoring/leadRank";
import { computeBudgetProofMatrix, type BudgetProofMatrixSummary } from "@/lib/scoring/matrix";
import type { VerdictCode } from "@/lib/scoring/verdict";

export interface StreamedScan {
  id: string;
  productId: string;
  status: "draft" | "queued" | "running" | "completed" | "partial" | "failed";
  sourceHealthJson: Record<string, SourceHealthEntry>;
  isPartial: boolean;
  verdict: VerdictCode | null;
  strongCount: number;
  fundedCount: number;
  costCents: number;
  completedAt: string | null;
  createdAt: string;
}

export interface StreamedProduct {
  id: string;
  name: string;
  canonicalUrl: string;
  inferredIcpJson: InferredIcp | null;
}

export interface StreamedEvidenceItem {
  id: string;
  scanId: string;
  problemStatementId: string | null;
  source: string;
  canonicalUrl: string;
  authorHandle: string | null;
  authorPublicLink: string | null;
  publishedAt: string;
  excerptClean: string;
  verifiedQuote: string;
  painScore: number;
  budgetTier: BudgetTier;
  budgetQuote: string | null;
  intentType: IntentType;
  leadRank: number;
}

export interface ScanStreamData {
  scan: StreamedScan | null;
  product: StreamedProduct | null;
  competitors: Competitor[];
  problemStatements: ProblemStatement[];
  evidence: StreamedEvidenceItem[];
  painClusters: PainCluster[];
  homepageAudit: HomepageAudit | null;
  outreachDrafts: Record<string, OutreachDraft[]>;
  conversations: Record<string, Conversation>;
  dossier: Dossier | null;
  workspacePlanTier: PlanTier;
  matrix: BudgetProofMatrixSummary;
  isLoading: boolean;
  error: string | null;
  streamMode: "realtime" | "polling" | "idle";
  refresh: () => Promise<void>;
  setEvidenceDrafts: (evidenceId: string, drafts: OutreachDraft[]) => void;
  setEvidenceConversation: (evidenceId: string, conversation: Conversation) => void;
  setDossier: (dossier: Dossier | null) => void;
}

interface ScanApiResponse {
  scan: StreamedScan;
  product: StreamedProduct | null;
  competitors: Competitor[];
  problemStatements: ProblemStatement[];
  evidence: StreamedEvidenceItem[];
  painClusters?: PainCluster[];
  homepageAudit?: HomepageAudit | null;
  outreachDrafts?: Record<string, OutreachDraft[]>;
  conversations?: Record<string, Conversation>;
  dossier?: Dossier | null;
  workspacePlanTier?: PlanTier;
}

const TERMINAL_STATUSES = new Set(["completed", "partial", "failed"]);
const POLL_INTERVAL_MS = 2500;

let cachedSupabaseBrowserClient: SupabaseClient | null | undefined;

function getSupabaseBrowserClient(): SupabaseClient | null {
  if (cachedSupabaseBrowserClient !== undefined) {
    return cachedSupabaseBrowserClient;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    cachedSupabaseBrowserClient = null;
    return null;
  }

  cachedSupabaseBrowserClient = createClient(url, anonKey, {
    auth: { persistSession: false },
  });
  return cachedSupabaseBrowserClient;
}

function mapEvidenceRowFromRealtime(row: Record<string, unknown>): StreamedEvidenceItem {
  return {
    id: String(row.id),
    scanId: String(row.scan_id),
    problemStatementId: row.problem_statement_id ? String(row.problem_statement_id) : null,
    source: String(row.source),
    canonicalUrl: String(row.canonical_url),
    authorHandle: row.author_handle ? String(row.author_handle) : null,
    authorPublicLink: row.author_public_link ? String(row.author_public_link) : null,
    publishedAt: String(row.published_at),
    excerptClean: String(row.excerpt_clean ?? ""),
    verifiedQuote: String(row.verified_quote ?? ""),
    painScore: Number(row.pain_score ?? 0),
    budgetTier: (row.budget_tier as BudgetTier) ?? "none",
    budgetQuote: row.budget_quote ? String(row.budget_quote) : null,
    intentType: (row.intent_type as IntentType) ?? "other",
    leadRank: Number(row.lead_rank ?? 0),
  };
}

function mapScanRowFromRealtime(
  row: Record<string, unknown>,
  prev: StreamedScan | null
): StreamedScan {
  return {
    id: String(row.id ?? prev?.id ?? ""),
    productId: String(row.product_id ?? prev?.productId ?? ""),
    status: (row.status as StreamedScan["status"]) ?? prev?.status ?? "running",
    sourceHealthJson:
      (row.source_health_json as Record<string, SourceHealthEntry>) ?? prev?.sourceHealthJson ?? {},
    isPartial: Boolean(row.is_partial ?? prev?.isPartial ?? false),
    verdict: (row.verdict as VerdictCode | null) ?? prev?.verdict ?? null,
    strongCount: Number(row.strong_count ?? prev?.strongCount ?? 0),
    fundedCount: Number(row.funded_count ?? prev?.fundedCount ?? 0),
    costCents: Number(row.cost_cents ?? prev?.costCents ?? 0),
    completedAt: row.completed_at ? String(row.completed_at) : (prev?.completedAt ?? null),
    createdAt: String(row.created_at ?? prev?.createdAt ?? new Date().toISOString()),
  };
}

async function fetchScanApi(scanId: string): Promise<ScanApiResponse> {
  const response = await fetch(`/api/scans/${encodeURIComponent(scanId)}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error ?? `Failed to load scan (HTTP ${response.status})`);
  }
  return (await response.json()) as ScanApiResponse;
}

export function useScanStream(scanId: string): ScanStreamData {
  const [scan, setScan] = useState<StreamedScan | null>(null);
  const [product, setProduct] = useState<StreamedProduct | null>(null);
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [problemStatements, setProblemStatements] = useState<ProblemStatement[]>([]);
  const [evidence, setEvidence] = useState<StreamedEvidenceItem[]>([]);
  const [painClusters, setPainClusters] = useState<PainCluster[]>([]);
  const [homepageAudit, setHomepageAudit] = useState<HomepageAudit | null>(null);
  const [outreachDrafts, setOutreachDrafts] = useState<Record<string, OutreachDraft[]>>({});
  const [conversations, setConversations] = useState<Record<string, Conversation>>({});
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [workspacePlanTier, setWorkspacePlanTier] = useState<PlanTier>("free");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [streamMode, setStreamMode] = useState<"realtime" | "polling" | "idle">(() =>
    getSupabaseBrowserClient() ? "realtime" : "polling"
  );
  const statusRef = useRef<string | null>(null);

  const applySnapshot = useCallback((data: ScanApiResponse) => {
    setScan(data.scan);
    statusRef.current = data.scan.status;
    setProduct(data.product);
    setCompetitors(data.competitors ?? []);
    setProblemStatements(data.problemStatements ?? []);
    setEvidence(data.evidence ?? []);
    setPainClusters(data.painClusters ?? []);
    setHomepageAudit(data.homepageAudit ?? null);
    setOutreachDrafts(data.outreachDrafts ?? {});
    setConversations(data.conversations ?? {});
    setDossier(data.dossier ?? null);
    setWorkspacePlanTier(data.workspacePlanTier ?? "free");
    setError(null);
    if (TERMINAL_STATUSES.has(data.scan.status)) {
      setStreamMode("idle");
    }
  }, []);

  const setEvidenceDrafts = useCallback((evidenceId: string, drafts: OutreachDraft[]) => {
    setOutreachDrafts((prev) => ({ ...prev, [evidenceId]: drafts }));
  }, []);

  const setEvidenceConversation = useCallback((evidenceId: string, conversation: Conversation) => {
    setConversations((prev) => ({ ...prev, [evidenceId]: conversation }));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchScanApi(scanId);
      applySnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load scan");
    } finally {
      setIsLoading(false);
    }
  }, [scanId, applySnapshot]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const data = await fetchScanApi(scanId);
        if (active) {
          applySnapshot(data);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Unable to load scan");
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [scanId, applySnapshot]);

  useEffect(() => {
    if (!scanId) return;

    const supabase = getSupabaseBrowserClient();
    let channel: RealtimeChannel | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const startPolling = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (statusRef.current && TERMINAL_STATUSES.has(statusRef.current)) {
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
          setStreamMode("idle");
          return;
        }
        void fetchScanApi(scanId)
          .then((data) => {
            applySnapshot(data);
          })
          .catch(() => {
            // Keep polling on transient error
          });
      }, POLL_INTERVAL_MS);
    };

    if (supabase) {
      channel = supabase
        .channel(`scan-stream-${scanId}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "scans",
            filter: `id=eq.${scanId}`,
          },
          (payload) => {
            const nextRow = payload.new as Record<string, unknown>;
            setScan((prev) => {
              const mapped = mapScanRowFromRealtime(nextRow, prev);
              statusRef.current = mapped.status;
              return mapped;
            });
            if (TERMINAL_STATUSES.has(String(nextRow.status ?? ""))) {
              void fetchScanApi(scanId)
                .then(applySnapshot)
                .catch(() => {});
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "evidence_items",
            filter: `scan_id=eq.${scanId}`,
          },
          (payload) => {
            const incoming = mapEvidenceRowFromRealtime(payload.new as Record<string, unknown>);
            setEvidence((prev) => {
              if (prev.some((item) => item.id === incoming.id)) {
                return prev;
              }
              return [...prev, incoming].sort((a, b) => b.leadRank - a.leadRank);
            });
          }
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setStreamMode("polling");
            startPolling();
          }
        });
    } else {
      startPolling();
    }

    return () => {
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
      if (pollTimer) {
        clearInterval(pollTimer);
      }
    };
  }, [scanId, applySnapshot]);

  const matrix = computeBudgetProofMatrix(evidence);

  return {
    scan,
    product,
    competitors,
    problemStatements,
    evidence,
    painClusters,
    homepageAudit,
    outreachDrafts,
    conversations,
    dossier,
    workspacePlanTier,
    matrix,
    isLoading,
    error,
    streamMode,
    refresh,
    setEvidenceDrafts,
    setEvidenceConversation,
    setDossier,
  };
}
