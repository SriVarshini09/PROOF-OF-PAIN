"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-lg items-center justify-center py-16">
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <div className="flex items-center gap-2 text-amber-600">
            <AlertTriangle className="size-5" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-wide uppercase">Workspace Error</span>
          </div>
          <CardTitle>Unable to load this workspace view</CardTitle>
          <CardDescription>
            A transient error interrupted this workspace screen. You can retry without losing saved
            scans or credits.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error.digest && (
            <p className="text-muted-foreground font-mono text-xs">Reference: {error.digest}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={reset}>
              <RotateCcw className="size-4" />
              Retry
            </Button>
            <Button asChild variant="outline">
              <Link href="/app/history">Scan History</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/app/new">New Scan</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
