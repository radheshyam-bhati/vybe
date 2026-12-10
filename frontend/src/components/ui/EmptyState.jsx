import { MessageSquare } from 'lucide-react';

export default function EmptyState({ icon, title, description, action }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-card border border-border text-muted-foreground">
        {icon || <MessageSquare size={28} />}
      </div>
      {title && <h3 className="font-heading text-lg font-bold text-foreground">{title}</h3>}
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}
