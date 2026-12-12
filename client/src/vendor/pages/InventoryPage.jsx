import { useState } from 'react';
import { CalendarRange, CircleOff, CirclePlus, PackageOpen } from 'lucide-react';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { todayISO, addDays, extractError } from '../../utils/format.js';
import { Card, CardBody, Empty, ErrorBox, Field, Loading, PageHeader, Table, money, recordId, rowsFrom, useRemote } from '../components/shared.jsx';

export default function InventoryPage() {
  const [hotelId, setHotelId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [from, setFrom] = useState(todayISO());
  const [to, setTo] = useState(addDays(14));
  const [patch, setPatch] = useState({ price: '', totalRooms: '', status: '' });
  const [blockRooms, setBlockRooms] = useState('');
  const [busy, setBusy] = useState(false);
  const propertiesState = useRemote(() => vendorService.listHotels({ page: 1, limit: 50 }), []);
  const roomsState = useRemote(() => hotelId ? vendorService.listRooms(hotelId) : Promise.resolve([]), [hotelId]);
  const calendarState = useRemote(async () => {
    if (!hotelId) return [];
    const roomList = rowsFrom(await vendorService.listRooms(hotelId));
    return Promise.all(roomList.map(async (room) => ({
      room,
      entries: rowsFrom(await vendorService.getCalendar(recordId(room), from, to)),
    })));
  }, [hotelId, from, to]);
  const properties = rowsFrom(propertiesState.data);
  const rooms = rowsFrom(roomsState.data);
  const calendarGrid = rowsFrom(calendarState.data);
  const selectedRoom = rooms.find((room) => recordId(room) === roomId);
  const setPatchValue = (key, value) => setPatch((current) => ({ ...current, [key]: value }));

  const selectProperty = (id) => { setHotelId(id); setRoomId(''); };
  const applyInventory = async (event) => {
    event.preventDefault();
    const body = { from, to };
    if (patch.price !== '') body.price = Number(patch.price);
    if (patch.totalRooms !== '') body.totalRooms = Number(patch.totalRooms);
    if (patch.status) body.status = patch.status;
    if (Object.keys(body).length <= 2) { toast.error('Choose at least one inventory or rate update.'); return; }
    setBusy(true);
    try { await vendorService.bulkUpdateInventory(roomId, body); toast.success('Availability and rates updated.'); calendarState.reload(); }
    catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };
  const updateBlocks = async (unblock) => {
    if (!from || !to || to < from) { toast.error('Choose a valid date range.'); return; }
    setBusy(true);
    try {
      if (unblock) await vendorService.unblockInventory(roomId, { from, to });
      else await vendorService.blockInventory(roomId, { from, to, ...(blockRooms ? { rooms: Number(blockRooms) } : {}) });
      toast.success(unblock ? 'Blocked rooms released.' : 'Rooms blocked for those dates.');
      calendarState.reload();
    } catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };

  const openDate = (room, entry) => {
    setRoomId(recordId(room));
    setFrom(entry.date);
    setTo(entry.date);
  };

  return <>
    <PageHeader title="Rooms & inventory" description="Keep room availability and nightly rates up to date." />
    {propertiesState.loading ? <Loading message="Loading your properties…" /> : propertiesState.error ? <ErrorBox message={propertiesState.error} onRetry={propertiesState.reload} /> : properties.length === 0 ?
      <Card><Empty icon={PackageOpen} title="Add a property first" description="Room inventory becomes available after you create a property." /></Card> :
      <>
        <Card title="Select a property and date range"><CardBody>
          <div className="v-form-grid">
            <Field label="Property" value={hotelId} onChange={selectProperty} options={properties.map((hotel) => ({ value: recordId(hotel), label: hotel.hotelName || 'Property' }))} required />
            <Field label="Room type" value={roomId} onChange={(id) => setRoomId(id)} options={rooms.map((room) => ({ value: recordId(room), label: room.roomName || 'Room type' }))} required disabled={!hotelId || roomsState.loading} />
            <Field label="From" type="date" value={from} onChange={setFrom} required />
            <Field label="To" type="date" value={to} onChange={setTo} required min={from} />
          </div>
          {hotelId && roomsState.loading && <p style={{ color: '#8190a0', fontSize: 11 }}>Loading room types…</p>}
          {roomsState.error && <div className="v-alert error">{roomsState.error}</div>}
          {hotelId && !roomsState.loading && !roomsState.error && !rooms.length && <div className="v-alert">No room types are set up for this property yet.</div>}
        </CardBody></Card>
        {roomId && <div className="v-grid-two" style={{ marginTop: 16 }}>
          <Card title="Update availability and rate" >
            <CardBody>
              <p style={{ marginTop: 0, color: '#7b8795', fontSize: 10.5 }}>Only fields you fill in will be changed for the selected date range.</p>
              <form onSubmit={applyInventory}>
                <div className="v-form-grid">
                  <Field label="Nightly price (₹)" type="number" min="0" step="0.01" value={patch.price} onChange={(value) => setPatchValue('price', value)} placeholder="Leave unchanged" />
                  <Field label="Total rooms available" type="number" min="0" max="500" value={patch.totalRooms} onChange={(value) => setPatchValue('totalRooms', value)} placeholder="Leave unchanged" />
                  <Field label="Inventory status" value={patch.status} onChange={(value) => setPatchValue('status', value)} options={['open', 'closed']} />
                </div>
                <div className="v-form-actions"><button className="v-btn" disabled={busy || !from || !to || to < from}>{busy ? 'Updating…' : 'Apply changes'}</button></div>
              </form>
            </CardBody>
          </Card>
          <Card title="Block rooms for maintenance">
            <CardBody>
              <p style={{ marginTop: 0, color: '#7b8795', fontSize: 10.5 }}>Block availability or release existing blocks for this date range.</p>
              <Field label="Number of rooms to block" type="number" min="1" max={selectedRoom?.totalRooms || 500} value={blockRooms} onChange={setBlockRooms} placeholder={`All ${selectedRoom?.totalRooms || 'available'} rooms`} />
              <div className="v-form-actions">
                <button className="v-btn secondary" disabled={busy} onClick={() => updateBlocks(true)}><CirclePlus size={14} /> Release blocks</button>
                <button className="v-btn navy" disabled={busy} onClick={() => updateBlocks(false)}><CircleOff size={14} /> Block rooms</button>
              </div>
            </CardBody>
          </Card>
        </div>}
        {hotelId && <Card title="Availability calendar" action={<span style={{ color: '#8693a1', fontSize: 10.5 }}><CalendarRange size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />{from} – {to}</span>} style={{ marginTop: 16 }}>
          {calendarState.loading ? <Loading message="Loading room calendar…" /> : calendarState.error ? <ErrorBox message={calendarState.error} onRetry={calendarState.reload} /> :
            calendarGrid.length ? <div className="v-calendar-scroll"><div className="v-calendar-grid" style={{ '--calendar-days': calendarGrid[0]?.entries.length || 1 }}>
              <div className="v-calendar-room">Room type</div>
              {calendarGrid[0]?.entries.map((entry) => <div className="v-calendar-date" key={entry.date}>{new Date(`${entry.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</div>)}
              {calendarGrid.map(({ room, entries }) => <div className="v-calendar-row" key={recordId(room)}>
                <div className="v-calendar-room"><b>{room.roomName || 'Room type'}</b><small>{room.totalRooms ?? 0} rooms</small></div>
                {entries.map((entry) => <button
                  type="button"
                  className={`v-calendar-cell ${entry.status === 'closed' ? 'closed' : ''}`}
                  key={entry.date}
                  onClick={() => openDate(room, entry)}
                  title="Open date for editing"
                >
                  <b>{entry.availableRooms ?? '—'} available</b>
                  <span>{money(entry.price)} / night</span>
                  <small>{entry.blockedRooms ?? 0} blocked</small>
                </button>)}
              </div>)}
            </div></div> :
              <Table columns={[]} rows={[]} empty={{ icon: CalendarRange, title: 'No calendar entries', description: 'No inventory entries were returned for this date range.' }} />}
        </Card>}
      </>}
  </>;
}
