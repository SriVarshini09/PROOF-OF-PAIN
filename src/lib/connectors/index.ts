import type { SourceHealthEntry } from "@/db/schema";
import type { SourceHealthMap } from "@/lib/scoring/verdict";
import { ExaTavilyConnector } from "./exaTavily";
import { GitHubConnector } from "./github";
import { HackerNewsConnector } from "./hackerNews";
import { StackExchangeConnector } from "./stackExchange";
import type {
  ConnectorFetchOptions,
  ConnectorQuery,
  ConnectorResult,
  RawCandidate,
  SourceConnector,
} from "./types";

export * from "./types";
export { CURATED_DISCUSSION_DOMAINS, ExaTavilyConnector } from "./exaTavily";
export { HackerNewsConnector } from "./hackerNews";
export { GitHubConnector, parseGitHubRepoSlug } from "./github";
export { StackExchangeConnector } from "./stackExchange";

export function createDefaultConnectors(): SourceConnector[] {
  return [
    new ExaTavilyConnector(),
    new HackerNewsConnector(),
    new GitHubConnector(),
    new StackExchangeConnector(),
  ];
}

export interface FetchAllSourcesResult {
  candidates: RawCandidate[];
  sourceHealth: Record<string, SourceHealthEntry>;
  sourceHealthMap: SourceHealthMap;
}

export async function fetchAllSources(
  query: ConnectorQuery,
  options?: ConnectorFetchOptions & { connectors?: SourceConnector[] }
): Promise<FetchAllSourcesResult> {
  const connectors = options?.connectors ?? createDefaultConnectors();
  const settled = await Promise.allSettled(
    connectors.map((connector) => connector.fetch(query, options))
  );

  const candidates: RawCandidate[] = [];
  const sourceHealth: Record<string, SourceHealthEntry> = {};

  for (let i = 0; i < connectors.length; i += 1) {
    const connector = connectors[i]!;
    const result = settled[i]!;
    if (result.status === "fulfilled") {
      const value: ConnectorResult = result.value;
      candidates.push(...value.candidates);
      sourceHealth[value.health.source] = value.health;
      if (value.fallbackHealth) {
        sourceHealth[value.fallbackHealth.source] = value.fallbackHealth;
      }
    } else {
      sourceHealth[connector.name] = {
        source: connector.name,
        status: "failed",
        fetchedCount: 0,
        error: result.reason instanceof Error ? result.reason.message : String(result.reason),
      };
    }
  }

  const sourceHealthMap: SourceHealthMap = {
    exa: sourceHealth.exa?.status ?? "skipped",
    ...(sourceHealth.fallback ? { fallback: sourceHealth.fallback.status } : {}),
    hacker_news: sourceHealth.hacker_news?.status ?? "skipped",
    github: sourceHealth.github?.status ?? "skipped",
    stack_exchange: sourceHealth.stack_exchange?.status ?? "skipped",
  };

  return {
    candidates,
    sourceHealth,
    sourceHealthMap,
  };
}
