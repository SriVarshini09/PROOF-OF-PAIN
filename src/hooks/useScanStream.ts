"use client";

import { useCallback, useEffect, useState } from "react";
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
  hiddenCopyAuditCount: number;
  isLoading: boolean;
  error: string | null;
  streamMode: "realtime" | "polling" | "idle";
  refresh: () => Promise<void>;
  setEvidenceDrafts: (evidenceId: string, drafts: OutreachDraft[]) => void;
  setEvidenceConversation: (evidenceId: string, conversation: Conversation) => void;
  setDossier: (dossier: Dossier | null) => void;
}

interface ScanApiResponse {
  matrix: BudgetProofMatrixSummary;
  hiddenCopyAuditCount: number;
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
  const [matrix, setMatrix] = useState<BudgetProofMatrixSummary>(() =>
    computeBudgetProofMatrix([])
  );
  const [hiddenCopyAuditCount, setHiddenCopyAuditCount] = useState(0);
  const polling = scan?.status === "queued" || scan?.status === "running";

  const applySnapshot = useCallback((data: ScanApiResponse) => {
    setScan(data.scan);
    setMatrix(data.matrix);
    setHiddenCopyAuditCount(data.hiddenCopyAuditCount);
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
    if (!polling) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const data = await fetchScanApi(scanId).catch(() => null);
      if (!active) return;
      if (data) applySnapshot(data);
      timer = setTimeout(poll, 2500);
    }
    timer = setTimeout(poll, 2500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [polling, scanId, applySnapshot]);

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
    streamMode: polling ? "polling" : "idle",
    hiddenCopyAuditCount,
    refresh,
    setEvidenceDrafts,
    setEvidenceConversation,
    setDossier,
  };
}
