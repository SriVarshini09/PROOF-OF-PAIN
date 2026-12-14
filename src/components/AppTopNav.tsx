"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Clock,
  CreditCard,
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

  const navItems = [
    { href: "/app/new", label: "New Scan", icon: Plus },
    { href: "/app/history", label: "History", icon: Clock },
    { href: "/app/tracker", label: "Tracker", icon: MessageSquareText },
    { href: "/app/radar", label: "Radar", icon: Radar },
    { href: "/pricing", label: "Pricing", icon: CreditCard },
  ] as const;

  return (
    <header className="bg-card/80 sticky top-0 z-20 border-b backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-5">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-md text-xs font-bold">
              PP
            </span>
            <span className="hidden sm:inline">Proof of Pain</span>
          </Link>

          <nav className="flex items-center gap-1" aria-label="Workspace navigation">
            {navItems.map(({ href, label, icon: Icon }) => {
              const isActive = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {summary?.workspace ? (
            <Badge variant="outline" className="hidden gap-1 sm:inline-flex">
              <span className="uppercase">{summary.workspace.planTier}</span>
              <span>·</span>
              <span>{summary.workspace.creditsRemaining} credits</span>
            </Badge>
          ) : null}

          {summary?.user ? (
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground hidden max-w-[140px] truncate text-xs md:inline-flex md:items-center md:gap-1">
                <User className="size-3.5 shrink-0" />
                {summary.user.email ?? "Signed in"}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleSignOut()}
                disabled={isSigningOut}
              >
                <LogOut className="size-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </Button>
            </div>
          ) : (
            <Button asChild variant="outline" size="sm">
              <Link href="/auth/login">
                <LogIn className="size-3.5" />
                Sign In
              </Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
