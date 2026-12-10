"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function ProductInputForm() {
  const router = useRouter();
  const [productUrl, setProductUrl] = useState("");
  const [productText, setProductText] = useState("");
  const [competitorsInput, setCompetitorsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedText = productText.trim();
    if (trimmedText.length < 10) {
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
          productText: trimmedText,
          productUrl: productUrl.trim() || null,
          competitors: competitorsInput.trim() || null,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        searchId?: string;
        error?: string;
      };

      if (!response.ok || !data.searchId) {
        setError(data.error ?? "Could not generate problem statements. Try again.");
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
          className="block text-sm font-medium text-gray-900"
        >
          Product website (optional)
        </label>
        <input
          id="product-url"
          name="productUrl"
          type="text"
          inputMode="url"
          autoComplete="url"
          value={productUrl}
          onChange={(event) => setProductUrl(event.target.value)}
          placeholder="https://yourproduct.com"
          disabled={submitting}
          className="mt-1.5 block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none disabled:bg-gray-50 disabled:text-gray-500"
        />
        <p className="mt-1.5 text-xs text-gray-500">
          If added, we read your homepage text to understand your product better.
        </p>
      </div>

      <div>
        <label
          htmlFor="product-text"
          className="block text-sm font-medium text-gray-900"
        >
          Describe your product in 3 to 5 sentences: what it does, who it is for,
          and what problem it removes.
        </label>
        <textarea
          id="product-text"
          name="productText"
          rows={6}
          required
          value={productText}
          onChange={(event) => setProductText(event.target.value)}
          placeholder="Example: We build an order tracker for small bakeries that take custom cake orders over WhatsApp. Right now owners lose orders in long chat threads and forget pickup dates. Our tool pulls orders into one daily list."
          disabled={submitting}
          className="mt-1.5 block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none disabled:bg-gray-50 disabled:text-gray-500"
        />
        <p className="mt-1.5 text-xs text-gray-500">
          Plain words work best. No pitch language needed.
        </p>
      </div>

      <div>
        <label
          htmlFor="competitors-input"
          className="block text-sm font-medium text-gray-900"
        >
          Competitors people complain about (optional, up to 3)
        </label>
        <input
          id="competitors-input"
          name="competitors"
          type="text"
          value={competitorsInput}
          onChange={(event) => setCompetitorsInput(event.target.value)}
          placeholder="Example: Jira, Notion, Trello"
          disabled={submitting}
          className="mt-1.5 block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none disabled:bg-gray-50 disabled:text-gray-500"
        />
        <p className="mt-1.5 text-xs text-gray-500">
          Separate with commas. We will also look for people publicly asking to
          switch away from these tools.
        </p>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {submitting
            ? "Generating problem statements..."
            : "Generate problem statements"}
        </button>
      </div>
    </form>
  );
}
