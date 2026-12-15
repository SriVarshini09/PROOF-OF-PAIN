"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Clock,
  CreditCard,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquareText,
  Plus,
  Radar,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface WorkspaceNavSummary {
  user: { id: string; email: string | null } | null;
  workspace: {
    id: string;
    planTier: "free" | "starter" | "pro" | "agency";
    creditsRemaining: number;
  } | null;
}

const NAV_ITEMS = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/app/new", label: "New Scan", icon: Plus, exact: false },
  { href: "/app/history", label: "History", icon: Clock, exact: false },
  { href: "/app/tracker", label: "Tracker", icon: MessageSquareText, exact: false },
  { href: "/app/radar", label: "Radar", icon: Radar, exact: false },
  { href: "/pricing", label: "Pricing", icon: CreditCard, exact: false },
] as const;

export function AppTopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [summary, setSummary] = useState<WorkspaceNavSummary | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadSummary() {
      try {
        const res = await fetch("/api/workspaces/me", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as WorkspaceNavSummary;
        if (active) {
          setSummary(data);
        }
      } catch {
        // Ignore transient nav fetch errors
      }
    }
    void loadSummary();
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
      setSummary((prev) => (prev ? { ...prev, user: null } : null));
      router.refresh();
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <header className="bg-card/85 sticky top-0 z-20 border-b backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4 lg:gap-5">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight whitespace-nowrap"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
              PP
            </span>
            <span>Proof of Pain</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Workspace navigation">
            {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
              const isActive = exact
                ? pathname === href
                : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                    isActive
                      ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80"
                      : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {summary?.workspace ? (
            <Badge variant="outline" className="hidden gap-1 whitespace-nowrap lg:inline-flex">
              <span className="uppercase">{summary.workspace.planTier}</span>
              <span>·</span>
              <span>{summary.workspace.creditsRemaining} credits</span>
            </Badge>
          ) : null}

          {summary?.user ? (
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground hidden max-w-[140px] truncate text-xs xl:inline-flex xl:items-center xl:gap-1">
                <User className="size-3.5 shrink-0" />
                {summary.user.email ?? "Signed in"}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="whitespace-nowrap"
                onClick={() => void handleSignOut()}
                disabled={isSigningOut}
              >
                <LogOut className="size-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </Button>
            </div>
          ) : (
            <Button asChild variant="outline" size="sm" className="whitespace-nowrap">
              <Link href="/auth/login">
                <LogIn className="size-3.5" />
                Sign In
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Mobile horizontal nav bar */}
      <nav className="bg-card/95 border-t md:hidden" aria-label="Mobile workspace navigation">
        <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-3 py-1.5">
          {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
            const isActive = exact
              ? pathname === href
              : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                  isActive
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
