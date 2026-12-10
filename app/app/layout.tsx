import Link from "next/link";
import { redirect } from "next/navigation";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  let creditBalance = 0;
  const { data: creditRow } = await supabase
    .from("credits")
    .select("balance")
    .eq("user_id", user.id)
    .maybeSingle();

  if (creditRow && typeof creditRow.balance === "number") {
    creditBalance = creditRow.balance;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/app"
              className="text-base font-semibold tracking-tight text-gray-900"
            >
              Proof of Pain
            </Link>
            <nav
              aria-label="Main navigation"
              className="flex flex-wrap items-center gap-4 text-sm text-gray-600"
            >
              <Link href="/app" className="hover:text-gray-900">
                Searches
              </Link>
              <Link href="/app/new" className="hover:text-gray-900">
                New check
              </Link>
              <Link href="/app/tracker" className="hover:text-gray-900">
                Tracker
              </Link>
              <Link href="/app/buy" className="hover:text-gray-900">
                Buy credits
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3 text-sm">
            <Link
              href="/app/buy"
              className="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-800 hover:bg-gray-200"
            >
              {creditBalance} {creditBalance === 1 ? "credit" : "credits"}
            </Link>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
