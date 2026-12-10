import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/public-shell";

export const metadata: Metadata = {
  title: "Terms — Proof of Pain",
  description: "Terms of service for Proof of Pain.",
};

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      <PublicHeader />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6 sm:py-20">
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          Draft, needs legal review
        </div>

        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-gray-900">
          Terms of Service
        </h1>
        <p className="mt-3 text-base text-gray-600">
          Plain terms for using Proof of Pain.
        </p>

        <div className="mt-10 space-y-8 text-sm leading-relaxed text-gray-700">
          <section>
            <h2 className="text-base font-semibold text-gray-900">
              Acceptable use
            </h2>
            <p className="mt-2">
              Use Proof of Pain to research real customer problems and have
              honest, respectful conversations. Do not use the service to harass
              anyone, break the law, or violate the terms of any public site.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">
              One-time credit purchases
            </h2>
            <p className="mt-2">
              Credits are sold as one-time packs, not recurring subscriptions.
              One credit unlocks all proof cards, top 20 message drafts, and
              conversation tracking for one search. Prices are shown clearly
              before you pay.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">
              No automated outreach
            </h2>
            <p className="mt-2">
              Proof of Pain does not send messages for you and must not be used
              for automated outreach or spam. You are responsible for reviewing,
              editing, and sending any message yourself.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">
              Service availability
            </h2>
            <p className="mt-2">
              Proof of Pain is provided as-is. Public search results depend on
              third-party sources, and verdicts are informational guides to help
              you decide what to build.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">Contact</h2>
            <p className="mt-2">
              Questions about these terms? Email{" "}
              <a
                href="mailto:hello@example.com"
                className="font-medium text-gray-900 underline underline-offset-4 hover:text-gray-700"
              >
                hello@example.com
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
