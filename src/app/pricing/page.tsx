import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { PricingGrid } from "@/components/PricingGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Start with 1 free Turnstile-protected demand check. Upgrade to Validation Pack ($29 one-time), Growth / Radar ($49/mo), or Studio / Agency ($149/mo).",
  openGraph: {
    title: "Pricing — Proof of Pain",
    description:
      "Start with 1 free Turnstile-protected demand check. Upgrade to Validation Pack ($29 one-time), Growth / Radar ($49/mo), or Studio / Agency ($149/mo).",
    url: "/pricing",
  },
  twitter: {
    card: "summary_large_image",
    title: "Pricing — Proof of Pain",
    description: "Start with 1 free Turnstile-protected demand check. Upgrade when you are ready.",
  },
};

export default function PricingPage() {
  return (
    <div className="min-h-screen">
      <header className="bg-card/85 sticky top-0 z-20 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight whitespace-nowrap"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
              PP
            </span>
            <span>Proof of Pain</span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button asChild variant="ghost" size="sm" className="whitespace-nowrap">
              <Link href="/demo">
                <span className="sm:hidden">Demo</span>
                <span className="hidden sm:inline">Interactive Demo</span>
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="hidden whitespace-nowrap sm:inline-flex"
            >
              <Link href="/app">Dashboard</Link>
            </Button>
            <Button asChild size="sm" className="whitespace-nowrap">
              <Link href="/app/new">New Scan</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <Badge variant="secondary">Transparent Merchant-of-Record Billing</Badge>
          <h1 className="text-4xl font-bold tracking-tight">
            Validate demand once, or track switching buyers every week
          </h1>
          <p className="text-muted-foreground text-sm">
            Global VAT, GST, and sales tax handled automatically via Polar.sh / Paddle. Start with 1
            free anonymous check—claim your workspace anytime without losing a single scan.
          </p>
        </div>

        <PricingGrid />

        <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-6 border-t pt-8 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-4" />
            Partial scans retry for free—never penalized
          </span>
          <span>·</span>
          <span>24-hour canonical URL cache included</span>
          <span>·</span>
          <Link href="/privacy" className="hover:text-foreground underline underline-offset-4">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-foreground underline underline-offset-4">
            Terms of Service
          </Link>
        </div>
      </main>
    </div>
  );
}
