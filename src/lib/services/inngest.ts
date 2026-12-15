import { radarDispatchFunction, radarRunFunction } from "@/lib/inngest/radarCron";
import { scanRunFunction } from "@/lib/inngest/scanRun";
import {
  inngest,
  radarRunEventDataSchema,
  radarTickEventDataSchema,
  scanRunEventDataSchema,
  type ProofOfPainEvents,
} from "./inngest-client";

export {
  inngest,
  radarDispatchFunction,
  radarRunEventDataSchema,
  radarRunFunction,
  radarTickEventDataSchema,
  scanRunEventDataSchema,
  scanRunFunction,
  type ProofOfPainEvents,
};

export const inngestFunctions = [scanRunFunction, radarDispatchFunction, radarRunFunction];
