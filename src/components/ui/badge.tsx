import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors focus:outline-none focus:ring-0",
  {
    variants: {
      variant: {
        default: "border-white/10 bg-white/[0.055] text-white/78 hover:bg-white/[0.075]",
        secondary: "border-border/70 bg-secondary/70 text-secondary-foreground hover:bg-secondary/90",
        destructive: "border-destructive/25 bg-destructive/12 text-destructive hover:bg-destructive/16",
        outline: "border-border/80 bg-card/45 text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
