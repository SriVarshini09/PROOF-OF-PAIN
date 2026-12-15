import type { Metadata } from "next";
import { RadarManager } from "@/components/RadarManager";

export const metadata: Metadata = {
  title: "Weekly Pain & Competitor Radar — Proof of Pain",
  description:
    "Configure automated weekly or daily 7-day buyer pain digests and competitor graveyard alerts via email and Slack.",
};

export default function RadarPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <RadarManager />
    </main>
  );
}
