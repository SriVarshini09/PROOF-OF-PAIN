import Link from "next/link";

export default function SearchesPage() {
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">
            Your searches
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Start a new check to see if people publicly talk about your problem.
          </p>
        </div>
        <Link
          href="/app/new"
          className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
        >
          New check
        </Link>
      </div>

      <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
        <p className="text-sm text-gray-600">No searches yet.</p>
        <div className="mt-4">
          <Link
            href="/app/new"
            className="inline-block rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            Run your first check
          </Link>
        </div>
      </div>
    </section>
  );
}
