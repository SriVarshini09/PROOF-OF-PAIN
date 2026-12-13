import { EventSchemas, Inngest } from "inngest";
import { z } from "zod";

export const scanRunEventDataSchema = z.object({
  scanId: z.string().uuid(),
  productId: z.string().uuid(),
  canonicalUrl: z.string().url(),
});

export const radarTickEventDataSchema = z.object({
  scheduleId: z.string().uuid(),
  productId: z.string().uuid(),
});

export type ProofOfPainEvents = {
  "scan/run": {
    data: z.infer<typeof scanRunEventDataSchema>;
  };
  "radar/tick": {
    data: z.infer<typeof radarTickEventDataSchema>;
  };
};

export const inngest = new Inngest({
  id: "proof-of-pain",
  schemas: new EventSchemas().fromRecord<ProofOfPainEvents>(),
});

export const scanRunFunction = inngest.createFunction(
  {
    id: "scan-run-workflow",
    name: "Run Proof of Pain Scan",
    retries: 2,
    concurrency: {
      limit: 5,
    },
  },
  { event: "scan/run" },
  async ({ event, step }) => {
    const payload = scanRunEventDataSchema.parse(event.data);

    const initialized = await step.run("initialize-scan", async () => ({
      scanId: payload.scanId,
      productId: payload.productId,
      canonicalUrl: payload.canonicalUrl,
      phase: "phase-0-stub",
    }));

    return {
      status: "stub_ready",
      initialized,
    };
  }
);

export const inngestFunctions = [scanRunFunction];
