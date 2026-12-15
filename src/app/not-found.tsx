import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-16">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2">
          <div className="text-muted-foreground flex items-center gap-2">
            <FileQuestion className="size-5" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-wide uppercase">404 · Not Found</span>
          </div>
          <CardTitle>Page not found</CardTitle>
          <CardDescription>
            The page or dossier you requested does not exist, may have been set to private, or was
            moved.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button asChild>
            <Link href="/">Go Home</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/demo">Interactive Demo</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/app/new">New Scan</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
