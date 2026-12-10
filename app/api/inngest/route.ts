import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { searchRun } from "@/inngest/functions/search-run";
import { weeklyAlertsJob } from "@/inngest/functions/weekly-alerts";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [searchRun, weeklyAlertsJob],
});
