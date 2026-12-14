import { getEnv } from "@/lib/env";
import {
  DEFAULT_SINCE_DAYS,
  buildQueryPhrases,
  canonicalizeUrl,
  fetchWithTimeout,
  isIngestionUrlAllowed,
  type ConnectorCompetitor,
  type ConnectorFetchOptions,
  type ConnectorQuery,
  type ConnectorResult,
  type RawCandidate,
  type SourceConnector,
} from "./types";

const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";
const MAINTAINER_ASSOCIATIONS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const STALE_MAINTAINER_DAYS = 30;
const MIN_GRAVEYARD_ENGAGEMENT = 5;

const SEARCH_ISSUES_AND_DISCUSSIONS_QUERY = `
  query SearchIssuesAndDiscussions($issueQuery: String!, $discussionQuery: String!, $first: Int!) {
    issues: search(query: $issueQuery, type: ISSUE, first: $first) {
      nodes {
        ... on Issue {
          url
          title
          bodyText
          createdAt
          updatedAt
          locked
          state
          author {
            login
            url
          }
          repository {
            nameWithOwner
            isArchived
          }
          comments {
            totalCount
          }
          reactions {
            totalCount
          }
        }
      }
    }
    discussions: search(query: $discussionQuery, type: DISCUSSION, first: $first) {
      nodes {
        ... on Discussion {
          url
          title
          bodyText
          createdAt
          updatedAt
          locked
          author {
            login
            url
          }
          repository {
            nameWithOwner
            isArchived
          }
          comments {
            totalCount
          }
          upvoteCount
        }
      }
    }
  }
`;

const COMPETITOR_GRAVEYARD_QUERY = `
  query CompetitorGraveyard($owner: String!, $name: String!, $first: Int!) {
    repository(owner: $owner, name: $name) {
      nameWithOwner
      isArchived
      issues(first: $first, states: [OPEN], orderBy: { field: UPDATED_AT, direction: DESC }) {
        nodes {
          url
          title
          bodyText
          createdAt
          updatedAt
          locked
          author {
            login
            url
          }
          labels(first: 10) {
            nodes {
              name
            }
          }
          reactions {
            totalCount
          }
          comments(last: 10) {
            totalCount
            nodes {
              createdAt
              authorAssociation
            }
          }
        }
      }
    }
  }
`;

interface GitHubAuthor {
  login?: string | null;
  url?: string | null;
}

interface GitHubIssueNode {
  url?: string;
  title?: string;
  bodyText?: string;
  createdAt?: string;
  updatedAt?: string;
  locked?: boolean;
  author?: GitHubAuthor | null;
  repository?: { nameWithOwner?: string; isArchived?: boolean } | null;
  comments?: { totalCount?: number } | null;
  reactions?: { totalCount?: number } | null;
}

interface GitHubDiscussionNode {
  url?: string;
  title?: string;
  bodyText?: string;
  createdAt?: string;
  updatedAt?: string;
  locked?: boolean;
  author?: GitHubAuthor | null;
  repository?: { nameWithOwner?: string; isArchived?: boolean } | null;
  comments?: { totalCount?: number } | null;
  upvoteCount?: number | null;
}

interface GitHubGraveyardIssueNode {
  url?: string;
  title?: string;
  bodyText?: string;
  createdAt?: string;
  updatedAt?: string;
  locked?: boolean;
  author?: GitHubAuthor | null;
  labels?: { nodes?: Array<{ name?: string }> } | null;
  reactions?: { totalCount?: number } | null;
  comments?: {
    totalCount?: number;
    nodes?: Array<{ createdAt?: string; authorAssociation?: string }>;
  } | null;
}

interface GitHubGraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message?: string }>;
}

async function runGraphQL<T>(
  token: string,
  query: string,
  variables: Record<string, unknown>,
  options?: ConnectorFetchOptions
): Promise<T> {
  const response = await fetchWithTimeout(
    GITHUB_GRAPHQL_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "ProofOfPainBot/1.0",
      },
      body: JSON.stringify({ query, variables }),
    },
    options
  );

  if (!response.ok) {
    throw new Error(`GitHub GraphQL HTTP ${response.status}`);
  }

  const payload = (await response.json()) as GitHubGraphQLResponse<T>;
  if (payload.errors && payload.errors.length > 0 && !payload.data) {
    throw new Error(payload.errors.map((e) => e.message).join("; "));
  }

  if (!payload.data) {
    throw new Error("GitHub GraphQL returned empty data");
  }

  return payload.data;
}

