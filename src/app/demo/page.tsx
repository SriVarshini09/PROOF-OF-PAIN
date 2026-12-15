import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DemoExplorer } from "@/components/DemoExplorer";
import { FlagshipDossiersSection } from "@/components/FlagshipDossiersSection";
import { Button } from "@/components/ui/button";
import { buildDemoScanFixture } from "@/lib/demo/sampleScan";

export const metadata: Metadata = {
  title: "Interactive Demo",
  description:
    "Explore an offline sample scan with illustrative quotes, not verified demand (Verdict, Budget-Proof 2x2 Matrix, Pain Clusters, Homepage Copy Audit, Competitor Graveyard, and Two-Mode Drafts) with zero sign-up.",
  openGraph: {
    title: "Interactive Demo — Proof of Pain",
    description:
      "Explore an offline sample scan with illustrative quotes, not verified demand (Verdict, Budget-Proof 2x2 Matrix, Pain Clusters, Homepage Copy Audit, Competitor Graveyard, and Two-Mode Drafts) with zero sign-up.",
    url: "/demo",
  },
  twitter: {
    card: "summary_large_image",
    title: "Interactive Demo — Proof of Pain",
    description:
      "Explore an offline sample scan with illustrative quotes, not verified demand with zero sign-up.",
  },
};

export default function DemoPage() {
  const fixture = buildDemoScanFixture();

  return (
    <div className="min-h-screen">
      <header className="bg-card/80 sticky top-0 z-20 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
              PP
            </span>
            <span>Proof of Pain</span>
          </Link>

          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/pricing">Pricing</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/app/new">
                Run Free Check
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-6">
        <DemoExplorer fixture={fixture} />
        <FlagshipDossiersSection compact />
      </main>
    </div>
  );
}
