"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ORDERED_PLANS, type PlanTier } from "@/lib/billing/plans";

export function PricingGrid() {
  const router = useRouter();
  const [loadingTier, setLoadingTier] = useState<PlanTier | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCheckout = async (tier: Exclude<PlanTier, "free">) => {
    setLoadingTier(tier);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTier: tier }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        mode?: "live" | "stub";
        checkoutUrl?: string;
        message?: string;
        error?: string;
      };

      if (response.status === 401) {
        router.push("/auth/login?next=/pricing");
        return;
      }
      if (!response.ok || !payload.checkoutUrl) {
        throw new Error(payload.error ?? "Unable to start checkout");
      }

      if (payload.mode === "stub") {
        setNotice(
          payload.message ??
            `Stub checkout session created for ${tier}. Configure POLAR_ACCESS_TOKEN or PADDLE_API_KEY for live Merchant-of-Record checkout.`
        );
        return;
      }

      if (payload.checkoutUrl.startsWith("http")) {
        window.location.assign(payload.checkoutUrl);
      } else {
        router.push(payload.checkoutUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start checkout");
    } finally {
      setLoadingTier(null);
    }
  };

  return (
    <div className="space-y-6">
      {notice ? (
        <div className="rounded-lg border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
          {notice}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      ) : null}

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {ORDERED_PLANS.map((plan) => {
          const isPopular = plan.tier === "pro";
          const isLoading = loadingTier === plan.tier;

          return (
            <Card
              key={plan.tier}
              className={`flex flex-col justify-between ${
                isPopular ? "border-primary ring-primary/20 ring-1" : ""
              }`}
            >
              <CardHeader className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-lg leading-snug">{plan.name}</CardTitle>
                  {plan.badge ? (
                    <Badge
                      variant={isPopular ? "default" : "secondary"}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {plan.badge}
                    </Badge>
                  ) : null}
                </div>

                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold tracking-tight">{plan.priceDisplay}</span>
                  <span className="text-muted-foreground text-xs">
                    {plan.billingCycle === "monthly"
                      ? "/ month"
                      : plan.billingCycle === "one_time"
                        ? "one-time"
                        : "forever"}
                  </span>
                </div>

                <CardDescription className="text-xs leading-relaxed">
                  {plan.tagline}
                </CardDescription>
              </CardHeader>

              <CardContent className="flex flex-1 flex-col justify-between gap-6">
                <ul className="space-y-2.5 text-xs">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Check className="text-primary mt-0.5 size-3.5 shrink-0" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                {plan.tier === "free" ? (
                  <Button asChild variant="outline" className="w-full">
                    <Link href="/app/new">
                      {plan.ctaLabel}
                      <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant={isPopular ? "default" : "outline"}
                    className="w-full"
                    disabled={isLoading}
                    onClick={() => void handleCheckout(plan.tier as Exclude<PlanTier, "free">)}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Opening Checkout…
                      </>
                    ) : (
                      <>
                        {plan.ctaLabel}
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