export function parseGitHubRepoSlug(input: string | null | undefined): {
  owner: string;
  name: string;
} | null {
  if (!input) {
    return null;
  }
  const trimmed = input.trim().replace(/^https?:\/\/(?:www\.)?github\.com\//i, "");
  const parts = trimmed
    .replace(/\.git$/i, "")
    .split("/")
    .filter(Boolean);
  if (parts.length < 2) {
    return null;
  }
  const [owner, name] = parts;
  if (!owner || !name || !/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) {
    return null;
  }
  return { owner, name };
}

function isGraveyardCandidate(
  node: GitHubGraveyardIssueNode,
  now: Date,
  sinceDays: number
): boolean {
  const updatedAt = node.updatedAt ? new Date(node.updatedAt) : null;
  if (!updatedAt || Number.isNaN(updatedAt.getTime())) {
    return false;
  }
  const updatedAgeDays = (now.getTime() - updatedAt.getTime()) / (1000 * 60 * 60 * 24);
  if (updatedAgeDays > sinceDays) {
    return false;
  }

  const labelNames = (node.labels?.nodes ?? [])
    .map((l) => (l.name ?? "").toLowerCase())
    .filter(Boolean);
  const hasGraveyardLabel = labelNames.some(
    (label) =>
      label.includes("wontfix") ||
      label.includes("won't fix") ||
      label.includes("enterprise") ||
      label.includes("stale")
  );

  const engagement = (node.reactions?.totalCount ?? 0) + (node.comments?.totalCount ?? 0);
  if (!hasGraveyardLabel && engagement < MIN_GRAVEYARD_ENGAGEMENT) {
    return false;
  }

  const commentNodes = node.comments?.nodes ?? [];
  const latestMaintainerComment = commentNodes
    .filter((c) => c.authorAssociation && MAINTAINER_ASSOCIATIONS.has(c.authorAssociation))
    .map((c) => (c.createdAt ? new Date(c.createdAt).getTime() : 0))
    .filter((ts) => ts > 0)
    .sort((a, b) => b - a)[0];

  if (!latestMaintainerComment) {
    return true;
  }

  const maintainerAgeDays = (now.getTime() - latestMaintainerComment) / (1000 * 60 * 60 * 24);
  return maintainerAgeDays >= STALE_MAINTAINER_DAYS || hasGraveyardLabel;
}

async function fetchSearchPhrase(
  token: string,
  phrase: string,
  problemStatementId: string | null,
  cutoffDate: string,
  first: number,
  options?: ConnectorFetchOptions
): Promise<RawCandidate[]> {
  const safePhrase = phrase.replace(/"/g, "").trim();
  const data = await runGraphQL<{
    issues?: { nodes?: GitHubIssueNode[] };
    discussions?: { nodes?: GitHubDiscussionNode[] };
  }>(
    token,
    SEARCH_ISSUES_AND_DISCUSSIONS_QUERY,
    {
      issueQuery: `"${safePhrase}" is:issue updated:>=${cutoffDate}`,
      discussionQuery: `"${safePhrase}" updated:>=${cutoffDate}`,
      first,
    },
    options
  );

  const candidates: RawCandidate[] = [];

  for (const node of data.issues?.nodes ?? []) {
    if (!node?.url || !isIngestionUrlAllowed(node.url)) {
      continue;
    }
    const excerpt = [node.title ?? "", node.bodyText ?? ""].filter(Boolean).join("\n").trim();
    if (!excerpt) {
      continue;
    }
    const locked = Boolean(node.locked || node.repository?.isArchived);
    candidates.push({
      source: "github",
      url: node.url,
      canonicalUrl: canonicalizeUrl(node.url),
      title: (node.title ?? "").trim() || node.url,
      excerpt: excerpt.slice(0, 2400),
      authorHandle: node.author?.login ?? null,
      authorPublicLink: node.author?.url ?? null,
      publishedAt: node.updatedAt ?? node.createdAt ?? new Date().toISOString(),
      problemStatementId,
      isReplyFriendlyThread: !locked,
      isLockedOrArchivedThread: locked,
      engagementScore: (node.reactions?.totalCount ?? 0) * 2 + (node.comments?.totalCount ?? 0),
      metadata: {
        kind: "issue",
        repo: node.repository?.nameWithOwner ?? null,
      },
    });
  }

  for (const node of data.discussions?.nodes ?? []) {
    if (!node?.url || !isIngestionUrlAllowed(node.url)) {
      continue;
    }
    const excerpt = [node.title ?? "", node.bodyText ?? ""].filter(Boolean).join("\n").trim();
    if (!excerpt) {
      continue;
    }
    const locked = Boolean(node.locked || node.repository?.isArchived);
    candidates.push({
      source: "github",
      url: node.url,
      canonicalUrl: canonicalizeUrl(node.url),
      title: (node.title ?? "").trim() || node.url,
      excerpt: excerpt.slice(0, 2400),
      authorHandle: node.author?.login ?? null,
      authorPublicLink: node.author?.url ?? null,
      publishedAt: node.updatedAt ?? node.createdAt ?? new Date().toISOString(),
      problemStatementId,
      isReplyFriendlyThread: !locked,
      isLockedOrArchivedThread: locked,
      engagementScore: (node.upvoteCount ?? 0) * 2 + (node.comments?.totalCount ?? 0),
      metadata: {
        kind: "discussion",
        repo: node.repository?.nameWithOwner ?? null,
      },
    });
  }

  return candidates;
}

async function fetchCompetitorGraveyard(
  token: string,
  competitor: ConnectorCompetitor,
  now: Date,
  sinceDays: number,
  options?: ConnectorFetchOptions
): Promise<RawCandidate[]> {
  if (competitor.trackGraveyard === false) {
    return [];
  }
  const slug = parseGitHubRepoSlug(competitor.githubRepo);
  if (!slug) {
    return [];
  }

  const data = await runGraphQL<{
    repository?: {
      nameWithOwner?: string;
      isArchived?: boolean;
      issues?: { nodes?: GitHubGraveyardIssueNode[] };
    } | null;
  }>(token, COMPETITOR_GRAVEYARD_QUERY, { owner: slug.owner, name: slug.name, first: 25 }, options);

  const repo = data.repository;
  if (!repo) {
    return [];
  }

  const candidates: RawCandidate[] = [];
  for (const node of repo.issues?.nodes ?? []) {
    if (!node?.url || !isIngestionUrlAllowed(node.url)) {
      continue;
    }
    if (!isGraveyardCandidate(node, now, sinceDays)) {
      continue;
    }
    const excerpt = [node.title ?? "", node.bodyText ?? ""].filter(Boolean).join("\n").trim();
    if (!excerpt) {
      continue;
    }
    const locked = Boolean(node.locked || repo.isArchived);
    candidates.push({
      source: "github",
      url: node.url,
      canonicalUrl: canonicalizeUrl(node.url),
      title: (node.title ?? "").trim() || node.url,
      excerpt: excerpt.slice(0, 2400),
      authorHandle: node.author?.login ?? null,
      authorPublicLink: node.author?.url ?? null,
      publishedAt: node.updatedAt ?? node.createdAt ?? now.toISOString(),
      problemStatementId: null,
      isReplyFriendlyThread: !locked,
      isLockedOrArchivedThread: locked,
      engagementScore: (node.reactions?.totalCount ?? 0) * 2 + (node.comments?.totalCount ?? 0),
      isCompetitorGraveyard: true,
      metadata: {
        kind: "competitor_graveyard",
        competitorName: competitor.name,
        repo: repo.nameWithOwner ?? `${slug.owner}/${slug.name}`,
        labels: (node.labels?.nodes ?? []).map((l) => l.name).filter(Boolean),
      },
    });
  }

  return candidates;
}

export class GitHubConnector implements SourceConnector {
  public readonly name = "github";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const env = { ...getEnv(), ...(options?.env ?? {}) };

    if (!env.GITHUB_TOKEN) {
      return {
        source: "github",
        candidates: [],
        health: {
          source: "github",
          status: "skipped",
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: "GITHUB_TOKEN not configured",
        },
      };
    }

    const phrases = buildQueryPhrases(query, 4);
    const competitors = (query.competitors ?? []).filter(
      (c) => c.trackGraveyard !== false && parseGitHubRepoSlug(c.githubRepo) !== null
    );

    if (phrases.length === 0 && competitors.length === 0) {
      return {
        source: "github",
        candidates: [],
        health: {
          source: "github",
          status: "skipped",
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: "No search phrases or competitor GitHub repos provided",
        },
      };
    }

    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;
    const now = query.now ?? new Date();
    const cutoffDate = new Date(now.getTime() - sinceDays * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const first = Math.min(20, query.maxResultsPerQuery ?? 10);

    const tasks: Array<Promise<RawCandidate[]>> = [
      ...phrases.map(({ phrase, problemStatementId }) =>
        fetchSearchPhrase(env.GITHUB_TOKEN!, phrase, problemStatementId, cutoffDate, first, options)
      ),
      ...competitors.map((competitor) =>
        fetchCompetitorGraveyard(env.GITHUB_TOKEN!, competitor, now, sinceDays, options)
      ),
    ];

    const settled = await Promise.allSettled(tasks);
    const candidates: RawCandidate[] = [];
    let failures = 0;
    let lastError: string | undefined;

    for (const result of settled) {
      if (result.status === "fulfilled") {
        candidates.push(...result.value);
      } else {
        failures += 1;
        lastError = result.reason instanceof Error ? result.reason.message : String(result.reason);
      }
    }

    const status = failures === 0 ? "ok" : failures < settled.length ? "degraded" : "failed";

    return {
      source: "github",
      candidates,
      health: {
        source: "github",
        status,
        fetchedCount: candidates.length,
        latencyMs: Date.now() - startedAt,
        ...(lastError ? { error: lastError } : {}),
      },
    };
  }
}
