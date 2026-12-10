import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/public-shell";

export const metadata: Metadata = {
  title: "Privacy — Proof of Pain",
  description:
    "How Proof of Pain handles public data, your account, and deletion requests.",
};

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F4] text-[#161513]">
      <PublicHeader />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6 sm:py-20">
        <div className="rounded-2xl border-2 border-[#161513]/15 bg-white p-7 shadow-[4px_4px_0px_#161513] sm:p-10">
          <span className="inline-flex items-center rounded-full border border-[#161513] bg-[#DCFCE7] px-3 py-0.5 font-mono text-xs font-semibold text-[#161513]">
            Data ethics
          </span>
          <h1 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-[#161513] sm:text-4xl">
            Privacy
          </h1>
          <p className="mt-3 text-base text-[#57534E]">
            We keep data collection minimal and transparent. Here is what we
            collect and what we never touch.
          </p>

          <div className="mt-8 space-y-7 text-sm leading-relaxed text-[#57534E]">
            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                Public data only
              </h2>
              <p className="mt-2">
                Proof of Pain only searches public posts from Hacker News, GitHub
                issues, Stack Exchange, and public web pages. We never collect
                data from Reddit, LinkedIn, or X/Twitter.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                No personal contact details
              </h2>
              <p className="mt-2">
                We never collect email addresses or phone numbers from public
                posts. For matched complaints, we store only the public text,
                URL, post date, public name or username, and public profile URL.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                We never send messages for you
              </h2>
              <p className="mt-2">
                Proof of Pain only generates editable message drafts. We never
                send emails, direct messages, or comments on your behalf. You
                review and send every message yourself.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                Your account data
              </h2>
              <p className="mt-2">
                When you sign in, we use your email address for magic-link login
                and to store your searches, credits, drafts, and conversation
                tracker notes.
              </p>
            </section>

            <section>
              <h2 className="font-serif text-lg font-semibold text-[#161513]">
                Request data deletion
              </h2>
              <p className="mt-2">
                To delete your account data or remove any public post stored by
                Proof of Pain, email{" "}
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
