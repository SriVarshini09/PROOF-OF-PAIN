import { PublicFooter, PublicHeader } from "@/components/public-shell";
import { LiveCheckClient } from "./live-check-client";

export const dynamic = "force-dynamic";

export default async function LiveCheckPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const { url } = await searchParams;
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF8F4] text-[#161513]">
      <PublicHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <LiveCheckClient initialUrl={typeof url === "string" ? url : ""} />
      </main>
      <PublicFooter />
    </div>
  );
}
