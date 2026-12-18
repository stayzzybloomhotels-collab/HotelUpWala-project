import { AlertCircle, Inbox, LoaderCircle } from 'lucide-react';

export function AdminLoading({ message = 'Loading…' }) {
  return <div className="admin-state" role="status"><LoaderCircle size={20} className="admin-spin" /><span>{message}</span></div>;
}

export function AdminEmpty({ title = 'Nothing to show', description, action }) {
  return <div className="admin-state"><span className="admin-state-icon"><Inbox size={20} /></span><strong>{title}</strong>{description && <p>{description}</p>}{action}</div>;
}

export function AdminError({ message = 'We couldn’t load this just now.', onRetry }) {
  return (
    <div className="admin-error" role="alert"><AlertCircle size={20} />
      <div><strong>We couldn’t load this data</strong><p>{message}</p>{onRetry && <button type="button" className="admin-text-button" onClick={onRetry}>Try again</button>}</div>
    </div>
  );
}
