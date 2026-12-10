import Link from "next/link";

export function PublicHeader() {
  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link
          href="/"
          className="text-base font-semibold tracking-tight text-gray-900"
        >
          Proof of Pain
        </Link>

        <nav
          aria-label="Public navigation"
          className="flex items-center gap-3 sm:gap-5"
        >
          <Link
            href="/demo"
            className="text-sm font-medium text-gray-600 transition-colors hover:text-gray-900"
          >
            Try live demo
          </Link>
          <Link
            href="/login"
            className="text-sm font-medium text-gray-600 transition-colors hover:text-gray-900"
          >
            Sign in
          </Link>
          <Link
            href="/app/new"
            className="rounded-lg bg-gray-900 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-800"
          >
            Start free check
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-gray-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-8 text-sm text-gray-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="font-medium text-gray-700">Proof of Pain</p>
        <div className="flex items-center gap-6">
          <Link
            href="/privacy"
            className="transition-colors hover:text-gray-900"
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="transition-colors hover:text-gray-900"
          >
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}
