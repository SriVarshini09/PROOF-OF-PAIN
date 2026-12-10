import Link from "next/link";
import { ProductInputForm } from "./product-input-form";

interface NewSearchPageProps {
  searchParams: Promise<{ url?: string | string[] }>;
}

export default async function NewSearchPage({
  searchParams,
}: NewSearchPageProps) {
  const resolvedParams = await searchParams;
  const rawUrl = Array.isArray(resolvedParams.url)
    ? resolvedParams.url[0]
    : resolvedParams.url;
  const initialUrl = typeof rawUrl === "string" ? rawUrl.trim() : "";

  return (
    <section className="mx-auto max-w-2xl space-y-6 text-[#161513]">
      <div>
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] transition-colors hover:text-[#161513]"
        >
          <span aria-hidden="true">&larr;</span>
          <span>Back to searches</span>
        </Link>
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-[#161513]">
          Start a new check
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
          Paste your product link or describe what you are building. Next, you
          will review and edit the problem statements before we search public
          posts.
        </p>
      </div>

      <div className="rounded-2xl border-2 border-[#161513] bg-white p-6 shadow-[6px_6px_0px_#161513] sm:p-7">
        <ProductInputForm initialUrl={initialUrl} />
      </div>
    </section>
  );
}
