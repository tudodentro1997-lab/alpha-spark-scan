import { type Signal } from "@/lib/crypto-data";
import { TrendingUp, TrendingDown, Clock } from "lucide-react";

interface SignalBadgeProps {
  signal: Signal;
  size?: "sm" | "md" | "lg";
}

export function SignalBadge({ signal, size = "md" }: SignalBadgeProps) {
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
    <span
      className={`inline-flex items-center font-semibold rounded-full text-background ${bgClass} ${sizeClasses[size]}`}
    >
      <Icon size={iconSize} />
      {signal}
    </span>
  );
}
