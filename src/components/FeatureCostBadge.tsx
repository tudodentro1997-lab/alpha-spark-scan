import { useAuth } from "@/context/AuthContext";
import { FEATURE_COSTS, type FeatureCostKey } from "@/lib/feature-costs";
import { cn } from "@/lib/utils";

type FeatureCostBadgeProps = {
  feature: FeatureCostKey;
  className?: string;
};

export function FeatureCostBadge({ feature, className }: FeatureCostBadgeProps) {
  const { isAdmin } = useAuth();

  return (
    <span
      className={cn(
        "whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[8px] font-black uppercase md:text-[9px]",
        isAdmin ? "bg-cyan-400/15 text-cyan-300" : "bg-amber-500/20 text-amber-400",
        className
      )}
    >
      {isAdmin ? "Incluído para admin" : `${FEATURE_COSTS[feature]} Créditos`}
    </span>
  );
}
