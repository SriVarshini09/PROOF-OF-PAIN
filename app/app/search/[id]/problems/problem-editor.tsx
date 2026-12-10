"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface EditableStatement {
  localId: string;
  text: string;
  searchPhrases: string[];
}

interface ProblemEditorProps {
  searchId: string;
  productText: string;
  productUrl: string | null;
  initialStatements: Array<{
    id: string;
    text: string;
    search_phrases: string[];
  }>;
}

const MIN_STATEMENTS = 1;
const MAX_STATEMENTS = 5;
const MAX_PHRASES_PER_STATEMENT = 6;

function createEmptyStatement(index: number): EditableStatement {
  return {
    localId: `new-${Date.now()}-${index}`,
    text: "",
    searchPhrases: [""],
  };
}

export function ProblemEditor({
  searchId,
  productText,
  productUrl,
  initialStatements,
}: ProblemEditorProps) {
  const router = useRouter();
  const [statements, setStatements] = useState<EditableStatement[]>(() => {
    if (initialStatements.length === 0) {
      return [createEmptyStatement(0)];
    }
    return initialStatements.slice(0, MAX_STATEMENTS).map((item) => ({
      localId: item.id,
      text: item.text,
      searchPhrases:
        item.search_phrases.length > 0 ? [...item.search_phrases] : [""],
    }));
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateStatementText(localId: string, text: string) {
    setStatements((prev) =>
      prev.map((item) =>
        item.localId === localId ? { ...item, text } : item
      )
    );
  }

  function updatePhrase(localId: string, phraseIndex: number, value: string) {
    setStatements((prev) =>
      prev.map((item) => {
        if (item.localId !== localId) return item;
        const nextPhrases = [...item.searchPhrases];
        nextPhrases[phraseIndex] = value;
        return { ...item, searchPhrases: nextPhrases };
      })
    );
  }

  function addPhrase(localId: string) {
    setStatements((prev) =>
      prev.map((item) => {
        if (item.localId !== localId) return item;
        if (item.searchPhrases.length >= MAX_PHRASES_PER_STATEMENT) return item;
        return { ...item, searchPhrases: [...item.searchPhrases, ""] };
      })
    );
  }

  function removePhrase(localId: string, phraseIndex: number) {
    setStatements((prev) =>
      prev.map((item) => {
        if (item.localId !== localId) return item;
        if (item.searchPhrases.length <= 1) return item;
        return {
          ...item,
          searchPhrases: item.searchPhrases.filter((_, idx) => idx !== phraseIndex),
        };
      })
    );
  }

  function addStatement() {
    if (statements.length >= MAX_STATEMENTS) return;
    setError(null);
    setStatements((prev) => [...prev, createEmptyStatement(prev.length)]);
  }

  function removeStatement(localId: string) {
    if (statements.length <= MIN_STATEMENTS) return;
    setError(null);
    setStatements((prev) => prev.filter((item) => item.localId !== localId));
  }

  async function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (statements.length < MIN_STATEMENTS || statements.length > MAX_STATEMENTS) {
      setError("Keep between 1 and 5 problem statements.");
      return;
    }

    const cleaned = statements.map((item) => ({
      text: item.text.trim(),
      searchPhrases: item.searchPhrases
        .map((phrase) => phrase.trim())
        .filter((phrase) => phrase.length > 0),
    }));

    for (let i = 0; i < cleaned.length; i += 1) {
      if (!cleaned[i].text) {
        setError(`Problem statement ${i + 1} needs text.`);
        return;
      }
      if (cleaned[i].searchPhrases.length === 0) {
        setError(`Problem statement ${i + 1} needs at least one search phrase.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/searches/${searchId}/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ statements: cleaned }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        searchId?: string;
        error?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "Could not start the search. Try again.");
        setSubmitting(false);
        return;
      }

      router.push(`/app/search/${searchId}`);
    } catch {
      setError("Something went wrong. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleStart} className="space-y-6">
      <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
          Your product
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-gray-800">
          {productText}
        </p>
        {productUrl ? (
          <p className="mt-2 text-xs text-gray-500 break-all">{productUrl}</p>
        ) : null}
      </div>

      {initialStatements.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          We could not draft problem statements automatically. Write 1 to 5
          problem statements below and add search phrases for each.
        </div>
      ) : null}

      <div className="space-y-4">
        {statements.map((statement, index) => (
          <div
            key={statement.localId}
            className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor={`statement-${statement.localId}`}
                className="text-sm font-medium text-gray-900"
              >
                Problem {index + 1}
              </label>
              <button
                type="button"
                onClick={() => removeStatement(statement.localId)}
                disabled={statements.length <= MIN_STATEMENTS || submitting}
                className="text-xs font-medium text-gray-500 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Delete
              </button>
            </div>

            <textarea
              id={`statement-${statement.localId}`}
              rows={2}
              value={statement.text}
              onChange={(event) =>
                updateStatementText(statement.localId, event.target.value)
              }
              placeholder="Example: Small shops lose orders because WhatsApp messages get buried."
              disabled={submitting}
              className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none disabled:bg-gray-50"
            />

            <div className="mt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-gray-600">
                  Search phrases ({statement.searchPhrases.length}/
                  {MAX_PHRASES_PER_STATEMENT})
                </span>
                {statement.searchPhrases.length < MAX_PHRASES_PER_STATEMENT ? (
                  <button
                    type="button"
                    onClick={() => addPhrase(statement.localId)}
                    disabled={submitting}
                    className="text-xs font-medium text-gray-700 hover:text-gray-900 disabled:opacity-40"
                  >
                    + Add phrase
                  </button>
                ) : null}
              </div>

              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {statement.searchPhrases.map((phrase, phraseIndex) => (
                  <div
                    key={`${statement.localId}-phrase-${phraseIndex}`}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={phrase}
                      onChange={(event) =>
                        updatePhrase(
                          statement.localId,
                          phraseIndex,
                          event.target.value
                        )
                      }
                      aria-label={`Problem ${index + 1} search phrase ${phraseIndex + 1}`}
                      placeholder="Short search phrase"
                      disabled={submitting}
                      className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none disabled:bg-gray-50"
                    />
                    {statement.searchPhrases.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          removePhrase(statement.localId, phraseIndex)
                        }
                        disabled={submitting}
                        aria-label={`Remove phrase ${phraseIndex + 1}`}
                        className="rounded-md px-2 py-1.5 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-40"
                      >
                        &times;
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={addStatement}
          disabled={statements.length >= MAX_STATEMENTS || submitting}
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + Add problem statement
        </button>
        <span className="text-xs text-gray-500">
          {statements.length} of {MAX_STATEMENTS} statements (minimum 1)
        </span>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      <div className="border-t border-gray-200 pt-5">
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-gray-900 px-5 py-3 text-sm font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {submitting ? "Starting search..." : "Find people with this problem"}
        </button>
      </div>
    </form>
  );
}
