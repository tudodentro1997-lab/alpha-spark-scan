import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold tracking-[-0.01em] ring-offset-background transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-0 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-gradient-to-b from-white to-[#E2E8F0] text-slate-950 font-bold border border-white hover:from-slate-100 hover:to-[#CBD5E1] shadow-[0_2px_10px_rgba(255,255,255,0.1)] hover:shadow-[0_4px_20px_rgba(255,255,255,0.25)] hover:-translate-y-px active:translate-y-0 transition-all duration-200",
        destructive: "border border-rose-500/30 bg-rose-600/90 text-white hover:bg-rose-600 hover:shadow-[0_0_15px_rgba(239,68,68,0.2)] hover:-translate-y-px active:translate-y-0 transition-all duration-200",
        outline: "border border-white/20 bg-white/[0.04] text-white hover:bg-white/[0.1] hover:border-white/40 hover:shadow-[0_0_15px_rgba(255,255,255,0.05)] hover:-translate-y-px active:translate-y-0 transition-all duration-200",
        secondary: "border border-white/15 bg-white/[0.08] text-white hover:bg-white/[0.16] hover:border-white/30 hover:shadow-[0_0_15px_rgba(255,255,255,0.08)] hover:-translate-y-px active:translate-y-0 transition-all duration-200",
        ghost: "text-white/70 hover:bg-white/[0.08] hover:text-white transition-all duration-200",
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
