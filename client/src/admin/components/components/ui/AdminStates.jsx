import { AlertCircle, Inbox, LoaderCircle } from 'lucide-react';

export function AdminLoading({ message = 'Loading…' }) {
  return <div className="flex flex-col items-center justify-center gap-1.5 py-11 px-5 text-admin-muted text-center [&_strong]:text-admin-ink [&_strong]:text-sm [&_strong]:font-semibold [&_p]:max-w-[42ch] [&_p]:m-0" role="status"><LoaderCircle size={20} className="animate-spin motion-reduce:animate-none motion-reduce:transition-none" /><span>{message}</span></div>;
}

export function AdminEmpty({ title = 'Nothing to show', description, action }) {
  return <div className="flex flex-col items-center justify-center gap-1.5 py-11 px-5 text-admin-muted text-center [&_strong]:text-admin-ink [&_strong]:text-sm [&_strong]:font-semibold [&_p]:max-w-[42ch] [&_p]:m-0"><span className="w-10 h-10 grid place-items-center mb-1.5 rounded-full text-admin-muted bg-admin-surface"><Inbox size={20} /></span><strong>{title}</strong>{description && <p>{description}</p>}{action}</div>;
}

export function AdminError({ message = 'We couldn’t load this just now.', onRetry }) {
  return (
    <div className="flex items-start gap-3 m-4 py-3.5 px-4 border border-admin-danger-border rounded-lg text-admin-danger bg-admin-danger-bg-soft [&_strong]:text-admin-text-danger [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-1.5 [&_p]:text-admin-text-danger-muted" role="alert"><AlertCircle size={20} />
      <div><strong>We couldn’t load this data</strong><p>{message}</p>{onRetry && <button type="button" className="p-0 border-0 text-admin-ink bg-transparent text-[13px] font-semibold cursor-pointer underline underline-offset-[2px]" onClick={onRetry}>Try again</button>}</div>
    </div>
  );
}
