"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { pkceStorage } from "@/lib/auth/pkce";
import { ArrowRight, CheckCircle2, Loader2, Mail, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function LoginForm() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? "/app/history";
  const callbackError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(callbackError);
  const [isSendingLink, setIsSendingLink] = useState(false);
  const [isStartingOAuth, setIsStartingOAuth] = useState(false);

  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return null;
    return createClient(url, anonKey, {
      auth: {
        flowType: "pkce",
        storageKey: "pop-login",
        detectSessionInUrl: false,
        autoRefreshToken: false,
        storage: pkceStorage,
      },
    });
  }, []);

  const handleMagicLink = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!email.trim()) {
      setErrorMessage("Enter your email address to receive a magic link.");
      return;
    }

    if (!supabase) {
      setErrorMessage(
        "Supabase Auth environment variables are not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable sign-in."
      );
      return;
    }

    setIsSendingLink(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo },
      });
      if (error) {
        throw error;
      }
      setStatusMessage(
        "Magic link sent! Open your inbox and click the link to sign in and automatically claim your workspace history."
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to send magic link.");
    } finally {
      setIsSendingLink(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setErrorMessage(null);
    if (!supabase) {
      setErrorMessage(
        "Supabase Auth environment variables are not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable Google sign-in."
      );
      return;
    }

    setIsStartingOAuth(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        throw error;
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to start Google sign-in.");
      setIsStartingOAuth(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-12">
      <div className="mb-6 text-center">
        <Link href="/" className="inline-flex items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
            PP
          </span>
          <span className="text-lg">Proof of Pain</span>
        </Link>
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <Badge variant="secondary" className="w-fit">
            Zero-Friction Workspace Claim
          </Badge>
          <CardTitle className="text-2xl">Sign in to your workspace</CardTitle>
          <CardDescription>
            Keep your anonymous demand scans, competitors, and Conversation Tracker history when you
            sign in with Magic Link or Google.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleGoogleOAuth}
            disabled={isStartingOAuth}
          >
            {isStartingOAuth ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ShieldCheck className="size-4" />
            )}
            Continue with Google
          </Button>

          <div className="relative flex items-center justify-center">
            <span className="bg-border h-px w-full" />
            <span className="bg-card text-muted-foreground absolute px-2 text-xs">
              or sign in with email
            </span>
          </div>

          <form onSubmit={handleMagicLink} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-sm font-medium">
                Work email
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@company.com"
                className="border-input bg-background focus:ring-ring w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2"
              />
            </div>

            <Button type="submit" className="w-full" disabled={isSendingLink}>
              {isSendingLink ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Sending Magic Link…
                </>
              ) : (
                <>
                  <Mail className="size-4" />
                  Send Magic Link
                  <ArrowRight className="size-4" />
                </>
              )}
            </Button>
          </form>

          {statusMessage ? (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900"
            >
              {errorMessage}
            </div>
          ) : null}

          <div className="text-muted-foreground flex items-center justify-between pt-2 text-xs">
            <Link href="/app/new" className="hover:text-foreground underline underline-offset-4">
              Run 1 free check first
            </Link>
            <Link href="/pricing" className="hover:text-foreground underline underline-offset-4">
              View pricing
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="text-muted-foreground flex min-h-screen items-center justify-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" />
          Loading sign-in…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
