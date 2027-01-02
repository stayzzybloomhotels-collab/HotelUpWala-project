import { useCallback, useEffect, useState } from "react";
import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { reason, statusFilter } from "../utils/adminManagement.js";
import toast from "react-hot-toast";
import { extractError } from "../../../utils/format.js";
import AdminHotelEditor from "./AdminHotelEditor.jsx";
import { flattenChangedValues, formatPropertyChangeDate, propertyChangeDiff } from "../../../utils/propertyChangeDiff.js";

const hotelImagePreview = (row) => row.images?.[0]?.url
  ? <img className="w-14 h-[38px] block object-cover rounded bg-admin-surface" src={row.images[0].url} alt={`${row.hotelName} preview`} loading="lazy" />
  : <span className="text-admin-muted">No image</span>;

function displayChangeValue(value, exists) {
  if (!exists) return "—";
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value instanceof Date) return value.toLocaleString();
  return String(value);
}

function labelChangeField(path) {
  return path.split(".").map((part) => part
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())).join(" · ");
}

function PropertyChangeComparison({ item }) {
  const request = item.request;
  const isPhotoOrFacilities = request.entityType === "property"
    && ["add_photos", "remove_photo", "amenities_rules_update"].includes(request.operation);
  if (!isPhotoOrFacilities) {
    const proposed = request.newValue !== undefined ? request.newValue : request.changes;
    const fields = flattenChangedValues(request.oldValue, proposed);
    return fields.length
      ? <div className="mt-3 grid gap-2">
        {fields.map((field) => <div key={field.key} className="grid gap-1 rounded-md bg-admin-surface p-2 text-xs sm:grid-cols-[minmax(120px,0.7fr)_1fr_1fr]">
          <strong className="text-admin-text">{labelChangeField(field.key)}</strong>
          <span><b className="text-admin-muted">Current: </b>{displayChangeValue(field.before, field.hasBefore)}</span>
          <span><b className="text-admin-muted">Proposed: </b>{displayChangeValue(field.after, field.hasAfter)}</span>
        </div>)}
      </div>
      : <p className="mt-2 text-xs text-admin-muted">No comparable previous values are available.</p>;
  }

  const nameMap = new Map([
    ...(item.amenityDiff?.added || []),
    ...(item.amenityDiff?.removed || []),
  ].map((amenity) => [String(amenity.id), amenity.name]));
  const diff = propertyChangeDiff(request, nameMap);
  return diff.hasPreviousValues
    ? <div className="mt-3 grid gap-2">
      {diff.photos.map(({ action, image }, index) => <div key={`${action}-${image.publicId || image.url}-${index}`} className="flex items-center gap-3">
        <img className="h-16 w-24 rounded-md border border-admin-border object-cover" src={image.url} alt={`${action} property photo`} />
        <span className={`rounded-full px-2 py-1 text-[11px] font-medium ${action === "Added" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{action}</span>
      </div>)}
      {diff.amenities.map((amenity, index) => <div key={`${amenity.action}-${amenity.name}-${index}`} className="flex items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-1 font-medium ${amenity.action === "Added" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{amenity.action}</span>
        <span>{amenity.name}</span>
      </div>)}
      {diff.policies.map(({ label, before, after }) => <div key={label} className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-amber-50 px-2 py-1 font-medium text-amber-700">Changed</span>
        <strong>{label}:</strong><span>{before ? "Yes" : "No"} → {after ? "Yes" : "No"}</span>
      </div>)}
      {diff.rules.changed.map(({ before, after }, index) => <div key={`changed-${index}`} className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-amber-50 px-2 py-1 font-medium text-amber-700">Changed</span><span>{before} → {after}</span>
      </div>)}
      {diff.rules.added.map((rule, index) => <div key={`added-${index}`} className="flex items-start gap-2 text-xs">
        <span className="rounded-full bg-emerald-50 px-2 py-1 font-medium text-emerald-700">Added</span><span>{rule}</span>
      </div>)}
      {diff.rules.removed.map((rule, index) => <div key={`removed-${index}`} className="flex items-start gap-2 text-xs">
        <span className="rounded-full bg-rose-50 px-2 py-1 font-medium text-rose-700">Removed</span><span>{rule}</span>
      </div>)}
      {!diff.photos.length && !diff.amenities.length && !diff.policies.length && !diff.rules.added.length && !diff.rules.removed.length && !diff.rules.changed.length
        && <p className="text-xs text-admin-muted">No differences found.</p>}
    </div>
    : <p className="mt-2 text-xs text-admin-muted">No comparable previous values are available.</p>;
}

function PendingHotelReviews() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await adminService.listHotelChangeRequests());
    } catch (err) {
      setError(extractError(err, 'Could not load property change requests.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const decide = async (item, decision) => {
    let note;
    if (decision === 'reject') {
      note = reason('Reason for rejecting this submission');
      if (!note) return;
    }
    try {
      await adminService.decideHotelChangeRequest(item.hotel.id, item.request._id, decision, note);
      toast.success(decision === 'approve' ? 'Submission approved.' : 'Submission rejected.');
      await load();
    } catch (err) {
      toast.error(extractError(err, 'Could not review this submission.'));
    }
  };

  return (
    <section className="min-w-0 border border-admin-border rounded-lg bg-admin-white p-4 shadow-[0_1px_2px_rgb(16_24_40_/_5%)]">
      <header className="mb-3 flex items-start justify-between gap-3">
        <div><h2 className="m-0 text-base font-semibold text-admin-ink">Property change reviews</h2><p className="mt-1 mb-0 text-[13px] text-admin-muted">Review proposed changes to live properties, room types and rates.</p></div>
        <button type="button" className="min-h-[34px] rounded-md border border-admin-border px-3 text-[13px] text-admin-text" onClick={load}>Refresh</button>
      </header>
      {loading ? <p className="text-[13px] text-admin-muted">Loading review queue…</p>
        : error ? <p role="alert" className="text-[13px] text-admin-danger">{error}</p>
          : items.length === 0 ? <p className="text-[13px] text-admin-muted">No property changes are awaiting review.</p>
            : <div className="grid gap-3">
              {items.map((item) => {
                const title = item.type === 'room_change'
                    ? `Room ${item.request.operation?.replace(/_/g, ' ') || 'change'}`
                    : item.type === 'inventory_change'
                      ? 'Inventory rate change'
                      : 'Property change request';
                const key = `${item.type}-${item.hotel.id}-${item.request._id}`;
                return (
                  <article key={key} className="rounded-lg border border-admin-border-muted p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div><strong className="text-[14px] text-admin-ink">{item.hotel.hotelName}</strong><p className="m-0 text-[12.5px] text-admin-muted">{item.hotel.city} · {item.hotel.vendorName || 'Partner'} · {title} · Submitted {formatPropertyChangeDate(item.request.submittedAt)}</p></div>
                      <div className="flex gap-2">
                        <button type="button" className="rounded-md bg-admin-ink px-3 py-1.5 text-[12.5px] text-white" onClick={() => decide(item, 'approve')}>Approve</button>
                        <button type="button" className="rounded-md border border-admin-danger-border bg-admin-danger-bg px-3 py-1.5 text-[12.5px] text-admin-danger" onClick={() => decide(item, 'reject')}>Reject</button>
                      </div>
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[12.5px] font-medium text-admin-ink">Compare changed values</summary>
                      <PropertyChangeComparison item={item} />
                    </details>
                  </article>
                );
              })}
            </div>}
    </section>
  );
}

export function HotelsPage() {
  const [editingHotelId, setEditingHotelId] = useState('');
  const [tableKey, setTableKey] = useState(0);
  const actions = [
    { label: 'View approval history', run: async (row) => {
      const details = await adminService.getHotel(row._id || row.id);
      const history = details?.hotel?.approvalHistory || [];
      return { view: { hotelName: row.hotelName, approvalHistory: history } };
    } },
    { label: 'Approve', confirm: true, disabled: (row) => row.approvalStatus !== 'pending', run: (row) => adminService.approveHotel(row._id || row.id) },
    { label: 'Reject', tone: 'danger', confirm: true, disabled: (row) => row.approvalStatus !== 'pending', run: (row) => { const note = reason('Reason for rejection'); return note ? adminService.rejectHotel(row._id || row.id, note) : false; } },
    { label: 'Suspend', tone: 'danger', confirm: true, disabled: (row) => row.approvalStatus !== 'approved', run: (row) => { const note = reason('Reason for suspension'); return note ? adminService.suspendHotel(row._id || row.id, note) : false; } },
    { label: 'Reactivate', confirm: true, disabled: (row) => row.approvalStatus !== 'suspended', run: (row) => adminService.reactivateHotel(row._id || row.id) },
    { label: 'Feature', disabled: (row) => row.featured || row.approvalStatus !== 'approved' || !row.isActive || !row.vendorActive || row.publiclyVisible === false, run: (row) => adminService.setHotelFeatured(row._id || row.id, true) },
    { label: 'Unfeature', disabled: (row) => !row.featured, run: (row) => adminService.setHotelFeatured(row._id || row.id, false) },
    { label: 'Set order', disabled: (row) => !row.featured, run: (row) => {
      const input = window.prompt('Featured display order (0 appears first)', String(row.featuredOrder ?? 0));
      if (input === null) return false;
      const order = Number(input);
      if (!Number.isInteger(order) || order < 0) {
        toast.error('Enter a non-negative whole number.');
        return false;
      }
      return adminService.setHotelFeatured(row._id || row.id, true, order);
    } },
    { label: 'Hide from site', disabled: (row) => row.publiclyVisible === false, run: (row) => adminService.setHotelPublicVisibility(row._id || row.id, false) },
    { label: 'Make public', disabled: (row) => row.publiclyVisible !== false || row.approvalStatus !== 'approved' || !row.isActive || !row.vendorActive, run: (row) => adminService.setHotelPublicVisibility(row._id || row.id, true) },
    { label: 'Clear flag', run: (row) => adminService.clearHotelReviewFlag(row._id || row.id) },
  ];
  return (
    <div className="grid gap-4.5">
      <AdminResourcePage
        key={tableKey}
        title="Hotel moderation"
        subtitle="Approve listings and keep the guest-facing catalogue accurate."
        fetcher={adminService.listHotels}
        filters={statusFilter(['pending', 'approved', 'suspended', 'rejected'])}
        columns={[{ key: 'hotelName', label: 'Property' }, { key: 'images.0.url', label: 'Image', render: hotelImagePreview }, { key: 'cityKey', label: 'City' }, { key: 'vendorId.businessName', label: 'Vendor' }, { key: 'approvalStatus', label: 'Status', status: true }, { key: 'publiclyVisible', label: 'Public', render: (row) => row.publiclyVisible === false ? 'Hidden' : 'Visible' }, { key: 'featured', label: 'Featured' }, { key: 'featuredOrder', label: 'Order' }, { key: 'reviewFlag', label: 'Review flag' }]}
        actions={actions}
        edit={{
          label: 'Edit property',
          onEdit: (row) => setEditingHotelId(row._id || row.id),
        }}
      />
      <PendingHotelReviews />
      {editingHotelId && <AdminHotelEditor
        hotelId={editingHotelId}
        onClose={() => setEditingHotelId('')}
        onSaved={() => {
          setEditingHotelId('');
          setTableKey((key) => key + 1);
        }}
      />}
    </div>
  );
}