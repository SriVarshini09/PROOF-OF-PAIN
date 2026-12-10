import Link from "next/link";
import { redirect } from "next/navigation";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import { PACKS, getCreditBalance } from "@/lib/payments/credits";
import { BuyPackButton } from "./buy-pack-button";

export const dynamic = "force-dynamic";

interface BuyPageProps {
  searchParams: Promise<{
    success?: string;
    canceled?: string;
  }>;
}

export default async function BuyCreditsPage({ searchParams }: BuyPageProps) {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [creditBalance, params] = await Promise.all([
    getCreditBalance(user.id, supabase),
    searchParams,
  ]);

  const showSuccess = params.success === "1";
  const showCanceled = params.canceled === "1";

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">
            Buy credits
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            One-time packs. No subscription. Each credit unlocks 1 full search.
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm">
          <span className="text-gray-600">Current balance: </span>
          <span className="font-semibold text-gray-900">
            {creditBalance} {creditBalance === 1 ? "credit" : "credits"}
          </span>
        </div>
      </div>

      {showSuccess ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <p className="font-medium">Payment received.</p>
          <p className="mt-1 text-emerald-800">
            Your credits are added right away. If your balance has not updated
            yet, refresh the page in a few seconds.{" "}
            <Link href="/app" className="font-medium underline">
              Back to searches
            </Link>
          </p>
        </div>
      ) : null}

      {showCanceled ? (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          Checkout was canceled. No charge was made.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-6">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-gray-900">
                {PACKS.single.name}
              </h2>
              <span className="text-2xl font-semibold tracking-tight text-gray-900">
                {PACKS.single.price}
              </span>
            </div>
            <p className="text-sm font-medium text-gray-800">
              1 credit · unlocks 1 full search
            </p>
            <p className="text-sm text-gray-600">{PACKS.single.description}</p>
          </div>

          <div className="mt-6">
            <BuyPackButton pack="single" label="Buy Proof Pack — $29" />
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border-2 border-gray-900 bg-white p-6">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-gray-900">
                  {PACKS.three.name}
                </h2>
                <span className="rounded-full bg-gray-900 px-2.5 py-0.5 text-xs font-medium text-white">
                  Best value
                </span>
              </div>
              <span className="text-2xl font-semibold tracking-tight text-gray-900">
                {PACKS.three.price}
              </span>
            </div>
            <p className="text-sm font-medium text-gray-800">
              3 credits · unlocks 3 full searches
            </p>
            <p className="text-sm text-gray-600">{PACKS.three.description}</p>
          </div>

          <div className="mt-6">
            <BuyPackButton
              pack="three"
              label="Buy 3 Packs — $69"
              highlighted
            />
          </div>
        </div>
      </div>
    </section>
  );
}
