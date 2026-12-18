import { useState } from 'react';
import { X } from 'lucide-react';
import { Field, recordId } from '../shared.jsx';

/** Single-date/range editor and bulk update share one side panel. */
export default function InventoryPanel({ rooms, initial, today, busy, onClose, onSave, onBlock }) {
  const { bulk, date, entry } = initial;
  const [ids, setIds] = useState(bulk ? rooms.map(recordId) : [initial.roomId]);
  const [form, setForm] = useState({ from: date, to: date, price: '', totalRooms: '', status: '', block: '' });
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const room = rooms.find((r) => recordId(r) === ids[0]);
  const toggle = (id) => setIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <aside className="inv-drawer" role="dialog" aria-label={bulk ? 'Bulk update' : 'Edit inventory'}>
      <header>
        <h2>{bulk ? 'Bulk update' : room?.roomName || 'Room type'}</h2>
        <button type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
      </header>
      <form onSubmit={(e) => { e.preventDefault(); onSave(ids, form); }}>
        {bulk && (
          <fieldset>
            <legend>Room types</legend>
            {rooms.map((r) => (
              <label key={recordId(r)}>
                <input type="checkbox" checked={ids.includes(recordId(r))} onChange={() => toggle(recordId(r))} /> {r.roomName || 'Room type'}
              </label>
            ))}
          </fieldset>
        )}
        {entry && <p>{entry.availableRooms ?? 0} rooms available on {date}</p>}
        <div className="inv-two">
          <Field label="From" type="date" min={today} value={form.from} onChange={set('from')} required />
          <Field label="To" type="date" min={form.from || today} value={form.to} onChange={set('to')} required />
        </div>
        <Field label="Nightly rate (₹)" type="number" min="0" step="0.01" placeholder={entry?.price != null ? `Current ${entry.price}` : 'No change'} value={form.price} onChange={set('price')} />
        <Field label="Total room inventory" type="number" min="0" max="500" placeholder="No change" value={form.totalRooms} onChange={set('totalRooms')} />
        <Field label="Sell status" value={form.status} onChange={set('status')} options={[{ value: 'closed', label: 'Stop sell' }, { value: 'open', label: 'Reopen' }]} />
        <button type="submit" className="v-btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
      {!bulk && (
        <section>
          <h3>Block rooms</h3>
          <Field label="Rooms to block" type="number" min="1" max={room?.totalRooms || 500} placeholder="All available" value={form.block} onChange={set('block')} />
          <div className="inv-two">
            <button type="button" className="v-btn secondary" disabled={busy} onClick={() => onBlock(ids[0], form, true)}>Release blocks</button>
            <button type="button" className="v-btn navy" disabled={busy} onClick={() => onBlock(ids[0], form, false)}>Block rooms</button>
          </div>
        </section>
      )}
    </aside>
  );
}
