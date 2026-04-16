import React from 'react';
import { type Signal } from "@/lib/crypto-data";
import { TrendingUp, TrendingDown, Clock } from "lucide-react";

interface SignalBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  signal: Signal;
  size?: "sm" | "md" | "lg";
  isUnconfirmedScalp?: boolean;
}

export const SignalBadge = React.forwardRef<HTMLSpanElement, SignalBadgeProps>(
  ({ signal, size = "md", isUnconfirmedScalp, className, ...props }, ref) => {
    const sizeClasses = {
      sm: "px-2 py-0.5 text-xs gap-1",
      md: "px-3 py-1 text-sm gap-1.5",
      lg: "px-4 py-1.5 text-base gap-2",
    };

    const iconSize = size === "sm" ? 12 : size === "md" ? 14 : 18;

    const bgClass =
      signal === "Long"
        ? "gradient-bg-long"
        : signal === "Short"
        ? "gradient-bg-short"
        : "gradient-bg-wait";

    const Icon = signal === "Long" ? TrendingUp : signal === "Short" ? TrendingDown : Clock;

    return (
      <div className="flex items-center gap-2">
        <span
          ref={ref}
          className={`inline-flex items-center font-semibold rounded-full text-background ${bgClass} ${sizeClasses[size]} ${className || ""}`}
          {...props}
        >
          <Icon size={iconSize} />
          {signal}
        </span>
        {isUnconfirmedScalp && (
          <span className="text-[10px] uppercase font-bold text-yellow-500 bg-yellow-500/10 px-1.5 py-0.5 rounded border border-yellow-500/20 whitespace-nowrap">
            ⚡ Não confirmado
          </span>
        )}
      </div>
    );
  }
);

SignalBadge.displayName = "SignalBadge";
