import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Star, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminService } from '../../../services/adminService.js';
import { extractError } from '../../../utils/format.js';

const fieldClass = 'mt-1 w-full min-w-0 rounded-md border border-admin-border bg-admin-white px-2.5 py-2 text-[13px] text-admin-ink outline-none focus:border-admin-ink';
const lineValues = (value, limit) => String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, limit);
const itemRows = (result) => result?.data?.items || result?.items || result?.data || result || [];
const itemId = (item) => String(item?._id || item?.id || '');
const policyRulesText = (rules = []) => rules.map((rule) => `${rule.hoursBeforeCheckIn}: ${rule.refundPercent}`).join('\n');

function parsePolicyRules(value) {
  const text = value.trim();
  if (!text) return [];
  if (text.startsWith('[')) return JSON.parse(text);
  return text.split(/\r?\n/).map((line, index) => {
    const [hours, refund, ...extra] = line.split(':').map((part) => part.trim());
    const hoursBeforeCheckIn = Number(hours);
    const refundPercent = Number(refund);
    if (extra.length || !hours || !refund || !Number.isFinite(hoursBeforeCheckIn) || !Number.isFinite(refundPercent)) {
      throw new Error(`Enter rule ${index + 1} as hours-before-check-in: refund-percent.`);
    }
    return { hoursBeforeCheckIn, refundPercent };
  });
}

function Control({ label, className = '', children }) {
  return <label className={`block min-w-0 text-[12px] font-medium text-admin-text ${className}`}>{label}{children}</label>;
}

function formFrom(hotel) {
  return {
    hotelName: hotel.hotelName || '',
    category: itemId(hotel.category) || String(hotel.category || ''),
    propertyType: hotel.propertyType || 'Hotel',
    description: hotel.description || '',
    highlights: (hotel.highlights || []).join('\n'),
    address: {
      line1: hotel.address?.line1 || '',
      line2: hotel.address?.line2 || '',
      locality: hotel.address?.locality || '',
    },
    city: hotel.city || '',
    state: hotel.state || '',
    country: hotel.country || 'India',
    postalCode: hotel.postalCode || '',
    latitude: hotel.latitude ?? '',
    longitude: hotel.longitude ?? '',
    starRating: hotel.starRating || 3,
    amenities: (hotel.amenities || []).map((item) => itemId(item) || String(item)),
    facilities: (hotel.facilities || []).join('\n'),
    checkInTime: hotel.checkInTime || '14:00',
    checkOutTime: hotel.checkOutTime || '11:00',
    policies: {
      idRequired: hotel.policies?.idRequired !== false,
      petsAllowed: Boolean(hotel.policies?.petsAllowed),
      smokingAllowed: Boolean(hotel.policies?.smokingAllowed),
      other: (hotel.policies?.other || []).join('\n'),
    },
    cancellation: {
      type: hotel.cancellationPolicy?.type || 'free',
      description: hotel.cancellationPolicy?.description || '',
      rules: policyRulesText(hotel.cancellationPolicy?.rules || []),
    },
    contact: {
      phone: hotel.contact?.phone || '',
      email: hotel.contact?.email || '',
      website: hotel.contact?.website || '',
    },
    instantBooking: hotel.instantBooking !== false,
    coupleFriendly: Boolean(hotel.coupleFriendly),
  };
}

