import type { Fetcher } from "./types";

export type { Candidate, Fetcher, Source } from "./types";
export {
  isFetcherEnabled,
  MAX_CANDIDATE_TEXT_LENGTH,
  trimCandidateText,
} from "./types";

const defaultFetchers: Fetcher[] = [];

export function getAllFetchers(registry: Fetcher[] = defaultFetchers): Fetcher[] {
  return [...registry];
}

export function getEnabledFetchers(
  registry: Fetcher[] = defaultFetchers
): Fetcher[] {
  return registry.filter((fetcher) => fetcher.enabled());
}
