import type { Metadata } from "next";
import { PublicFooter, PublicHeader } from "@/components/public-shell";

export const metadata: Metadata = {
  title: "Privacy — Proof of Pain",
  description:
    "How Proof of Pain handles public data, your account, and deletion requests.",
};

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      <PublicHeader />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-14 sm:px-6 sm:py-20">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900">
          Privacy
        </h1>
        <p className="mt-3 text-base text-gray-600">
          We keep data collection minimal and transparent. Here is what we
          collect and what we never touch.
        </p>

        <div className="mt-10 space-y-8 text-sm leading-relaxed text-gray-700">
          <section>
            <h2 className="text-base font-semibold text-gray-900">
              Public data only
            </h2>
            <p className="mt-2">
              Proof of Pain only searches public posts from Hacker News, GitHub
              issues, Stack Exchange, and public web pages. We never collect
              data from Reddit, LinkedIn, or X/Twitter.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">
              No email addresses or phone numbers collected
            </h2>
            <p className="mt-2">
              We do not collect email addresses or phone numbers from search
              results. For each public post, we store only the public text, URL,
              date, public name or username, and public profile URL.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">
              We never send messages for you
            </h2>
            <p className="mt-2">
              Proof of Pain only generates editable message drafts. We never
              send emails, direct messages, or comments on your behalf. You
              review and send every message yourself.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">
              Your account data
            </h2>
            <p className="mt-2">
              When you sign in, we use your email address for magic-link login
              and to store your searches, credits, drafts, and conversation
              tracker notes.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-gray-900">
              Request data deletion
            </h2>
            <p className="mt-2">
              To delete your account data or remove any public post stored by
              Proof of Pain, email{" "}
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
