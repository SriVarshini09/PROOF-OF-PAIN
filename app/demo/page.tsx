import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/public-shell";
import { createDemoSampleSearch } from "@/lib/demo/sample-search";
import { DemoClient } from "./demo-client";

export const metadata: Metadata = {
  title: "Interactive Demo — Proof of Pain",
  description:
    "Try Proof of Pain with realistic sample data: filter public complaints, edit outreach drafts, and track replies live.",
};

export default function DemoPage() {
  const sample = createDemoSampleSearch();

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F4] text-[#161513]">
      <PublicHeader />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <DemoClient sample={sample} />
      </main>

      <PublicFooter />
    </div>
  );
}
