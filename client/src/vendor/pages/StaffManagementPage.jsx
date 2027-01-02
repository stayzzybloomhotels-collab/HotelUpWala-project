import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import {
  Card, CardBody, ErrorBox, Field, Loading, PageHeader, Status, Table,
  recordId, rowsFrom, useRemote,
} from '../components/shared.jsx';

const permissionOptions = [
  ['properties.view', 'View properties'],
  ['properties.manage', 'Manage properties'],
  ['bookings.view', 'View bookings'],
  ['bookings.manage', 'Manage bookings'],
  ['inventory.manage', 'Manage inventory'],
  ['finance.view', 'View finance'],
  ['reviews.manage', 'Manage reviews'],
  ['marketing.manage', 'Manage promotions'],
  ['support.manage', 'Manage support'],
];

const blank = {
  name: '',
  email: '',
  mobile: '',
  password: '',
  permissions: [],
  assignedHotels: [],
};

export default function StaffManagementPage({ view = '' }) {
  const [searchParams] = useSearchParams();
  const rolesView = view === 'roles' || searchParams.get('view') === 'roles';
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState('');
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState('');
  const state = useRemote(() => vendorService.listStaff({ page, limit: 12 }), [page]);
  const propertiesState = useRemote(() => vendorService.listHotels({ page: 1, limit: 50 }), []);
  const staff = rowsFrom(state.data);
  const properties = rowsFrom(propertiesState.data);
  const meta = state.data?.meta || {};
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

  const reset = () => {
    setEditing('');
    setForm(blank);
    setFormOpen(false);
  };

  const openEdit = (member) => {
    setEditing(recordId(member));
    setForm({
      name: member.name || '',
      email: member.email || '',
      mobile: member.mobile || '',
      password: '',
      permissions: member.vendorPermissions || [],
      assignedHotels: (member.assignedHotels || []).map(String),
    });
    setFormOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy('save');
    try {
      if (editing) {
        await vendorService.updateStaff(editing, {
          permissions: form.permissions,
          assignedHotels: form.assignedHotels,
        });
        toast.success('Staff access updated.');
      } else {
        await vendorService.createStaff({
          name: form.name,
          email: form.email,
          mobile: form.mobile || undefined,
          password: form.password,
          permissions: form.permissions,
          assignedHotels: form.assignedHotels,
        });
        toast.success('Staff account created.');
      }
      reset();
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy('');
    }
  };

  const remove = async (member) => {
    if (!window.confirm(`Remove ${member.name || member.email}? The staff account will be blocked.`)) return;
    setBusy(recordId(member));
    try {
      await vendorService.removeStaff(recordId(member));
      toast.success('Staff account removed.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy('');
    }
  };

  const togglePermission = (permission) => {
    setForm((current) => ({
      ...current,
      permissions: current.permissions.includes(permission)
        ? current.permissions.filter((value) => value !== permission)
        : [...current.permissions, permission],
    }));
  };

  const toggleHotel = (id) => {
    setForm((current) => ({
      ...current,
      assignedHotels: current.assignedHotels.includes(id)
        ? current.assignedHotels.filter((value) => value !== id)
        : [...current.assignedHotels, id],
    }));
  };

  const columns = [
    { key: 'name', label: 'Staff member', render: (row) => <><b className="v-table-primary">{row.name}</b><span className="v-table-sub">{row.email}</span></> },
    { key: 'status', label: 'Status', render: (row) => <Status value={row.status} /> },
    { key: 'permissions', label: 'Permissions', render: (row) => row.vendorPermissions?.length || 0 },
    { key: 'assignedHotels', label: 'Properties', render: (row) => row.assignedHotels?.length || 0 },
    {
      key: 'actions',
      label: '',
      render: (row) => (
        <div className="vendor-actions">
          <button className="v-btn secondary small" disabled={busy === recordId(row)} onClick={() => openEdit(row)}><Pencil size={13} /> Edit</button>
          <button className="v-btn danger small" disabled={busy === recordId(row)} onClick={() => remove(row)}><Trash2 size={13} /> Remove</button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={rolesView ? 'Roles & Permissions' : 'Staff Management'}
        description="Create secure staff accounts and restrict access to assigned properties."
        actions={<button className="v-btn" onClick={() => { reset(); setFormOpen(true); }}><Plus size={15} /> Add staff</button>}
      />
      {formOpen && (
        <Card title={editing ? 'Edit staff access' : 'Create staff account'} style={{ marginBottom: 16 }}>
          <CardBody>
            <form onSubmit={submit}>
              {editing && (
                <div className="v-alert">
                  Staff name and email are locked after account creation. To request a correction, contact <Link to="/vendor/support">Help &amp; Support</Link>.
                </div>
              )}
              <div className="v-form-grid">
                <Field label="Staff name" value={form.name} onChange={set('name')} required disabled={Boolean(editing)} />
                <Field label="Email" type="email" value={form.email} onChange={set('email')} required disabled={Boolean(editing)} />
                <Field label="Mobile (optional)" type="tel" value={form.mobile} onChange={set('mobile')} disabled={Boolean(editing)} />
                {!editing && <Field label="Temporary password" type="password" value={form.password} onChange={set('password')} minLength={8} required />}
                <div className="v-field full">
                  <span>Permissions</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {permissionOptions.map(([permission, label]) => (
                      <label key={permission} className="v-inline">
                        <input type="checkbox" checked={form.permissions.includes(permission)} onChange={() => togglePermission(permission)} />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="v-field full">
                  <span>Assigned properties</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {properties.map((property) => {
                      const id = String(recordId(property));
                      return (
                        <label key={id} className="v-inline">
                          <input type="checkbox" checked={form.assignedHotels.includes(id)} onChange={() => toggleHotel(id)} />
                          {property.hotelName || 'Property'}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="v-form-actions">
                <button type="button" className="v-btn secondary" onClick={reset}>Cancel</button>
                <button className="v-btn" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : editing ? 'Save access' : 'Create staff'}</button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}
      {state.loading ? <Loading message="Loading staff accounts…" /> : state.error ? <ErrorBox message={state.error} onRetry={state.reload} /> :
        <Card>
          <Table
            columns={columns}
            rows={staff}
            empty={{ title: 'No staff accounts', description: 'Create a staff account and assign permissions and properties.' }}
          />
          {(meta.totalPages > 1 || page > 1) && (
            <div className="v-pagination">
              <span>Page {meta.page || page}{meta.totalPages ? ` of ${meta.totalPages}` : ''}</span>
              <div>
                <button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
                <button disabled={meta.totalPages ? page >= meta.totalPages : staff.length < 12} onClick={() => setPage((value) => value + 1)}>Next</button>
              </div>
            </div>
          )}
        </Card>}
    </>
  );
}
