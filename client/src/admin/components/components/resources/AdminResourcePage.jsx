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
    if (edit) items.push({ label: 'Edit', onSelect: () => openEdit(row) });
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
    <section className="admin-page">
      <div className="admin-page-heading">
        <div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
        <div className="admin-heading-actions">
          {headerActions.map((item) => (
            <button
              key={item.label}
              className={`admin-button ${item.tone || 'secondary'}`}
              onClick={async () => { try { const result = await item.run(); if (result === false) return; toast.success(item.success || 'Done'); setRefreshKey((key) => key + 1); } catch (err) { toast.error(extractError(err)); } }}
              disabled={item.disabled}
            >{item.label}</button>
          ))}
          <button className="admin-button secondary" onClick={() => setRefreshKey((key) => key + 1)} title="Refresh"><RefreshCw size={15} className={loading ? 'admin-spin' : ''} /> Refresh</button>
          {create && <button className="admin-button primary" onClick={openCreate}><Plus size={16} /> {create.label || 'Add new'}</button>}
        </div>
      </div>

      <div className="admin-panel">
        <div className="admin-table-toolbar">
          {searchable && (
            <label className="admin-search"><Search size={16} />
              <input type="search" aria-label={`Search ${title}`} placeholder="Search…" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} />
              {query && <button type="button" className="admin-search-clear" aria-label="Clear search" onClick={() => { setPage(1); setQuery(''); }}><X size={14} /></button>}
            </label>
          )}
          <div className="admin-toolbar-filters">
            {filters.map((filter) => (
              <select key={filter.key} aria-label={`Filter ${filter.label}`} value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
                <option value="">{filter.label}: all</option>
                {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            ))}
            <span className="admin-record-count">{recordCount}</span>
          </div>
        </div>

        {loading ? <AdminLoading message={`Loading ${title.toLowerCase()}…`} /> : error ? (
          <AdminError message={error} onRetry={() => setRefreshKey((key) => key + 1)} />
        ) : rows.length === 0 ? (
          <AdminEmpty title={`No ${title.toLowerCase()} found`} description={query || status ? 'Try adjusting your search or filters.' : 'There are no records to show yet.'} />
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  {visibleColumns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
                  {hasRowMenu && <th scope="col" className="admin-action-cell"><span className="admin-sr-only">Actions</span></th>}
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
                      else if (column.currency) cell = <span className="admin-num">{inr(value)}</span>;
                      else if (column.date) cell = formatDate(value);
                      else cell = displayValue(value);
                      return <td key={column.key} data-label={column.label} title={typeof cell === 'string' ? cell : undefined}><span className={column.muted ? 'admin-muted' : ''}>{cell}</span></td>;
                    })}
                    <td className="admin-action-cell">
                      <div className="admin-actions">
                        {busyId === rowId(row) && <small className="admin-action-progress">Updating…</small>}
                        {imageControl && <AdminImageUpload image={imageControl.getImage(row)} alt={imageControl.alt?.(row) || `${title} image`} onUpload={(file, progress) => imageControl.upload(row, file, progress)} onRemove={() => imageControl.remove(row)} onChanged={() => setRefreshKey((key) => key + 1)} />}
                        <ActionMenu items={menuItems(row)} busy={busyId === rowId(row)} label={`Actions for ${displayValue(getValue(row, visibleColumns[0]?.key))}`} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="admin-pagination">
              <span>Page {page} of {pagination.totalPages}</span>
              <div>
                <button className="admin-button secondary" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
                <button className="admin-button secondary" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {dialog && (create || edit) && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(false); }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-create-title">
            <div className="admin-modal-header">
              <div><h2 id="admin-create-title">{recordToEdit ? edit.label || 'Edit record' : create.label || 'Create record'}</h2></div>
              <button className="admin-icon-button" onClick={() => setDialog(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form className="admin-form admin-dialog-form" onSubmit={submitCreate}>
              {formFields.map((field) => (
                <label key={field.name} className={field.type === 'checkbox' ? 'admin-checkbox-field' : undefined}>
                  {field.label}
                  {field.description && <small className="admin-field-help">{field.description}</small>}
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
              <div className="admin-modal-actions">
                <button type="button" className="admin-button secondary" onClick={() => { setDialog(false); setRecordToEdit(null); }}>Cancel</button>
                <button type="submit" className="admin-button primary" disabled={saving}>{saving ? 'Saving…' : recordToEdit ? 'Save changes' : 'Create record'}</button>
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
