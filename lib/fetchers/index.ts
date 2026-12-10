import { githubFetcher } from "./github";
import { hnFetcher } from "./hn";
import { stackExchangeFetcher } from "./stackexchange";
import type { Fetcher } from "./types";
import { webSearchFetcher } from "./websearch";

export type { Candidate, Fetcher, Source } from "./types";
export {
  isFetcherEnabled,
  MAX_CANDIDATE_TEXT_LENGTH,
  trimCandidateText,
} from "./types";
export { githubFetcher } from "./github";
export { hnFetcher } from "./hn";
export { stackExchangeFetcher } from "./stackexchange";
export { webSearchFetcher } from "./websearch";

const defaultFetchers: Fetcher[] = [
  hnFetcher,
  githubFetcher,
  stackExchangeFetcher,
  webSearchFetcher,
];

export function getAllFetchers(registry: Fetcher[] = defaultFetchers): Fetcher[] {
  return [...registry];
}

export function getEnabledFetchers(
  registry: Fetcher[] = defaultFetchers
): Fetcher[] {
  return registry.filter((fetcher) => fetcher.enabled());
}