export default function AdminHotelEditor({ hotelId, onClose, onSaved }) {
  const [hotel, setHotel] = useState(null);
  const [categories, setCategories] = useState([]);
  const [amenities, setAmenities] = useState([]);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detail, categoryResult, amenityResult] = await Promise.all([
        adminService.getHotel(hotelId),
        adminService.categories.list({ page: 1, limit: 200 }),
        adminService.amenities.list({ page: 1, limit: 500 }),
      ]);
      const data = detail?.hotel || detail;
      setHotel(data);
      setForm(formFrom(data));
      setCategories(itemRows(categoryResult));
      setAmenities(itemRows(amenityResult));
    } catch (loadError) {
      setError(extractError(loadError, 'Could not load property details.'));
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => { load(); }, [load]);

  const amenityGroups = useMemo(() => amenities
    .filter((item) => ['hotel', 'both', undefined].includes(item.group) || form?.amenities.includes(itemId(item)))
    .reduce((groups, item) => {
      const type = item.type?.trim() || 'General';
      groups[type] = [...(groups[type] || []), item];
      return groups;
    }, {}), [amenities, form?.amenities]);

  const setValue = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setNested = (section, key, value) => setForm((current) => ({
    ...current,
    [section]: { ...current[section], [key]: value },
  }));
  const toggleAmenity = (id) => setForm((current) => ({
    ...current,
    amenities: current.amenities.includes(id)
      ? current.amenities.filter((value) => value !== id)
      : [...current.amenities, id],
  }));

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      let cancellationPolicy = { type: form.cancellation.type };
      if (form.cancellation.type === 'custom') {
        cancellationPolicy = {
          ...cancellationPolicy,
          description: form.cancellation.description,
          rules: parsePolicyRules(form.cancellation.rules),
        };
      }
      const contact = Object.fromEntries(Object.entries(form.contact).filter(([, value]) => value.trim()));
      const payload = {
        hotelName: form.hotelName.trim(),
        category: form.category,
        propertyType: form.propertyType,
        description: form.description,
        highlights: lineValues(form.highlights, 10),
        address: {
          line1: form.address.line1.trim(),
          ...(form.address.line2.trim() ? { line2: form.address.line2.trim() } : {}),
          ...(form.address.locality.trim() ? { locality: form.address.locality.trim() } : {}),
        },
        city: form.city.trim(),
        state: form.state.trim(),
        country: form.country.trim(),
        ...(form.postalCode.trim() ? { postalCode: form.postalCode.trim() } : {}),
        ...(form.latitude !== '' ? { latitude: Number(form.latitude) } : {}),
        ...(form.longitude !== '' ? { longitude: Number(form.longitude) } : {}),
        starRating: Number(form.starRating),
        amenities: form.amenities,
        facilities: lineValues(form.facilities, 40),
        checkInTime: form.checkInTime,
        checkOutTime: form.checkOutTime,
        policies: {
          idRequired: form.policies.idRequired,
          petsAllowed: form.policies.petsAllowed,
          smokingAllowed: form.policies.smokingAllowed,
          other: lineValues(form.policies.other, 15),
        },
        cancellationPolicy,
        ...(Object.keys(contact).length ? { contact } : {}),
        instantBooking: form.instantBooking,
        coupleFriendly: form.coupleFriendly,
      };
      await adminService.updateHotel(hotelId, payload);
      toast.success('Property details saved and audited.');
      onSaved();
    } catch (saveError) {
      toast.error(extractError(saveError, 'Could not save property details.'));
    } finally {
      setBusy(false);
    }
  };

  const refreshHotel = async () => {
    const detail = await adminService.getHotel(hotelId);
    setHotel(detail?.hotel || detail);
  };

  const photoAction = async (action, success) => {
    setBusy(true);
    try {
      await action();
      await refreshHotel();
      toast.success(success);
    } catch (actionError) {
      toast.error(extractError(actionError, 'Could not update property photos.'));
    } finally {
      setBusy(false);
    }
  };

  const uploadPhotos = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    void photoAction(() => adminService.uploadHotelImages(hotelId, files), 'Property photos uploaded.');
  };

  const movePhoto = (index, direction) => {
    const images = [...(hotel.images || [])];
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    [images[index], images[target]] = [images[target], images[index]];
    void photoAction(
      () => adminService.arrangeHotelImages(hotelId, { order: images.map(itemId) }),
      'Photo order saved.',
    );
  };

  if (loading) return <div className="fixed inset-0 z-[210] grid place-items-center bg-[rgb(16_24_40_/_48%)] p-4"><div className="rounded-lg bg-admin-white p-6 text-sm text-admin-muted">Loading property editor…</div></div>;
  if (error || !hotel || !form) return (
    <div className="fixed inset-0 z-[210] grid place-items-center bg-[rgb(16_24_40_/_48%)] p-4" role="presentation">
      <section className="w-full max-w-lg rounded-xl bg-admin-white p-5 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="admin-property-error-title">
        <h2 id="admin-property-error-title" className="m-0 text-base font-semibold">Property editor</h2>
        <p role="alert" className="text-sm text-admin-danger">{error || 'Property details are unavailable.'}</p>
        <div className="flex justify-end gap-2"><button type="button" className="rounded-md border border-admin-border px-3 py-2 text-sm" onClick={onClose}>Close</button><button type="button" className="rounded-md bg-admin-ink px-3 py-2 text-sm text-white" onClick={load}>Retry</button></div>
      </section>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[210] grid place-items-center bg-[rgb(16_24_40_/_48%)] p-2 sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-admin-white shadow-xl" role="dialog" aria-modal="true" aria-labelledby="admin-property-editor-title">
        <header className="flex items-start justify-between gap-3 border-b border-admin-border p-4 sm:p-5">
          <div><h2 id="admin-property-editor-title" className="m-0 text-lg font-semibold text-admin-ink">Edit property: {hotel.hotelName}</h2><p className="mb-0 mt-1 text-xs text-admin-muted">Changes are applied directly and recorded in the audit log.</p></div>
          <button type="button" className="rounded-md p-2 text-admin-muted hover:bg-admin-surface" aria-label="Close editor" onClick={onClose} disabled={busy}><X size={18} /></button>
        </header>
        <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
          <form id="admin-hotel-edit-form" onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Control label="Property name"><input className={fieldClass} required minLength={2} maxLength={150} value={form.hotelName} onChange={(event) => setValue('hotelName', event.target.value)} /></Control>
            <Control label="Category"><select className={fieldClass} required value={form.category} onChange={(event) => setValue('category', event.target.value)}><option value="">Select category</option>{categories.map((item) => <option key={itemId(item)} value={itemId(item)}>{item.name}</option>)}</select></Control>
            <Control label="Property type"><select className={fieldClass} value={form.propertyType} onChange={(event) => setValue('propertyType', event.target.value)}>{['Hotel', 'Resort', 'Boutique Hotel', 'Budget Inn', 'Homestay', 'Villa', 'Hostel', 'Guest House'].map((value) => <option key={value}>{value}</option>)}</select></Control>
            <Control label="Star rating"><select className={fieldClass} value={form.starRating} onChange={(event) => setValue('starRating', event.target.value)}>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}</select></Control>
            <Control label="Street address"><input className={fieldClass} required maxLength={200} value={form.address.line1} onChange={(event) => setNested('address', 'line1', event.target.value)} /></Control>
            <Control label="Address line 2"><input className={fieldClass} maxLength={200} value={form.address.line2} onChange={(event) => setNested('address', 'line2', event.target.value)} /></Control>
            <Control label="Locality"><input className={fieldClass} maxLength={100} value={form.address.locality} onChange={(event) => setNested('address', 'locality', event.target.value)} /></Control>
            <Control label="City"><input className={fieldClass} required maxLength={80} value={form.city} onChange={(event) => setValue('city', event.target.value)} /></Control>
            <Control label="State"><input className={fieldClass} required maxLength={80} value={form.state} onChange={(event) => setValue('state', event.target.value)} /></Control>
            <Control label="Country"><input className={fieldClass} maxLength={60} value={form.country} onChange={(event) => setValue('country', event.target.value)} /></Control>
            <Control label="PIN code"><input className={fieldClass} maxLength={6} value={form.postalCode} onChange={(event) => setValue('postalCode', event.target.value)} /></Control>
            <Control label="Latitude"><input className={fieldClass} type="number" step="any" min="-90" max="90" value={form.latitude} onChange={(event) => setValue('latitude', event.target.value)} /></Control>
            <Control label="Longitude"><input className={fieldClass} type="number" step="any" min="-180" max="180" value={form.longitude} onChange={(event) => setValue('longitude', event.target.value)} /></Control>
            <Control label="Check-in time"><input className={fieldClass} type="time" value={form.checkInTime} onChange={(event) => setValue('checkInTime', event.target.value)} /></Control>
            <Control label="Check-out time"><input className={fieldClass} type="time" value={form.checkOutTime} onChange={(event) => setValue('checkOutTime', event.target.value)} /></Control>
            <Control label="Contact phone"><input className={fieldClass} maxLength={20} value={form.contact.phone} onChange={(event) => setNested('contact', 'phone', event.target.value)} /></Control>
            <Control label="Contact email"><input className={fieldClass} type="email" value={form.contact.email} onChange={(event) => setNested('contact', 'email', event.target.value)} /></Control>
            <Control label="Contact website"><input className={fieldClass} type="url" maxLength={200} value={form.contact.website} onChange={(event) => setNested('contact', 'website', event.target.value)} /></Control>
            <Control label="Description" className="sm:col-span-2"><textarea className={fieldClass} rows={4} maxLength={5000} value={form.description} onChange={(event) => setValue('description', event.target.value)} /></Control>
            <Control label="Highlights (one per line)" className="sm:col-span-2"><textarea className={fieldClass} rows={3} value={form.highlights} onChange={(event) => setValue('highlights', event.target.value)} /></Control>
            <Control label="Facilities and services (one per line; legacy listing values)" className="sm:col-span-2"><textarea className={fieldClass} rows={3} value={form.facilities} onChange={(event) => setValue('facilities', event.target.value)} /><span className="mt-1 block text-[11px] font-normal text-admin-muted">Review legacy entries for possible amenity catalogue additions; known candidates include “24x7 front desk” and “Complimentary airport assistance”.</span></Control>

            <div className="sm:col-span-2"><h3 className="mb-2 mt-1 text-sm font-semibold">Admin-managed amenities</h3><div className="grid gap-3 sm:grid-cols-2">{Object.entries(amenityGroups).map(([type, items]) => <fieldset key={type} className="rounded-md border border-admin-border p-3"><legend className="px-1 text-xs font-semibold">{type}</legend><div className="flex flex-wrap gap-3">{items.map((item) => <label key={itemId(item)} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={form.amenities.includes(itemId(item))} onChange={() => toggleAmenity(itemId(item))} />{item.name}</label>)}</div></fieldset>)}</div></div>

            <fieldset className="rounded-md border border-admin-border p-3"><legend className="px-1 text-sm font-semibold">Hotel rules</legend><div className="grid gap-2"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.policies.idRequired} onChange={(event) => setNested('policies', 'idRequired', event.target.checked)} />Photo ID required</label><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.policies.petsAllowed} onChange={(event) => setNested('policies', 'petsAllowed', event.target.checked)} />Pets allowed</label><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.policies.smokingAllowed} onChange={(event) => setNested('policies', 'smokingAllowed', event.target.checked)} />Smoking allowed</label><Control label="Other rules (one per line)"><textarea className={fieldClass} rows={3} value={form.policies.other} onChange={(event) => setNested('policies', 'other', event.target.value)} /></Control></div></fieldset>
            <fieldset className="rounded-md border border-admin-border p-3"><legend className="px-1 text-sm font-semibold">Cancellation policy</legend><div className="grid gap-2"><Control label="Policy option"><select className={fieldClass} value={form.cancellation.type} onChange={(event) => setNested('cancellation', 'type', event.target.value)}>{[['free', 'Free cancellation'], ['moderate', 'Moderate'], ['strict', 'Strict'], ['non_refundable', 'Non-refundable'], ['custom', 'Custom']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Control>{form.cancellation.type === 'custom' && <><Control label="Custom rules (hours before check-in: refund percent; one per line)"><textarea className={fieldClass} rows={4} value={form.cancellation.rules} onChange={(event) => setNested('cancellation', 'rules', event.target.value)} placeholder="24: 50" /></Control><Control label="Description"><textarea className={fieldClass} rows={2} maxLength={500} value={form.cancellation.description} onChange={(event) => setNested('cancellation', 'description', event.target.value)} /></Control></>}</div></fieldset>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.instantBooking} onChange={(event) => setValue('instantBooking', event.target.checked)} />Instant booking</label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.coupleFriendly} onChange={(event) => setValue('coupleFriendly', event.target.checked)} />Couple friendly</label>
          </form>

          <section className="mt-6 border-t border-admin-border pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="m-0 text-sm font-semibold">Property photos</h3><p className="mb-0 mt-1 text-xs text-admin-muted">Upload, reorder, set the cover photo, or remove images. Every action is audited.</p></div><label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-admin-ink px-3 py-2 text-xs text-white"><ImagePlus size={14} />Add photos<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={uploadPhotos} /></label></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {(hotel.images || []).map((image, index) => {
                const id = itemId(image);
                return <article key={id || image.url} className="overflow-hidden rounded-md border border-admin-border">
                  <img className="h-28 w-full object-cover" src={image.url} alt={image.alt || hotel.hotelName} />
                  <div className="flex flex-wrap items-center justify-between gap-1 p-2">
                    <button type="button" className="inline-flex items-center gap-1 text-xs" disabled={busy || image.isPrimary} onClick={() => photoAction(() => adminService.arrangeHotelImages(hotelId, { primaryImageId: id }), 'Cover photo updated.')}>{image.isPrimary ? <Star size={13} fill="currentColor" /> : <Star size={13} />}Cover</button>
                    <span className="flex gap-1"><button type="button" aria-label="Move photo earlier" disabled={busy || index === 0} onClick={() => movePhoto(index, -1)}><ArrowUp size={14} /></button><button type="button" aria-label="Move photo later" disabled={busy || index === hotel.images.length - 1} onClick={() => movePhoto(index, 1)}><ArrowDown size={14} /></button><button type="button" aria-label="Delete property photo" disabled={busy} onClick={() => { if (window.confirm('Delete this property photo?')) photoAction(() => adminService.deleteHotelImage(hotelId, id), 'Property photo removed.'); }}><Trash2 size={14} /></button></span>
                  </div>
                  <div className="grid gap-1.5 px-2 pb-2">
                    <label className="text-[11px] text-admin-muted">Photo category<select className={fieldClass} value={image.category || 'other'} disabled={busy} onChange={(event) => photoAction(() => adminService.arrangeHotelImages(hotelId, { categories: { [id]: event.target.value } }), 'Photo category saved.')}>{['exterior', 'rooms', 'bathroom', 'dining', 'amenities', 'lobby', 'surroundings', 'other'].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                    <label className="text-[11px] text-admin-muted">Alt text<input className={fieldClass} maxLength={200} defaultValue={image.alt || ''} disabled={busy} onBlur={(event) => { if (event.target.value !== (image.alt || '')) photoAction(() => adminService.arrangeHotelImages(hotelId, { altText: { [id]: event.target.value } }), 'Photo alt text saved.'); }} /></label>
                  </div>
                </article>;
              })}
            </div>
          </section>
        </div>
        <footer className="flex justify-end gap-2 border-t border-admin-border p-3.5 sm:p-4"><button type="button" className="rounded-md border border-admin-border px-3 py-2 text-sm" onClick={onClose} disabled={busy}>Close</button><button type="submit" form="admin-hotel-edit-form" className="rounded-md bg-admin-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-60" disabled={busy}>{busy ? 'Saving…' : 'Save property'}</button></footer>
      </section>
    </div>
  );
}
