import EmptyState from './EmptyState.jsx';

export default function ComingSoon({ icon, title, description }) {
  return (
    <div className="flex h-full flex-col">
      <EmptyState
        icon={icon}
        title={title}
        description={description || 'This area is being migrated to React and arrives in the next phase.'}
      />
    </div>
  );
}
