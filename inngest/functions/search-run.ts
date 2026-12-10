import { inngest } from "../client";

export interface SearchRunEventData {
  searchId: string;
}

export const searchRun = inngest.createFunction(
  {
    id: "search-run",
    triggers: { event: "search/run" },
  },
  async ({ event }) => {
    const data = event.data as SearchRunEventData;
    return {
      searchId: data.searchId,
      status: "stub",
    };
  }
);
