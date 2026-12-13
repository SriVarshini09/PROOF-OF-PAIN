import { Langfuse } from "langfuse";
import { getEnv } from "@/lib/env";

let cachedLangfuse: Langfuse | null = null;

export function getLangfuseClient(): Langfuse | null {
  if (cachedLangfuse) {
    return cachedLangfuse;
  }

  const env = getEnv();
  if (!env.LANGFUSE_PUBLIC_KEY || !env.LANGFUSE_SECRET_KEY) {
    return null;
  }

  cachedLangfuse = new Langfuse({
    publicKey: env.LANGFUSE_PUBLIC_KEY,
    secretKey: env.LANGFUSE_SECRET_KEY,
    baseUrl: env.LANGFUSE_BASE_URL,
  });

  return cachedLangfuse;
}

export interface LlmTelemetrySpan {
  traceName: string;
  model: string;
  scanId?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  metadata?: Record<string, unknown>;
}

export function recordLlmTelemetry(span: LlmTelemetrySpan): boolean {
  const client = getLangfuseClient();
  if (!client) {
    return false;
  }

  const trace = client.trace({
    name: span.traceName,
    metadata: {
      scanId: span.scanId,
      ...span.metadata,
    },
  });

  trace.generation({
    name: span.traceName,
    model: span.model,
    usage: {
      input: span.inputTokens,
      output: span.outputTokens,
      totalCost: span.costUsd,
    },
  });

  return true;
}

export async function flushLangfuse(): Promise<void> {
  if (!cachedLangfuse) {
    return;
  }
  await cachedLangfuse.flushAsync();
}
