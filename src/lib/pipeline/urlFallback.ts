import type { FallbackReader, FallbackReadResult } from "@/lib/compliance/urlReader";
import { getEnv, type AppEnv } from "@/lib/env";

const FIRECRAWL_SCRAPE_ENDPOINT = "https://api.firecrawl.dev/v1/scrape";
const JINA_READER_BASE = "https://r.jina.ai/";

export function createUrlFallbackReader(options?: {
  env?: Partial<AppEnv>;
  fetchImpl?: typeof fetch;
}): FallbackReader {
  const fetchImpl = options?.fetchImpl ?? fetch;

  return {
    async read(url: string): Promise<FallbackReadResult | null> {
      const env = { ...getEnv(), ...(options?.env ?? {}) };

      if (env.FIRECRAWL_API_KEY) {
        try {
          const response = await fetchImpl(FIRECRAWL_SCRAPE_ENDPOINT, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${env.FIRECRAWL_API_KEY}`,
            },
            body: JSON.stringify({
              url,
              formats: ["markdown"],
              onlyMainContent: true,
            }),
          });

          if (response.ok) {
            const payload = (await response.json()) as {
              data?: { markdown?: string; metadata?: { title?: string } };
            };
            const markdown = payload.data?.markdown?.trim();
            if (markdown) {
              return {
                markdown,
                title: payload.data?.metadata?.title ?? null,
                provider: "firecrawl",
              };
            }
          }
        } catch {
          // Fall through to Jina Reader
        }
      }

      try {
        const headers: Record<string, string> = {
          Accept: "text/markdown, text/plain;q=0.9",
        };
        if (env.JINA_READER_API_KEY) {
          headers.Authorization = `Bearer ${env.JINA_READER_API_KEY}`;
        }

        const response = await fetchImpl(`${JINA_READER_BASE}${url}`, {
          method: "GET",
          headers,
        });

        if (response.ok) {
          const markdown = (await response.text()).trim();
          if (markdown) {
            return {
              markdown,
              title: null,
              provider: "jina",
            };
          }
        }
      } catch {
        // Ignore fallback failure and let caller handle
      }

      return null;
    },
  };
}
