import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium text-gray-500">Proof of Pain</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-gray-900 sm:text-4xl">
        Check if people really have the problem you want to solve.
      </h1>
      <p className="mt-4 text-base text-gray-600">
        Search public complaints across Hacker News, GitHub issues, Stack
        Exchange, and the web. Get an honest Go, Maybe, or Rethink verdict
        before you build.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/login"
          className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
        >
          Sign in
        </Link>
        <Link
          href="/app"
          className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Open app
        </Link>
      </div>
    </main>
  );
}
