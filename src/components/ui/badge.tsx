import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[-0.01em] transition-colors focus:outline-none focus:ring-0",
  {
    variants: {
      variant: {
        default: "border-primary/25 bg-primary/14 text-primary hover:bg-primary/18",
        secondary: "border-border/75 bg-secondary/75 text-secondary-foreground hover:bg-secondary/90",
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
