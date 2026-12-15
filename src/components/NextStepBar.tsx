import Link from "next/link";
import { ArrowRight, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface NextStepAction {
  label: string;
  href: string;
  variant?: "default" | "outline";
}

interface NextStepBarProps {
  title: string;
  description: string;
  primaryAction: NextStepAction;
  secondaryAction?: NextStepAction;
}

export function NextStepBar({
  title,
  description,
  primaryAction,
  secondaryAction,
}: NextStepBarProps) {
  return (
    <aside
      aria-label="What to do next"
      className="bg-secondary/50 flex flex-col justify-between gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
    >
      <div className="flex items-start gap-2.5">
        <Compass className="text-primary mt-0.5 size-4 shrink-0" />
        <div className="space-y-0.5">
          <p className="text-xs font-semibold tracking-tight sm:text-sm">Next: {title}</p>
          <p className="text-muted-foreground text-xs">{description}</p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {secondaryAction ? (
          <Button asChild variant={secondaryAction.variant ?? "outline"} size="sm">
            <Link href={secondaryAction.href}>{secondaryAction.label}</Link>
          </Button>
        ) : null}
        <Button asChild variant={primaryAction.variant ?? "default"} size="sm">
          <Link href={primaryAction.href}>
            {primaryAction.label}
            <ArrowRight className="size-3.5" />
          </Link>
        </Button>
      </div>
    </aside>
  );
}
