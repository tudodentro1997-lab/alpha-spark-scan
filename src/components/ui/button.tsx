import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold tracking-[-0.01em] ring-offset-background transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-0 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border border-white bg-white text-black shadow-andros-sm hover:-translate-y-px hover:bg-white/92 hover:shadow-andros-md active:translate-y-0",
        destructive: "border border-destructive/30 bg-destructive/90 text-destructive-foreground shadow-andros-sm hover:-translate-y-px hover:bg-destructive",
        outline: "border border-white/12 bg-black/35 text-foreground shadow-andros-xs hover:-translate-y-px hover:border-white/24 hover:bg-white/[0.06]",
        secondary: "border border-white/10 bg-[#06070B] text-secondary-foreground shadow-andros-xs hover:-translate-y-px hover:bg-[#0B0D12]",
        ghost: "text-muted-foreground hover:bg-white/[0.055] hover:text-foreground",
        link: "text-white/72 underline-offset-4 hover:text-white hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-lg px-3 text-xs",
        lg: "h-12 rounded-xl px-7",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
