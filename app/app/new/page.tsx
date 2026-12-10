import Link from "next/link";
import { ProductInputForm } from "./product-input-form";

export default function NewSearchPage() {
  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/app"
          className="text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          &larr; Back to searches
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-gray-900">
          Start a new check
        </h1>
        <p className="mt-1.5 text-sm text-gray-600">
          Tell us what you are building. Next, you will review and edit the
          problem statements before we search public posts.
        </p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <ProductInputForm />
      </div>
    </section>
  );
}
