import { scanRunFunction } from "@/lib/inngest/scanRun";
import {
  inngest,
  radarTickEventDataSchema,
  scanRunEventDataSchema,
  type ProofOfPainEvents,
} from "./inngest-client";

export {
  inngest,
  radarTickEventDataSchema,
  scanRunEventDataSchema,
  scanRunFunction,
  type ProofOfPainEvents,
};

export const inngestFunctions = [scanRunFunction];
