"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  MIN_PRODUCT_TEXT_LENGTH,
  normalizeProductUrl,
} from "@/lib/searches/validation";

interface ProductInputFormProps {
  initialUrl?: string;
}

export function ProductInputForm({ initialUrl = "" }: ProductInputFormProps) {
  const router = useRouter();
  const [productUrl, setProductUrl] = useState(initialUrl);
  const [productText, setProductText] = useState("");
  const [competitorsInput, setCompetitorsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedUrl = productUrl.trim();
  const normalizedUrl = trimmedUrl ? normalizeProductUrl(trimmedUrl) : null;
  const hasValidUrl = normalizedUrl !== null;
  const trimmedText = productText.trim();
  const hasValidDescription = trimmedText.length >= MIN_PRODUCT_TEXT_LENGTH;
  const hasInvalidPartialUrl = trimmedUrl.length > 0 && !hasValidUrl;
  const canSubmit = !submitting && (hasValidUrl || hasValidDescription);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (hasInvalidPartialUrl) {
      setError("Enter a valid public http or https website URL.");
      return;
    }

    if (!hasValidUrl && !hasValidDescription) {
      setError(
        "Paste your product website or describe your product in at least a sentence or two."
      );
      return;
    }

    if (trimmedText.length > 0 && !hasValidDescription) {
      setError("Describe your product in at least a sentence or two.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/searches", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          productText: trimmedText || null,
          productUrl: trimmedUrl || null,
          competitors: competitorsInput.trim() || null,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        searchId?: string;
        error?: string;
      };

      if (!response.ok || !data.searchId) {
        setError(
          data.error ?? "Could not generate problem statements. Try again."
        );
        setSubmitting(false);
        return;
      }

      router.push(`/app/search/${data.searchId}/problems`);
    } catch {
      setError("Something went wrong. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label
          htmlFor="product-url"
          className="block font-mono text-xs font-semibold uppercase tracking-wide text-[#161513]"
        >
          Product website
        </label>
        <input
          id="product-url"
          name="productUrl"
          type="text"
          inputMode="url"
          autoComplete="url"
          value={productUrl}
          onChange={(event) => {
            setProductUrl(event.target.value);
            if (error) setError(null);
          }}
          placeholder="https://yourproduct.com"
          disabled={submitting}
          className="mt-1.5 block w-full rounded-xl border-2 border-[#161513]/25 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#161513] placeholder:text-[#78716C] focus:border-[#161513] focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <p className="mt-1.5 text-xs leading-relaxed text-[#57534E]">
          Paste your product website — we will read it for you. No need to write
          a description unless you want to.
        </p>
        {hasInvalidPartialUrl ? (
          <p className="mt-1 text-xs font-medium text-[#BE123C]">
            Enter a full domain like yourproduct.com or https://yourproduct.com.
          </p>
        ) : null}
      </div>

      <div className="border-t border-[#E2DDD5] pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label
            htmlFor="product-text"
            className="block font-mono text-xs font-semibold uppercase tracking-wide text-[#161513]"
          >
            Product description
          </label>
          <span className="text-xs font-medium text-[#57534E]">
            Optional if you pasted a website link
          </span>
        </div>
        <textarea
          id="product-text"
          name="productText"
          rows={5}
          required={!hasValidUrl}
          value={productText}
          onChange={(event) => {
            setProductText(event.target.value);
            if (error) setError(null);
          }}
          placeholder="Example: We build an order tracker for small bakeries that take custom cake orders over WhatsApp. Right now owners lose orders in long chat threads and forget pickup dates. Our tool pulls orders into one daily list."
          disabled={submitting}
          className="mt-1.5 block w-full rounded-xl border-2 border-[#161513]/20 bg-[#FAF8F4] px-3.5 py-2.5 text-sm leading-relaxed text-[#161513] placeholder:text-[#78716C] focus:border-[#161513] focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <p className="mt-1.5 text-xs text-[#57534E]">
          3 to 5 sentences in plain words: what it does, who it is for, and what
          problem it removes.
        </p>
      </div>

      <div className="border-t border-[#E2DDD5] pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label
            htmlFor="competitors-input"
            className="block font-mono text-xs font-semibold uppercase tracking-wide text-[#161513]"
          >
            Competitors people complain about
          </label>
          <span className="text-xs font-medium text-[#57534E]">
            Optional, up to 3
          </span>
        </div>
        <input
          id="competitors-input"
          name="competitors"
          type="text"
          value={competitorsInput}
          onChange={(event) => setCompetitorsInput(event.target.value)}
          placeholder="Example: Jira, Notion, Trello"
          disabled={submitting}
          className="mt-1.5 block w-full rounded-xl border-2 border-[#161513]/20 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#161513] placeholder:text-[#78716C] focus:border-[#161513] focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <p className="mt-1.5 text-xs text-[#57534E]">
          Separate with commas. We will also look for people publicly asking to
          switch away from these tools.
        </p>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border-2 border-[#E11D48] bg-[#FFE4E6] px-3.5 py-2.5 text-sm font-medium text-[#BE123C]"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full rounded-xl border-2 border-[#161513] bg-[#E84D2B] px-5 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0px_#161513] transition-colors hover:bg-[#D44020] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {submitting
            ? !trimmedText && hasValidUrl
              ? "Reading website & generating problems..."
              : "Generating problem statements..."
            : "Generate problem statements"}
        </button>
      </div>
    </form>
  );
}
