"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/db/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const nextParam = new URLSearchParams(window.location.search).get("next");
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      if (
        nextParam &&
        nextParam.startsWith("/") &&
        !nextParam.startsWith("//") &&
        !nextParam.includes("\\")
      ) {
        callbackUrl.searchParams.set("next", nextParam);
      }
      const redirectTo = callbackUrl.toString();
      const { error: signInError } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: {
          emailRedirectTo: redirectTo,
        },
      });

      if (signInError) {
        setError(signInError.message);
      } else {
        setSent(true);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send login link. Try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F4] px-4 py-16 text-[#161513]">
      <main className="w-full max-w-md rounded-2xl border-2 border-[#161513] bg-white p-7 shadow-[6px_6px_0px_#161513] sm:p-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-[#161513]"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border-2 border-[#161513] bg-[#E84D2B] font-mono text-[11px] font-bold text-white shadow-[2px_2px_0px_#161513]">
            PP
          </span>
          <span className="font-serif text-base font-semibold tracking-tight">
            Proof of Pain
          </span>
        </Link>

        <h1 className="mt-6 font-serif text-3xl font-semibold tracking-tight text-[#161513]">
          Sign in
        </h1>
        <p className="mt-2 text-sm text-[#57534E]">
          We will email you a one-click sign-in link. No password needed.
        </p>

        {sent ? (
          <div
            role="status"
            className="mt-6 rounded-xl border-2 border-[#15803D] bg-[#DCFCE7] p-4 text-sm text-[#161513]"
          >
            Check your email. We sent a sign-in link to{" "}
            <span className="font-semibold">{email.trim()}</span>.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]"
              >
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 block w-full rounded-xl border-2 border-[#161513]/20 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#161513] placeholder:text-[#78716C] focus:border-[#161513] focus:bg-white focus:outline-none"
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-[#E11D48] bg-[#FFE4E6] px-3 py-2 text-xs font-medium text-[#BE123C]"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl border-2 border-[#161513] bg-[#E84D2B] px-4 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0px_#161513] transition-colors hover:bg-[#D44020] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Sending link..." : "Send sign-in link"}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
