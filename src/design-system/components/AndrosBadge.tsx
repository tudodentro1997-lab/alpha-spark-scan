import { Badge, type BadgeProps } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import './system.css';

export const AndrosBadge = ({ className, ...props }: BadgeProps) => <Badge className={cn('ads-badge', className)} {...props} />;
