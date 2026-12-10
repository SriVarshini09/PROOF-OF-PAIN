export type Source = "hn" | "github" | "stackexchange" | "web";

export interface Candidate {
  source: Source;
  url: string;
  authorName: string | null;
  authorProfileUrl: string | null;
  postedAt: string | null;
  title: string | null;
  text: string;
}

export interface Fetcher {
  source: Source;
  enabled(): boolean;
  search(queries: string[], sinceDays: number): Promise<Candidate[]>;
}

const SOURCE_ENV_KEYS: Record<Source, string> = {
  hn: "FETCHER_HN_ENABLED",
  github: "FETCHER_GITHUB_ENABLED",
  stackexchange: "FETCHER_STACKEXCHANGE_ENABLED",
  web: "FETCHER_WEB_ENABLED",
};

export const MAX_CANDIDATE_TEXT_LENGTH = 2000;

export function isFetcherEnabled(
  source: Source,
  env: Record<string, string | undefined> = process.env
): boolean {
  const raw = env[SOURCE_ENV_KEYS[source]];
  if (raw === undefined) {
    return true;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "false" || normalized === "0") {
    return false;
  }
  return true;
}

export function trimCandidateText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_CANDIDATE_TEXT_LENGTH) {
    return trimmed;
  }
  return trimmed.slice(0, MAX_CANDIDATE_TEXT_LENGTH);
}
