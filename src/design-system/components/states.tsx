import type { ReactNode } from 'react';

type StateProps = { title: string; description?: string; action?: ReactNode };
export function EmptyState({ title, description, action }: StateProps) {
  return <div className="ads-state"><p className="ads-state-title">{title}</p>{description && <p>{description}</p>}{action}</div>;
}
export function ErrorState({ title, description, action }: StateProps) {
  return <div role="alert" className="ads-state ads-state--error"><p className="ads-state-title">{title}</p>{description && <p>{description}</p>}{action}</div>;
}
export function LoadingState({ label }: { label: string }) {
  return <div role="status" className="ads-state">{label}</div>;
}
export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return <div className="ads-section-header"><h2>{title}</h2>{action}</div>;
}
