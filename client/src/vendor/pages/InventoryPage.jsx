import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';

import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import { Empty, ErrorBox, Field, Loading, PageHeader, money, recordId, rowsFrom, useRemote } from '../components/shared.jsx';
import InventoryPanel from '../components/inventory/InventoryPanels.jsx';
import { istToday } from '../utils/booking.js';
import '../styles/inventory.css';

const SPAN = 14;
const addDays = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const part = (date, options) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' });
const isWhole = (v) => Number.isInteger(Number(v)) && Number(v) >= 0;

// Limited = 2 rooms or fewer, or 20% or less of the room type's inventory.
function stateOf(entry, total) {
  if (!entry) return '';
  if (entry.status === 'closed') return 'closed';
  const free = Number(entry.availableRooms || 0);
  if (free <= 0) return 'sold';
  return free <= Math.max(2, Math.floor(total * 0.2)) && free < total ? 'limited' : 'open';
}

export default function InventoryPage({ mode = 'calendar' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const today = istToday();
  const [start, setStart] = useState(today);
  const [category, setCategory] = useState('');
  const [panel, setPanel] = useState(null);
  const [busy, setBusy] = useState(false);
  const days = Array.from({ length: SPAN }, (_, i) => addDays(start, i));

  const hotels = useRemote(() => vendorService.listHotels({ page: 1, limit: 50 }), []);
  const properties = rowsFrom(hotels.data);
  const hotelId = searchParams.get('propertyId') || recordId(properties[0]);
  const stopSellOnly = mode === 'stop-sell';

  // Rooms and calendars load together, tagged with the property they belong to.
  const calendar = useRemote(async () => {
    if (!hotelId) return { hotelId, rows: [] };
    const rooms = rowsFrom(await vendorService.listRooms(hotelId));
    const rows = await Promise.all(rooms.map(async (room) => ({
      room,
      entries: new Map(rowsFrom(await vendorService.getCalendar(recordId(room), start, addDays(start, SPAN - 1))).map((e) => [String(e.date).slice(0, 10), e])),
    })));
    return { hotelId, rows };
  }, [hotelId, start]);

  const ready = calendar.data?.hotelId === hotelId;
  const rows = ready ? calendar.data.rows : [];
  const rooms = rows.map((r) => r.room);
  const shown = rows.filter((r) => !category || recordId(r.room) === category);

  useEffect(() => { setCategory(''); setPanel(null); }, [hotelId]);
  useEffect(() => {
    if (mode === 'bulk' || searchParams.get('mode') === 'bulk') setPanel({ bulk: true, date: istToday() });
  }, [mode, searchParams]);

  const selectProperty = (id) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set('propertyId', id);
    else next.delete('propertyId');
    setSearchParams(next, { replace: true });
  };

  // Summary for the first visible date. Booked is shown only if the API sends it.
  const night = shown.map((r) => ({ entry: r.entries.get(start), room: r.room }));
  const complete = night.length > 0 && night.every((n) => n.entry);
  const sum = (pick) => (complete && night.every((n) => pick(n) != null) ? night.reduce((a, n) => a + Number(pick(n)), 0) : null);
  const total = sum((n) => n.entry.totalRooms ?? n.room.totalRooms);
  const available = sum((n) => n.entry.availableRooms);
  const booked = sum((n) => n.entry.bookedRooms);
  const stats = [
    ['Total rooms', total],
    ['Available', available],
    ['Booked', booked],
    ['Occupancy', booked !== null && total ? `${Math.round((booked / total) * 100)}%` : null],
  ];

  const run = async (task) => {
    setBusy(true);
    try { await task(); } catch (error) { toast.error(extractError(error)); }
    setBusy(false);
    calendar.reload();
  };

  const validRange = ({ from, to }) => {
    if (from && to && from >= today && to >= from) return true;
    toast.error('Choose a valid date range starting today or later.');
    return false;
  };

  const update = async (ids, payload) => {
    const results = await Promise.allSettled(ids.map((id) => vendorService.bulkUpdateInventory(id, payload)));
    let rejected = 0;
    const failed = [];
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') rejected += result.value?.rejected?.length || 0;
      else failed.push(`${rooms.find((r) => recordId(r) === ids[i])?.roomName || 'Room'}: ${extractError(result.reason)}`);
    });
    if (failed.length) toast.error(failed.join('\n'));
    if (rejected) toast.error(`${rejected} dates could not be changed because of existing reservations or bookings.`);
    if (!failed.length && !rejected) toast.success('Inventory updated.');
    return !failed.length;
  };

  const save = (ids, form) => {
    if (!ids.length) return toast.error('Select at least one room type.');
    if (!validRange(form)) return null;
    const payload = { from: form.from, to: form.to };
    if (form.price !== '') payload.price = Number(form.price);
    if (form.totalRooms !== '') payload.totalRooms = Number(form.totalRooms);
    if (form.status) payload.status = form.status;
    if (Object.keys(payload).length === 2) return toast.error('Enter at least one value to update.');
    if (payload.price < 0) return toast.error('Price cannot be negative.');
    if (form.totalRooms !== '' && !isWhole(form.totalRooms)) return toast.error('Total rooms must be a whole number.');
    return run(async () => { if (await update(ids, payload)) setPanel(null); });
  };

  const block = (id, { from, to, block: count }, release) => {
    if (!validRange({ from, to })) return;
    if (!release && count && !(isWhole(count) && Number(count) > 0)) { toast.error('Enter a valid number of rooms to block.'); return; }
    run(async () => {
      if (release) await vendorService.unblockInventory(id, { from, to });
      else await vendorService.blockInventory(id, { from, to, ...(count ? { rooms: Number(count) } : {}) });
      toast.success(release ? 'Blocks released.' : 'Rooms blocked.');
      setPanel(null);
    });
  };

  const error = hotels.error || calendar.error;

  return (
    <div className="vendor-inventory-page">
      <PageHeader
        title={stopSellOnly ? 'Stop sell' : mode === 'bulk' ? 'Bulk update' : 'Calendar & rates'}
        actions={(
          <>
            <button type="button" className="v-btn secondary" onClick={calendar.reload} disabled={calendar.loading}><RefreshCw size={14} /> Refresh</button>
            {!stopSellOnly && mode !== 'bulk' && <button type="button" className="v-btn" disabled={!rooms.length} onClick={() => setPanel({ bulk: true, date: today })}>Bulk update</button>}
          </>
        )}
      />

      <div className="inv-toolbar">
        <Field label="Property" value={hotelId} onChange={selectProperty} options={properties.map((p) => ({ value: recordId(p), label: p.hotelName || p.name || 'Property' }))} />
        <Field label="Room category" value={category} onChange={setCategory} options={rooms.map((r) => ({ value: recordId(r), label: r.roomName || 'Room type' }))} />
        <Field label="Go to date" type="date" value={start} onChange={(v) => v && setStart(v)} />
        <div className="inv-nav">
          <button type="button" aria-label="Previous 14 days" onClick={() => setStart(addDays(start, -SPAN))}><ChevronLeft size={16} /></button>
          <button type="button" onClick={() => setStart(today)}>Today</button>
          <button type="button" aria-label="Next 14 days" onClick={() => setStart(addDays(start, SPAN))}><ChevronRight size={16} /></button>
        </div>
      </div>

      <div className="inv-summary">
        <span>{part(start, { day: 'numeric', month: 'short' })}</span>
        {stats.map(([label, value]) => <span key={label}>{label} <b>{value ?? '—'}</b></span>)}
      </div>

      {error ? (
        <ErrorBox message={error} onRetry={hotels.error ? hotels.reload : calendar.reload} />
      ) : hotels.loading || !ready ? (
        <Loading message="Loading inventory…" />
      ) : !properties.length ? (
        <Empty title="Add a property first" description="Your inventory calendar appears once you have a property with room types." />
      ) : !rows.length ? (
        <Empty title="No room types yet" description="Add room types to this property to manage inventory." />
      ) : (
        <div className="inv-scroll" aria-busy={calendar.loading}>
          <table className="inv-grid">
            <thead>
              <tr>
                <th>Room type</th>
                {days.map((d) => (
                  <th key={d} className={`${['Sat', 'Sun'].includes(part(d, { weekday: 'short' })) ? 'weekend' : ''} ${d === today ? 'today' : ''}`}>
                    <span>{d === today ? 'Today' : part(d, { weekday: 'short' })}</span>
                    <b>{part(d, { day: 'numeric' })}</b>
                    <span>{part(d, { month: 'short' })}</span>
                  </th>
                ))}
              </tr>
            </thead>
            {shown.map(({ room, entries }) => {
              const id = recordId(room);
              const cell = (d, content, label) => (
                <button type="button" aria-label={`${room.roomName}, ${d}, ${label}`} disabled={d < today || !entries.get(d)} onClick={() => setPanel({ roomId: id, date: d, entry: entries.get(d) })}>{content}</button>
              );
              return (
                <tbody key={id}>
                  <tr className="inv-room"><th>{room.roomName || 'Room type'}</th><td colSpan={SPAN}>{room.totalRooms ?? '—'} rooms</td></tr>
                  {!stopSellOnly && <tr>
                    <th>Availability</th>
                    {days.map((d) => {
                      const e = entries.get(d);
                      const state = stateOf(e, Number(e?.totalRooms ?? room.totalRooms ?? 0));
                      return (
                        <td key={d}>
                          {cell(d, <i className={state}>{e ? e.availableRooms ?? 0 : '—'}</i>, `availability ${state}`)}
                          {Number(e?.blockedRooms) > 0 && <small>{e.blockedRooms} blocked</small>}
                        </td>
                      );
                    })}
                  </tr>}
                  {!stopSellOnly && <tr>
                    <th>Rate</th>
                    {days.map((d) => <td key={d}>{cell(d, entries.get(d) ? money(entries.get(d).price) : '—', 'rate')}</td>)}
                  </tr>}
                  <tr>
                    <th>Stop sell</th>
                    {days.map((d) => {
                      const e = entries.get(d);
                      return (
                        <td key={d}>
                          <input
                            type="checkbox"
                            aria-label={`Stop sell ${room.roomName} on ${d}`}
                            checked={e?.status === 'closed'}
                            disabled={busy || calendar.loading || d < today || !e}
                            onChange={(event) => {
                              const status = event.target.checked ? 'closed' : 'open';
                              run(() => update([id], { from: d, to: d, status }));
                            }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      )}

      <p className="inv-legend"><i className="open">Available</i><i className="limited">Limited</i><i className="sold">Sold out</i><i className="closed">Closed</i></p>

      {panel && rooms.length > 0 && (
        <InventoryPanel key={`${panel.roomId}-${panel.date}-${panel.bulk}`} rooms={rooms} initial={panel} today={today} busy={busy} onClose={() => setPanel(null)} onSave={save} onBlock={block} />
      )}
    </div>
  );
}
