import * as React from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import './system.css';

export interface AndrosButtonProps extends Omit<ButtonProps, 'variant'> { tone?: 'primary' | 'secondary' | 'danger' }
export const AndrosButton = React.forwardRef<HTMLButtonElement, AndrosButtonProps>(({ tone = 'secondary', className, type = 'button', ...props }, ref) => (
  <Button ref={ref} type={type} variant="outline" className={cn('ads-button', `ads-button--${tone}`, className)} {...props} />
));
AndrosButton.displayName = 'AndrosButton';

export { AndrosBadge } from './AndrosBadge';
export const AndrosInput = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(({ className, ...props }, ref) => <Input ref={ref} className={cn('ads-input', className)} {...props} />);
AndrosInput.displayName = 'AndrosInput';

export { AndrosCard, type AndrosCardProps } from './AndrosCard';
export { MetricCard, type MetricCardProps } from './MetricCard';

export { Select as AndrosSelect, SelectContent as AndrosSelectContent, SelectItem as AndrosSelectItem, SelectTrigger as AndrosSelectTrigger, SelectValue as AndrosSelectValue } from '@/components/ui/select';
export { Tabs as AndrosTabs, TabsContent as AndrosTabsContent, TabsList as AndrosTabsList, TabsTrigger as AndrosTabsTrigger } from '@/components/ui/tabs';
export { Dialog as AndrosModal, DialogContent as AndrosModalContent, DialogDescription as AndrosModalDescription, DialogTitle as AndrosModalTitle, DialogTrigger as AndrosModalTrigger } from '@/components/ui/dialog';
export { Tooltip as AndrosTooltip, TooltipContent as AndrosTooltipContent, TooltipProvider as AndrosTooltipProvider, TooltipTrigger as AndrosTooltipTrigger } from '@/components/ui/tooltip';
export { Progress as ProgressIndicator } from '@/components/ui/progress';
export { Separator as AndrosDivider } from '@/components/ui/separator';
export { MarketPrice, MarketStatus, RiskBadge, TechnicalScore, TradeLevels } from './financial';
export { EmptyState, ErrorState, LoadingState, SectionHeader } from './states';
