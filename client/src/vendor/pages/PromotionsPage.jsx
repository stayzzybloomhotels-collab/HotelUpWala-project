import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import {
  Card, CardBody, ErrorBox, Field, Loading, PageHeader, Status, Table,
  displayDate, recordId, rowsFrom, useRemote,
} from '../components/shared.jsx';

const pageSize = 12;
const blank = {
  code: '',
  title: '',
  description: '',
  discountType: 'percentage',
  value: '',
  maxDiscount: '',
  minBookingAmount: '',
  validFrom: '',
  validTill: '',
  usageLimit: '',
  perUserLimit: '',
  firstBookingOnly: false,
  weekendOnly: false,
  applicableHotels: [],
  isPublic: true,
  active: true,
};

export default function PromotionsPage() {
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get('propertyId') || '';
  const couponsView = searchParams.get('view') === 'coupons-deals';
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [searchText, setSearchText] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState('');
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState('');
  // Search after a short pause in typing instead of on every keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ((current) => (current === searchText ? current : searchText));
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchText]);
  const params = {
    page,
    limit: pageSize,
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(activeFilter ? { active: activeFilter === 'true' } : {}),
  };
  const state = useRemote(() => vendorService.listPromotions(params), [page, q, activeFilter]);
  const propertiesState = useRemote(
    () => vendorService.listHotels({ page: 1, limit: 50 }),
    [],
  );
  const promotions = rowsFrom(state.data).filter((promotion) => {
    if (!propertyId) return true;
    return (promotion.applicableHotels || []).some((hotel) => String(hotel?.id || hotel?._id || hotel) === propertyId);
  });
  const properties = rowsFrom(propertiesState.data);
  const meta = state.data?.meta || {};
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

  const reset = () => {
    setEditing('');
    setForm(blank);
    setFormOpen(false);
  };

  const openCreate = () => {
    setEditing('');
    setForm({
      ...blank,
      applicableHotels: propertyId ? [propertyId] : [],
    });
    setFormOpen(true);
  };

  const openEdit = (promotion) => {
    setEditing(recordId(promotion));
    setForm({
      code: promotion.code || '',
      title: promotion.title || '',
      description: promotion.description || '',
      discountType: promotion.discountType || 'percentage',
      value: promotion.value ?? '',
      maxDiscount: promotion.maxDiscount ?? '',
      minBookingAmount: promotion.minBookingAmount ?? '',
      validFrom: promotion.validFrom ? String(promotion.validFrom).slice(0, 10) : '',
      validTill: promotion.validTill ? String(promotion.validTill).slice(0, 10) : '',
      usageLimit: promotion.usageLimit ?? '',
      perUserLimit: promotion.perUserLimit ?? '',
      firstBookingOnly: Boolean(promotion.firstBookingOnly),
      weekendOnly: Boolean(promotion.weekendOnly),
      applicableHotels: (promotion.applicableHotels || []).map((hotel) => String(hotel?.id || hotel?._id || hotel)),
      isPublic: promotion.isPublic !== false,
      active: promotion.active !== false,
    });
    setFormOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.applicableHotels.length) {
      toast.error('Select at least one property.');
      return;
    }
    setBusy('save');
    const payload = {
      code: form.code.trim().toUpperCase(),
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      discountType: form.discountType,
      value: Number(form.value),
      maxDiscount: form.maxDiscount === '' ? undefined : Number(form.maxDiscount),
      minBookingAmount: form.minBookingAmount === '' ? undefined : Number(form.minBookingAmount),
      validFrom: form.validFrom || undefined,
      validTill: form.validTill || undefined,
      usageLimit: form.usageLimit === '' ? undefined : Number(form.usageLimit),
      perUserLimit: form.perUserLimit === '' ? undefined : Number(form.perUserLimit),
      firstBookingOnly: form.firstBookingOnly,
      weekendOnly: form.weekendOnly,
      applicableHotels: form.applicableHotels,
      isPublic: form.isPublic,
      active: form.active,
    };
    try {
      if (editing) {
        const updatePayload = { ...payload };
        delete updatePayload.code;
        await vendorService.updatePromotion(editing, updatePayload);
      }
      else await vendorService.createPromotion(payload);
      toast.success(editing ? 'Promotion updated.' : 'Promotion created.');
      reset();
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy('');
    }
  };

  const remove = async (promotion) => {
    if (!window.confirm(`Delete “${promotion.title || promotion.code}”?`)) return;
    setBusy(recordId(promotion));
    try {
      await vendorService.deletePromotion(recordId(promotion));
      toast.success('Promotion removed.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy('');
    }
  };

  const toggleActive = async (promotion) => {
    setBusy(recordId(promotion));
    try {
      await vendorService.updatePromotion(recordId(promotion), { active: promotion.active === false });
      toast.success(promotion.active === false ? 'Promotion activated.' : 'Promotion paused.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy('');
    }
  };

  const columns = [
    {
      key: 'code',
      label: 'Offer',
      render: (promotion) => (
        <>
          <b className="v-table-primary">{promotion.code}</b>
          <span className="v-table-sub">{promotion.title}</span>
        </>
      ),
    },
    {
      key: 'discount',
      label: 'Discount',
      render: (promotion) => `${promotion.value}${promotion.discountType === 'percentage' ? '%' : ' ₹'}`,
    },
    {
      key: 'properties',
      label: 'Properties',
      render: (promotion) => promotion.applicableHotels?.length || 0,
    },
    {
      key: 'validTill',
      label: 'Validity',
      render: (promotion) => promotion.validTill ? displayDate(promotion.validTill) : 'No expiry',
    },
    {
      key: 'active',
      label: 'Status',
      render: (promotion) => <Status value={promotion.active === false ? 'inactive' : 'active'} />,
    },
    {
      key: 'actions',
      label: '',
      render: (promotion) => (
        <div className="vendor-actions">
          <button className="v-btn secondary small" disabled={busy === recordId(promotion)} onClick={() => openEdit(promotion)}>
            <Pencil size={13} /> Edit
          </button>
          <button className="v-btn secondary small" disabled={busy === recordId(promotion)} onClick={() => toggleActive(promotion)}>
            {promotion.active === false ? 'Activate' : 'Pause'}
          </button>
          <button className="v-btn danger small" disabled={busy === recordId(promotion)} onClick={() => remove(promotion)}>
            <Trash2 size={13} /> Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={couponsView ? 'Coupons & Deals' : 'Offers & Promotions'}
        description="Create and manage vendor-funded offers for your properties."
        actions={
          <button className="v-btn" onClick={openCreate}>
            <Plus size={15} /> Create offer
          </button>
        }
      />
      {formOpen && (
        <Card title={editing ? 'Edit offer' : 'New offer'} style={{ marginBottom: 16 }}>
          <CardBody>
            <form onSubmit={submit}>
              <div className="v-form-grid">
                <Field
                  label="Offer code"
                  value={form.code}
                  onChange={set('code')}
                  required
                  maxLength={24}
                  placeholder="SUMMER25"
                  disabled={Boolean(editing)}
                  hint={editing ? 'Offer codes are locked after creation.' : 'This code cannot be changed after the offer is created.'}
                />
                <Field label="Title" value={form.title} onChange={set('title')} required maxLength={100} />
                <Field label="Discount type" value={form.discountType} onChange={set('discountType')} options={[{ value: 'percentage', label: 'Percentage' }, { value: 'flat', label: 'Flat amount' }]} />
                <Field
                  label="Discount value"
                  type="number"
                  min="0.01"
                  max={form.discountType === 'percentage' ? 100 : undefined}
                  step="0.01"
                  value={form.value}
                  onChange={set('value')}
                  required
                  hint={form.discountType === 'percentage' ? 'The platform-configured percentage discount limit is enforced when saving.' : undefined}
                />
                <Field label="Maximum discount (optional)" type="number" min="0.01" step="0.01" value={form.maxDiscount} onChange={set('maxDiscount')} />
                <Field label="Minimum booking amount (optional)" type="number" min="0" step="0.01" value={form.minBookingAmount} onChange={set('minBookingAmount')} />
                <Field label="Valid from" type="date" value={form.validFrom} onChange={set('validFrom')} />
                <Field label="Valid until" type="date" value={form.validTill} onChange={set('validTill')} min={form.validFrom} />
                <Field label="Usage limit" type="number" min="1" value={form.usageLimit} onChange={set('usageLimit')} />
                <Field label="Per-user limit" type="number" min="1" value={form.perUserLimit} onChange={set('perUserLimit')} />
                <Field label="Description" value={form.description} onChange={set('description')} rows={3} className="full" />
                <div className="v-field full">
                  <span>Applicable properties *</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {properties.map((property) => {
                      const id = String(recordId(property));
                      return (
                        <label key={id} className="v-inline">
                          <input
                            type="checkbox"
                            checked={form.applicableHotels.includes(id)}
                            onChange={() => setForm((current) => ({
                              ...current,
                              applicableHotels: current.applicableHotels.includes(id)
                                ? current.applicableHotels.filter((value) => value !== id)
                                : [...current.applicableHotels, id],
                            }))}
                          />
                          {property.hotelName || 'Property'}
                        </label>
                      );
                    })}
                  </div>
                </div>
                <label className="v-inline">
                  <input type="checkbox" checked={form.firstBookingOnly} onChange={(event) => set('firstBookingOnly')(event.target.checked)} />
                  First booking only
                </label>
                <label className="v-inline">
                  <input type="checkbox" checked={form.weekendOnly} onChange={(event) => set('weekendOnly')(event.target.checked)} />
                  Weekend only
                </label>
                <label className="v-inline">
                  <input type="checkbox" checked={form.isPublic} onChange={(event) => set('isPublic')(event.target.checked)} />
                  Public offer
                </label>
                <label className="v-inline">
                  <input type="checkbox" checked={form.active} onChange={(event) => set('active')(event.target.checked)} />
                  Active
                </label>
              </div>
              <div className="v-form-actions">
                <button type="button" className="v-btn secondary" onClick={reset}>Cancel</button>
                <button className="v-btn" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : editing ? 'Save offer' : 'Create offer'}</button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}
      <Card>
        <CardBody>
          <div className="v-filterbar">
            <input className="v-search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search offer code" aria-label="Search offer code" />
            <select value={activeFilter} onChange={(event) => { setActiveFilter(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>
        </CardBody>
        {state.loading ? <Loading message="Loading offers…" /> : state.error ? <ErrorBox message={state.error} onRetry={state.reload} /> :
          <>
            <Table
              columns={columns}
              rows={promotions}
              empty={{ title: 'No promotions found', description: 'Create your first vendor-funded offer or change the filters.' }}
            />
            {(meta.totalPages > 1 || page > 1) && (
              <div className="v-pagination">
                <span>Page {meta.page || page}{meta.totalPages ? ` of ${meta.totalPages}` : ''}</span>
                <div>
                  <button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
                  <button disabled={meta.totalPages ? page >= meta.totalPages : promotions.length < pageSize} onClick={() => setPage((value) => value + 1)}>Next</button>
                </div>
              </div>
            )}
          </>}
      </Card>
    </>
  );
}
