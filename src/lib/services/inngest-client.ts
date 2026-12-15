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

export const radarRunEventDataSchema = z.object({
  scheduleId: z.string().uuid(),
  productId: z.string().uuid().optional(),
  recipientEmail: z.string().email().optional(),
  force: z.boolean().optional(),
});

export type ProofOfPainEvents = {
  "scan/run": {
    data: z.infer<typeof scanRunEventDataSchema>;
  };
  "radar/tick": {
    data: z.infer<typeof radarTickEventDataSchema>;
  };
  "radar/run": {
    data: z.infer<typeof radarRunEventDataSchema>;
  };
};

export const inngest = new Inngest({
  id: "proof-of-pain",
  schemas: new EventSchemas().fromRecord<ProofOfPainEvents>(),
});
