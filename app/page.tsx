import Link from "next/link";
import { PublicFooter, PublicHeader } from "@/components/public-shell";

const STEPS = [
  {
    number: "1",
    title: "Describe your product",
    description:
      "Write a few plain sentences about what you solve. We turn it into clear problem statements you can edit and approve.",
  },
  {
    number: "2",
    title: "See the proof",
    description:
      "We search public posts from Hacker News, GitHub issues, Stack Exchange, and the web, then score real pain and give you a verdict.",
  },
  {
    number: "3",
    title: "Start real conversations",
    description:
      "Review the people asking for help, edit short message drafts in your own voice, and track replies as you talk to them.",
  },
] as const;

const PRICING_TIERS = [
  {
    name: "Free check",
    price: "$0",
    subtitle: "Try your first idea",
    featured: false,
    items: [
      "Go, Maybe, or Rethink verdict",
      "Top 3 proof cards",
      "Public links and pain scores",
    ],
  },
  {
    name: "Proof Pack",
    price: "$29",
    subtitle: "1 credit",
    featured: true,
    items: [
      "Unlock all proof cards",
      "Top 20 message drafts",
      "Conversation tracking",
    ],
  },
  {
    name: "3 Packs",
    price: "$69",
    subtitle: "3 credits",
    featured: false,
    items: [
      "Unlock 3 full searches",
      "All proof cards and top 20 drafts per search",
      "Conversation tracking included",
    ],
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      <PublicHeader />

      <main className="flex-1">
        <section className="mx-auto max-w-5xl px-4 pb-16 pt-16 sm:px-6 sm:pb-24 sm:pt-24">
          <div className="max-w-3xl">
            <h1 className="text-4xl font-semibold tracking-tight text-gray-900 sm:text-5xl sm:leading-[1.1]">
              Find the people who already have the problem you solve.
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-gray-600">
              Proof of Pain searches public posts across Hacker News, GitHub
              issues, Stack Exchange, and the web so you can see real demand
              before you build.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/app/new"
                className="rounded-lg bg-gray-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-gray-800"
              >
                Start free check
              </Link>
              <span className="text-sm text-gray-500">
                Free verdict + top 3 proof cards. No card required.
              </span>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="how-it-works-heading"
          className="border-t border-gray-200 bg-gray-50/60"
        >
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
            <h2
              id="how-it-works-heading"
              className="text-sm font-semibold uppercase tracking-wider text-gray-500"
            >
              How it works
            </h2>
            <ol className="mt-8 grid gap-6 sm:grid-cols-3">
              {STEPS.map((step) => (
                <li
                  key={step.number}
                  className="rounded-xl border border-gray-200 bg-white p-6"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gray-900 text-xs font-semibold text-white">
                    {step.number}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-gray-900">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          aria-labelledby="honest-verdict-heading"
          className="border-t border-gray-200 bg-white"
        >
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="rounded-2xl border border-gray-200 bg-gray-50 p-6 sm:p-10">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
                  Go
                </span>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                  Maybe
                </span>
                <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-800">
                  Rethink
                </span>
              </div>
              <h2
                id="honest-verdict-heading"
                className="mt-5 max-w-3xl text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl"
              >
                If almost nobody has this problem, we tell you before you spend
                more months building.
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-gray-600">
                Every verdict uses clear rules based on strong matches from the
                last 12 months. No hype, no guesswork, and no auto-sent spam.
              </p>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="pricing-heading"
          className="border-t border-gray-200 bg-gray-50/60"
        >
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="max-w-xl">
              <h2
                id="pricing-heading"
                className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl"
              >
                Simple pricing
              </h2>
              <p className="mt-2 text-base text-gray-600">
                Start free. Buy one-time credits only when you want the full
                list and message drafts.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {PRICING_TIERS.map((tier) => (
                <div
                  key={tier.name}
                  className={
                    tier.featured
                      ? "flex flex-col justify-between rounded-xl border-2 border-gray-900 bg-white p-6"
                      : "flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-6"
                  }
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-lg font-semibold text-gray-900">
                        {tier.name}
                      </h3>
                      <span className="text-xs font-medium text-gray-500">
                        {tier.subtitle}
                      </span>
                    </div>
                    <p className="mt-4 text-3xl font-semibold tracking-tight text-gray-900">
                      {tier.price}
                    </p>
                    <ul className="mt-6 space-y-2.5 text-sm text-gray-600">
                      {tier.items.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <span
                            aria-hidden="true"
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gray-900"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href="/app/new"
                    className={
                      tier.featured
                        ? "mt-8 block rounded-lg bg-gray-900 px-4 py-2.5 text-center text-sm font-medium text-white transition-colors hover:bg-gray-800"
                        : "mt-8 block rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-center text-sm font-medium text-gray-900 transition-colors hover:bg-gray-50"
                    }
                  >
                    Start free check
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-gray-200 bg-white">
          <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-6 px-4 py-14 sm:flex-row sm:items-center sm:px-6">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-gray-900">
                Check your idea in minutes.
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                See real public complaints before you write another month of
                code.
              </p>
            </div>
            <Link
              href="/app/new"
              className="rounded-lg bg-gray-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-gray-800"
            >
              Start free check
            </Link>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
