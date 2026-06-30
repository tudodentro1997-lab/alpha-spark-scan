import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded-md border border-border/40 bg-muted/55 shadow-andros-xs", className)} {...props} />;
}

export { Skeleton };
