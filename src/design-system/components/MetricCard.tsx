import type { ElementType, HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { AndrosCard } from './AndrosCard';

export interface MetricCardProps extends HTMLAttributes<HTMLDivElement> {
  label: string;
  value: string;
  icon: ElementType;
  surface?: 'default' | 'radar';
}
export function MetricCard({ label, value, icon: Icon, surface = 'default', className, ...props }: MetricCardProps) {
  return <AndrosCard surface={surface} className={cn('ads-metric min-w-0 p-2', className)} {...props}>
    <Icon className="ads-metric-icon shrink-0" size={18} aria-hidden="true" />
    <div className="min-w-0"><span className="ads-metric-label block break-words text-xs leading-tight">{label}</span><span className="ads-metric-value mt-1 block break-all text-lg font-semibold">{value}</span></div>
  </AndrosCard>;
}
