import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { extractError, formatDate, inr } from '../../../../utils/format.js';
import { displayValue, getRows, getValue, labelize, rowId } from '../../utils/adminUtils.js';
import AdminImageUpload from '../AdminImageUpload.jsx';
import ActionMenu from '../ui/ActionMenu.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';
import DetailsDrawer from '../ui/DetailsDrawer.jsx';
import StatusPill from '../ui/StatusPill.jsx';
import { AdminEmpty, AdminError, AdminLoading } from '../ui/AdminStates.jsx';

/**
 * Shared data-table page used by every admin module.
 * Props, fetchers, action handlers, create/edit payloads and pagination are unchanged
 * from the previous implementation; only presentation and confirmation UI differ.
 */
export default function AdminResourcePage({
  title, subtitle, fetcher, columns, actions = [], filters = [], create, edit, headerActions = [], searchable = true, imageControl,
}) {
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: null, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [dialog, setDialog] = useState(false);
  const [recordToEdit, setRecordToEdit] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const [detailRow, setDetailRow] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 25 };
      if (query.trim()) params.q = query.trim();
      if (status) params.status = status;
      const result = await fetcher(params);
      setRows(getRows(result));
      const meta = result?.meta || result?.pagination || result?.data?.meta || {};
      setPagination({ total: meta.total ?? null, totalPages: meta.totalPages || 1 });
    } catch (err) {
      setError(extractError(err, 'Could not load this information.'));
    } finally {
      setLoading(false);
    }
  }, [fetcher, query, status, page]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const visibleColumns = useMemo(() => {
    if (columns?.length) return columns;
    if (!rows.length) return [];
    return Object.keys(rows[0]).filter((key) => !['__v', 'password', 'updatedAt', 'createdAt'].includes(key)).slice(0, 5).map((key) => ({ key, label: labelize(key) }));
  }, [columns, rows]);

  const ask = useCallback((options) => new Promise((resolve) => setConfirmState({ ...options, resolve })), []);
  const settle = (answer) => { confirmState?.resolve(answer); setConfirmState(null); };

  async function runAction(action, row) {
    const id = rowId(row);
    if (action.confirm) {
      const approved = await ask({
        title: action.label,
        message: action.confirmMessage || `Are you sure you want to ${action.label.toLowerCase()}?`,
        confirmLabel: action.label,
        tone: action.tone === 'danger' ? 'danger' : 'default',
      });
      if (!approved) return;
    }
    setBusyId(id);
    try {
      const payload = await action.run(row);
      if (payload === false) return;
      if (payload?.view) { setDetailRow(payload.view); return; }
      toast.success(action.success || `${action.label} completed`);
      setRefreshKey((key) => key + 1);
    } catch (err) {
      toast.error(extractError(err, `Could not ${action.label.toLowerCase()}.`));
    } finally {
      setBusyId('');
    }
  }

  async function submitCreate(event) {
    event.preventDefault();
    if (recordToEdit ? edit?.confirm : create?.confirm) {
      const approved = await ask({
        title: recordToEdit ? `Save ${edit.label?.toLowerCase() || 'changes'}` : `Create ${create.label?.toLowerCase() || 'record'}`,
        message: recordToEdit ? `Apply these changes to ${edit.label.toLowerCase()}?` : `Create this ${create.label.toLowerCase()}?`,
        confirmLabel: recordToEdit ? 'Save changes' : 'Create',
      });
      if (!approved) return;
    }
    setSaving(true);
    try {
      const payload = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== '' && value !== undefined));
      let result;
      if (recordToEdit && edit) {
        result = await edit.submit(rowId(recordToEdit), payload);
        if (result === false) return;
        toast.success(`${edit.label || 'Record'} updated`);
      } else {
        result = await create.submit(payload);
        if (result === false) return;
        toast.success(`${create.label || 'Record'} created`);
      }
      setDialog(false);
      setRecordToEdit(null);
      setForm({});
      setRefreshKey((key) => key + 1);
    } catch (err) {
      toast.error(extractError(err, 'Could not save this record.'));
    } finally {
      setSaving(false);
    }
  }

  function openCreate() {
    setRecordToEdit(null);
    setForm(create.initial || {});
    setDialog(true);
  }

  function openEdit(row) {
    const next = {};
    edit.fields.forEach((field) => {
      const value = getValue(row, field.name);
      next[field.name] = field.type === 'date' && value ? String(value).slice(0, 10) : value ?? '';
    });
    setRecordToEdit(row);
    setForm(next);
    setDialog(true);
  }

  function menuItems(row) {
    const items = [{ label: 'View details', onSelect: () => setDetailRow(row) }];
    if (edit) items.push({ label: edit.label || 'Edit', onSelect: () => edit.onEdit ? edit.onEdit(row) : openEdit(row) });
    actions.forEach((action, index) => items.push({
      label: action.label,
      tone: action.tone,
      disabled: Boolean(action.disabled?.(row)),
      divider: action.tone === 'danger' && !actions.slice(0, index).some((a) => a.tone === 'danger'),
      onSelect: () => runAction(action, row),
    }));
    return items;
  }

  const formFields = recordToEdit && edit ? edit.fields : create?.fields || [];
  const hasRowMenu = true;
  const recordCount = loading ? 'Updating…' : `${(pagination.total ?? rows.length).toLocaleString('en-IN')} record${(pagination.total ?? rows.length) === 1 ? '' : 's'}`;

  return (
    <section className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5">
      <div className="[&>div:first-child]:min-w-0 [&_[data-tw-admin-eyebrow]+h1]:mt-0 flex items-end justify-between gap-4 flex-wrap [&_h1]:m-0 [&_h1]:text-admin-ink [&_h1]:text-2xl [&_h1]:font-[650] [&_h1]:tracking-[-.35px] [&_h1]:leading-[1.25] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:max-w-[70ch] [&_p]:text-admin-muted [&_p]:text-[13px] max-[640px]:items-start max-[640px]:flex-col max-[640px]:gap-2.5">
        <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
        <div className="flex items-center justify-end gap-2 flex-wrap max-[640px]:justify-start">
          {headerActions.map((item) => (
            <button
              key={item.label}
              className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] ${item.tone || 'secondary'}`}
              onClick={async () => { try { const result = await item.run(); if (result === false) return; toast.success(item.success || 'Done'); setRefreshKey((key) => key + 1); } catch (err) { toast.error(extractError(err)); } }}
              disabled={item.disabled}
             data-tw-admin-button="" >{item.label}</button>
          ))}
          <button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" onClick={() => setRefreshKey((key) => key + 1)} title="Refresh" data-tw-admin-button="" ><RefreshCw size={15} className={loading ? 'animate-spin motion-reduce:animate-none motion-reduce:transition-none' : ''} /> Refresh</button>
          {create && <button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" onClick={openCreate} data-tw-admin-button="" ><Plus size={16} /> {create.label || 'Add new'}</button>}
        </div>
      </div>

      <div className="min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)]">
        <div className="min-h-14 flex items-center justify-between gap-3 flex-wrap py-2.5 px-3.5 border-b border-admin-border max-[640px]:items-stretch max-[640px]:flex-col">
          {searchable && (
            <label className="w-[min(340px,_100%)] h-[34px] flex items-center gap-2 py-0 px-2.5 border border-admin-border rounded-md text-admin-subtle bg-admin-white focus-within:border-admin-ink focus-within:shadow-[0_0_0_3px_#142a431f] [&_input]:w-full [&_input]:min-w-0 [&_input]:border-0 [&_input]:outline-none [&_input]:text-admin-text [&_input]:bg-transparent [&_input]:text-[13px] [&_input::placeholder]:text-admin-subtle max-[640px]:w-full"><Search size={16} />
              <input type="search" aria-label={`Search ${title}`} placeholder="Search…" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} />
              {query && <button type="button" className="grid place-items-center w-5.5 h-5.5 border-0 rounded-full text-admin-muted bg-transparent cursor-pointer hover:bg-admin-surface" aria-label="Clear search" onClick={() => { setPage(1); setQuery(''); }}><X size={14} /></button>}
            </label>
          )}
          <div className="[&_select]:h-[34px] [&_select]:py-0 [&_select]:px-2.5 [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:text-admin-text [&_select]:bg-admin-white [&_select]:text-[13px] [&_select:focus]:border-admin-ink [&_select:focus]:outline-none [&_select:focus]:shadow-[0_0_0_3px_#142a431f] flex items-center gap-2.5 flex-wrap max-[640px]:justify-between max-[640px]:[&_select]:flex-1 max-[640px]:[&_select]:min-w-0">
            {filters.map((filter) => (
              <select key={filter.key} aria-label={`Filter ${filter.label}`} value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
                <option value="">{filter.label}: all</option>
                {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            ))}
            <span className="text-admin-muted text-[12.5px] whitespace-nowrap">{recordCount}</span>
          </div>
        </div>

        {loading ? <AdminLoading message={`Loading ${title.toLowerCase()}…`} /> : error ? (
          <AdminError message={error} onRetry={() => setRefreshKey((key) => key + 1)} />
        ) : rows.length === 0 ? (
          <AdminEmpty title={`No ${title.toLowerCase()} found`} description={query || status ? 'Try adjusting your search or filters.' : 'There are no records to show yet.'} />
        ) : (
          <div className="w-full overflow-x-auto" data-tw-admin-table-wrap="" >
            <table className="w-full border-separate border-spacing-0 text-left [&_th]:py-2.5 [&_th]:px-3.5 [&_th]:border-b [&_th]:border-admin-border [&_th]:text-admin-muted-dark [&_th]:bg-admin-table-header [&_th]:text-[11.5px] [&_th]:font-bold [&_th]:tracking-[.01em] [&_th]:whitespace-nowrap [&_td]:max-w-[300px] [&_td]:overflow-hidden [&_td]:py-3 [&_td]:px-3.5 [&_td]:border-b [&_td]:border-admin-border-muted [&_td]:text-admin-text [&_td]:text-[13px] [&_td]:text-ellipsis [&_td]:whitespace-nowrap [&_td]:align-middle [&_tbody_tr:last-child_td]:border-b-0 [&_tbody_tr:hover_td]:bg-admin-surface-soft [&_th[data-tw-admin-action-cell]]:bg-admin-table-action [&_tbody_tr:hover_td[data-tw-admin-action-cell]]:bg-admin-surface-soft">
              <thead>
                <tr>
                  {visibleColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
                  {hasRowMenu && <th scope="col" className="w-[1%] sticky right-0 !overflow-visible text-right bg-admin-white" data-tw-admin-action-cell="" ><span className="absolute w-px h-px overflow-hidden sr-only whitespace-nowrap">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={rowId(row) || index}>
                    {visibleColumns.map((column) => {
                      const value = column.render ? column.render(row) : getValue(row, column.key);
                      let cell;
                      if (column.render) cell = value;
                      else if (column.status || typeof value === 'boolean') cell = <StatusPill value={typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value} />;
                      else if (column.currency) cell = <span className="tabular-nums">{inr(value)}</span>;
                      else if (column.date) cell = formatDate(value);
                      else cell = displayValue(value);
                      return <td key={column.key} data-label={column.label} title={typeof cell === 'string' ? cell : undefined}><span className={column.muted ? 'text-admin-muted' : ''}>{cell}</span></td>;
                    })}
                    <td className="w-[1%] sticky right-0 !overflow-visible text-right bg-admin-white" data-tw-admin-action-cell="" >
                      <div className="flex items-center justify-end gap-1.5">
                        {busyId === rowId(row) && <small className="text-admin-muted text-xs">Updating…</small>}
                        {imageControl && <AdminImageUpload image={imageControl.getImage(row)} alt={imageControl.alt?.(row) || `${title} image`} onUpload={(file, progress) => imageControl.upload(row, file, progress)} onRemove={() => imageControl.remove(row)} onChanged={() => setRefreshKey((key) => key + 1)} />}
                        <ActionMenu items={menuItems(row)} busy={busyId === rowId(row)} label={`Actions for ${displayValue(getValue(row, visibleColumns[0]?.key))}`} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="min-h-13 flex items-center justify-between py-2 px-3.5 border-t border-admin-border text-admin-muted text-[12.5px] [&>div]:flex [&>div]:gap-2 [&_[data-tw-admin-button]]:min-h-7.5">
              <span>Page {page} of {pagination.totalPages}</span>
              <div>
                <button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} data-tw-admin-button="" >Previous</button>
                <button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)} data-tw-admin-button="" >Next</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {dialog && (create || edit) && (
        <div className="fixed inset-0 z-[200] grid place-items-center p-5 bg-[rgb(16_24_40_/_48%)]" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(false); }}>
          <section className="w-[min(520px,_100%)] max-h-[90vh] overflow-y-auto p-5.5 rounded-xl bg-admin-white shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)] max-[640px]:p-4.5" role="dialog" aria-modal="true" aria-labelledby="admin-create-title">
            <div className="flex items-start justify-between mb-4 [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-[17px] [&_h2]:font-[650]">
              <div><h2 id="admin-create-title">{recordToEdit ? edit.label || 'Edit record' : create.label || 'Create record'}</h2></div>
              <button className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed" onClick={() => setDialog(false)} aria-label="Close" data-tw-admin-icon-button="" ><X size={18} /></button>
            </div>
            <form className="flex flex-col gap-3.5 [&_label]:flex [&_label]:flex-col [&_label]:gap-1.5 [&_label]:text-admin-text [&_label]:text-[13px] [&_label]:font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_textarea]:w-full [&_textarea]:min-h-[38px] [&_textarea]:py-2 [&_textarea]:px-[11px] [&_textarea]:border [&_textarea]:border-admin-border [&_textarea]:rounded-md [&_textarea]:outline-none [&_textarea]:text-admin-ink [&_textarea]:bg-admin-white [&_textarea]:text-[13px] [&_textarea]:resize-y [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_textarea:focus]:border-admin-ink [&_textarea:focus]:shadow-[0_0_0_3px_#142a431f] [&_input[type=checkbox]]:w-4 [&_input[type=checkbox]]:h-4 [&_input[type=checkbox]]:min-h-4 [&_input[type=checkbox]]:flex-[0_0_16px] [&_input[type=checkbox]]:m-0 [&_input[type=checkbox]]:p-0 [&_input[type=checkbox]]:accent-admin-ink [&_[data-tw-admin-image-input]]:hidden [&_[data-tw-homepage-visibility-toggle]]:inline-flex [&_[data-tw-homepage-visibility-toggle]]:flex-row [&_[data-tw-homepage-visibility-toggle]]:items-center [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:min-h-[15px] [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:p-0 [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:border-0 gap-3" onSubmit={submitCreate}>
              {formFields.map((field) => (
                <label key={field.name} className={field.type === 'checkbox' ? '!flex !flex-row items-center !gap-[9px] [&_[data-tw-admin-field-help]]:basis-full [&_input[type=checkbox]]:w-4 [&_input[type=checkbox]]:h-4 [&_input[type=checkbox]]:min-h-4 [&_input[type=checkbox]]:flex-[0_0_16px] [&_input[type=checkbox]]:m-0 [&_input[type=checkbox]]:p-0 [&_input[type=checkbox]]:accent-admin-ink' : undefined}>
                  {field.label}
                  {field.description && <small className="text-admin-muted text-xs font-normal leading-normal" data-tw-admin-field-help="" >{field.description}</small>}
                  {field.type === 'textarea' ? (
                    <textarea required={field.required !== false} rows={4} value={form[field.name] ?? ''} onChange={(e) => setForm({ ...form, [field.name]: e.target.value })} placeholder={field.placeholder} />
                  ) : field.type === 'select' ? (
                    <select required={field.required !== false} value={form[field.name] ?? ''} onChange={(e) => setForm({ ...form, [field.name]: e.target.value })}>
                      <option value="">Select…</option>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  ) : field.type === 'checkbox' ? (
                    <input type="checkbox" checked={Boolean(form[field.name])} onChange={(e) => setForm({ ...form, [field.name]: e.target.checked })} />
                  ) : (
                    <input required={field.required !== false} type={field.type || 'text'} min={field.min} max={field.max} minLength={field.minLength} value={form[field.name] ?? ''} onChange={(e) => setForm({ ...form, [field.name]: field.type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value })} placeholder={field.placeholder} />
                  )}
                </label>
              ))}
              <div className="flex justify-end gap-2 mt-4.5" data-tw-admin-modal-actions="" >
                <button type="button" className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" onClick={() => { setDialog(false); setRecordToEdit(null); }} data-tw-admin-button="" >Cancel</button>
                <button type="submit" className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" disabled={saving} data-tw-admin-button="" >{saving ? 'Saving…' : recordToEdit ? 'Save changes' : 'Create record'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      <ConfirmDialog open={Boolean(confirmState)} title={confirmState?.title} message={confirmState?.message} confirmLabel={confirmState?.confirmLabel} tone={confirmState?.tone} onConfirm={() => settle(true)} onCancel={() => settle(false)} />
      <DetailsDrawer record={detailRow} title={title} onClose={() => setDetailRow(null)} />
    </section>
  );
}