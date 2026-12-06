import * as React from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import './system.css';

export interface AndrosCardProps extends React.HTMLAttributes<HTMLDivElement> { surface?: 'default' | 'radar' }
export const AndrosCard = React.forwardRef<HTMLDivElement, AndrosCardProps>(({ surface = 'default', className, ...props }, ref) => (
  <Card ref={ref} className={cn('ads-card', surface === 'radar' && 'radar-premium-card', className)} {...props} />
));
AndrosCard.displayName = 'AndrosCard';
