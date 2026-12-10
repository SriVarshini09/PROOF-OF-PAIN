import Link from "next/link";

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-[#161513]/12 bg-[#FAF8F4]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <Link
          href="/"
          className="group inline-flex shrink-0 items-center gap-2.5 text-[#161513]"
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-[#161513] bg-[#E84D2B] font-mono text-xs font-bold tracking-tight text-white shadow-[2px_2px_0px_#161513] transition-transform group-hover:-translate-y-0.5">
            PP
          </span>
          <span className="whitespace-nowrap font-serif text-lg font-semibold tracking-tight">
            Proof of Pain
          </span>
        </Link>

        <nav
          aria-label="Public navigation"
          className="flex items-center gap-2 sm:gap-5"
        >
          <Link
            href="/demo"
            className="hidden whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium text-[#57534E] transition-colors hover:bg-[#EFECE5] hover:text-[#161513] sm:inline-flex"
          >
            Try live demo
          </Link>
          <Link
            href="/login"
            className="hidden whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm font-medium text-[#57534E] transition-colors hover:bg-[#EFECE5] hover:text-[#161513] sm:inline-flex"
          >
            Sign in
          </Link>
          <Link
            href="/app/new"
            className="inline-flex shrink-0 whitespace-nowrap items-center justify-center rounded-lg border-2 border-[#161513] bg-[#E84D2B] px-3.5 py-2 text-sm font-semibold text-white shadow-[3px_3px_0px_#161513] transition-all hover:-translate-y-0.5 hover:bg-[#D44020] active:translate-y-0 active:shadow-[1px_1px_0px_#161513]"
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
    <footer className="border-t border-[#161513]/12 bg-[#FAF8F4]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 text-sm text-[#57534E] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#161513] bg-[#161513] font-mono text-[10px] font-bold text-[#FAF8F4]">
            PP
          </span>
          <p className="font-serif font-semibold text-[#161513]">
            Proof of Pain
          </p>
          <span className="hidden text-[#A8A29E] sm:inline">&middot;</span>
          <span className="hidden text-xs text-[#78716C] sm:inline">
            Public posts only. No scraping private networks.
          </span>
        </div>
        <div className="flex items-center gap-6 font-medium">
          <Link
            href="/demo"
            className="transition-colors hover:text-[#161513]"
          >
            Live demo
          </Link>
          <Link
            href="/privacy"
            className="transition-colors hover:text-[#161513]"
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="transition-colors hover:text-[#161513]"
          >
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}
