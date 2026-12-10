import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/public-shell";

export const metadata: Metadata = {
  title: "Terms — Proof of Pain",
  description: "Terms of service for Proof of Pain.",
};

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F4] text-[#161513]">
      <PublicHeader />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6 sm:py-20">
        <div className="rounded-2xl border-2 border-[#161513]/15 bg-white p-7 shadow-[4px_4px_0px_#161513] sm:p-10">
          <div className="inline-flex items-center rounded-lg border-2 border-[#D97706] bg-[#FEF3C7] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#92400E]">
            Draft, needs legal review
          </div>

          <h1 className="mt-5 font-serif text-3xl font-semibold tracking-tight text-[#161513] sm:text-4xl">
            Terms of Service
          </h1>
          <p className="mt-3 text-base text-[#57534E]">
            Plain terms for using Proof of Pain.
          </p>

          <div className="mt-8 space-y-7 text-sm leading-relaxed text-[#57534E]">
            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                Acceptable use
              </h2>
              <p className="mt-2">
                Use Proof of Pain to research real customer problems and have
                honest, respectful conversations. Do not use the service to harass
                anyone, break the law, or violate the terms of any public site.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                One-time packs &amp; credits
              </h2>
              <p className="mt-2">
                Proof Packs are one-time purchases with no recurring
                subscription. One credit unlocks the full results and outreach
                drafts for a single search.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                No automated outreach
              </h2>
              <p className="mt-2">
                Proof of Pain does not send messages for you and must not be used
                for automated outreach or spam. You are responsible for reviewing,
                editing, and sending any message yourself.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                Service availability
              </h2>
              <p className="mt-2">
                Proof of Pain is provided as-is. Public search results depend on
                third-party sources, and verdicts are informational guides to help
                you decide what to build.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                Contact
              </h2>
              <p className="mt-2">
                Questions about these terms? Email{" "}
                <a
                  href="mailto:hello@example.com"
                  className="font-semibold text-[#161513] underline decoration-[#E84D2B] decoration-2 underline-offset-4 hover:text-[#E84D2B]"
                >
                  hello@example.com
                </a>
                .
              </p>
            </section>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
