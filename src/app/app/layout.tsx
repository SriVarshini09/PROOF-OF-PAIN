import Link from "next/link";
import { ShieldCheck, Plus, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-card/80 sticky top-0 z-20 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-md text-xs font-bold">
              PP
            </span>
            <span>Proof of Pain</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-muted-foreground hidden items-center gap-1.5 text-xs md:inline-flex">
              <ShieldCheck className="size-3.5" />
              Public non-social venues · 90d verbatim lock
            </span>
            <Button asChild variant="outline" size="sm">
              <Link href="/app/tracker">
                <MessageSquareText className="size-4" />
                Tracker
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/app/new">
                <Plus className="size-4" />
                New Scan
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
