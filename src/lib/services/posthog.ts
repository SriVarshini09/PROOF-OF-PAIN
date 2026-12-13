import { PostHog } from "posthog-node";
import { getEnv } from "@/lib/env";

let cachedClient: PostHog | null = null;

export function getPostHogClient(): PostHog | null {
  if (cachedClient) {
    return cachedClient;
  }

  const env = getEnv();
  if (!env.NEXT_PUBLIC_POSTHOG_KEY) {
    return null;
  }

  cachedClient = new PostHog(env.NEXT_PUBLIC_POSTHOG_KEY, {
    host: env.NEXT_PUBLIC_POSTHOG_HOST,
    flushAt: 1,
    flushInterval: 0,
  });

  return cachedClient;
}

export function captureServerEvent(params: {
  distinctId: string;
  event: string;
  properties?: Record<string, unknown>;
}): boolean {
  const client = getPostHogClient();
  if (!client) {
    return false;
  }

  client.capture({
    distinctId: params.distinctId,
    event: params.event,
    properties: params.properties,
  });
  return true;
}

export async function shutdownPostHog(): Promise<void> {
  if (!cachedClient) {
    return;
  }
  await cachedClient.shutdown();
  cachedClient = null;
}
