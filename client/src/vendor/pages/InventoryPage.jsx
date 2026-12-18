import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CalendarDays,
  Check,
  CircleOff,
  Hotel,
  RefreshCw,
  Save,
  Settings2,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';

import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import {
  Card,
  CardBody,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageHeader,
  recordId,
  rowsFrom,
  useRemote,
  money,
} from '../components/shared.jsx';
import './InventoryPage.css';

const EMPTY_PATCH = {
  price: '',
  totalRooms: '',
  extraGuestPrice: '',
  minNights: '',
  status: '',
};

function localISO(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function todayISO() {
  const today = new Date();
  return localISO(today.getFullYear(), today.getMonth(), today.getDate());
}

function addDays(value, amount) {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + amount);
  return localISO(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatDate(value, options = { day: 'numeric', month: 'short' }) {
  if (!value) return '—';
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', options);
}

function formatWeekday(value) {
  return formatDate(value, { weekday: 'short' });
}

function dateIsBeforeToday(value) {
  return value < todayISO();
}

function getAvailabilityStatus(entry) {
  if (entry?.status === 'closed') return 'closed';
  if (entry?.status !== 'open') return 'unknown';
  const available = Number(entry.availableRooms);
  const total = Number(entry.totalRooms);
  if (Number.isFinite(available) && available <= 0) return 'sold-out';
  if (Number.isFinite(available) && Number.isFinite(total) && available < total) {
    return 'limited';
  }
  return 'available';
}

function getStatusLabel(status) {
  return {
    available: 'Available',
    limited: 'Limited',
    'sold-out': 'Sold out',
    closed: 'Closed',
    unknown: 'No data',
  }[status] || 'No data';
}

export default function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const propertyId = searchParams.get('propertyId') || '';
  const [hotelId, setHotelId] = useState(propertyId);
  const [startDate, setStartDate] = useState(todayISO);
  const [filterRoomId, setFilterRoomId] = useState('');
  const [selectedRoomIds, setSelectedRoomIds] = useState([]);
  const [activeRoomId, setActiveRoomId] = useState('');
  const [from, setFrom] = useState(todayISO);
  const [to, setTo] = useState(todayISO);
  const [patch, setPatch] = useState(EMPTY_PATCH);
  const [blockRooms, setBlockRooms] = useState('');
  const [busy, setBusy] = useState(false);
  const [showBulkEditor, setShowBulkEditor] = useState(false);
  const [notice, setNotice] = useState('');

  const endDate = useMemo(() => addDays(startDate, 13), [startDate]);
  const days = useMemo(
    () => Array.from({ length: 14 }, (_, index) => addDays(startDate, index)),
    [startDate],
  );

  const propertiesState = useRemote(
    () => vendorService.listHotels({ page: 1, limit: 50 }),
    [],
  );
  const properties = rowsFrom(propertiesState.data);

  useEffect(() => {
    if (propertyId && propertyId !== hotelId) {
      setHotelId(propertyId);
    } else if (!propertyId && !hotelId && properties.length) {
      const firstPropertyId = recordId(properties[0]);
      setHotelId(firstPropertyId);
      const next = new URLSearchParams(searchParams);
      next.set('propertyId', firstPropertyId);
      setSearchParams(next, { replace: true });
    }
  }, [hotelId, propertyId, properties, searchParams, setSearchParams]);

  useEffect(() => {
    setFilterRoomId('');
    setSelectedRoomIds([]);
    setActiveRoomId('');
    setShowBulkEditor(false);
  }, [hotelId]);

  const roomsState = useRemote(
    () => (hotelId ? vendorService.listRooms(hotelId) : Promise.resolve([])),
    [hotelId],
  );
  const rooms = rowsFrom(roomsState.data);

  const calendarState = useRemote(async () => {
    if (!hotelId || !rooms.length) return [];
    return Promise.all(
      rooms.map(async (room) => ({
        room,
        entries: rowsFrom(
          await vendorService.getCalendar(recordId(room), startDate, endDate),
        ),
      })),
    );
  }, [hotelId, startDate, endDate, roomsState.loading, rooms.length]);

  const calendarRows = rowsFrom(calendarState.data);
  const visibleRows = useMemo(
    () => calendarRows.filter(({ room }) => !filterRoomId || recordId(room) === filterRoomId),
    [calendarRows, filterRoomId],
  );
  const selectedRoom = rooms.find((room) => recordId(room) === activeRoomId);
  const selectedProperty = properties.find((property) => recordId(property) === hotelId);
  const roomName = (room) => room?.roomName || room?.name || 'Room type';
  const entryFor = (row, date) => row.entries.find((entry) => entry.date === date);

  const snapshot = useMemo(() => {
    let total = 0;
    let available = 0;
    let booked = 0;
    let reserved = 0;
    let records = 0;
    visibleRows.forEach(({ room, entries }) => {
      const entry = entries.find((item) => item.date === startDate);
      if (!entry) return;
      records += 1;
      total += Number(entry.totalRooms ?? room.totalRooms ?? 0);
      available += Number(entry.availableRooms ?? 0);
      booked += Number(entry.bookedRooms ?? 0);
      reserved += Number(entry.reservedRooms ?? 0);
    });
    return { total, available, booked, reserved, records };
  }, [visibleRows, startDate]);

  const updatePatch = (key, value) => {
    setPatch((current) => ({ ...current, [key]: value }));
  };

  const selectProperty = (id) => {
    setHotelId(id);
    const next = new URLSearchParams(searchParams);
    if (id) next.set('propertyId', id);
    else next.delete('propertyId');
    setSearchParams(next, { replace: true });
    setNotice('');
  };

  const chooseRoomFilter = (id) => {
    setFilterRoomId(id);
    setSelectedRoomIds([]);
    setActiveRoomId('');
    setShowBulkEditor(false);
  };

  const selectCalendarDate = (room, entry) => {
    if (dateIsBeforeToday(entry.date)) {
      toast.error('Past dates cannot be edited from this calendar.');
      return;
    }
    setActiveRoomId(recordId(room));
    setFrom(entry.date);
    setTo(entry.date);
    setShowBulkEditor(false);
    setNotice('');
  };

  const toggleRoom = (id) => {
    setSelectedRoomIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
    setActiveRoomId('');
    setShowBulkEditor(false);
  };

  const allVisibleSelected = visibleRows.length > 0 &&
    visibleRows.every(({ room }) => selectedRoomIds.includes(recordId(room)));

  const toggleAllVisible = () => {
    const visibleIds = visibleRows.map(({ room }) => recordId(room));
    setSelectedRoomIds((current) => (
      allVisibleSelected
        ? current.filter((id) => !visibleIds.includes(id))
        : [...new Set([...current, ...visibleIds])]
    ));
    setActiveRoomId('');
    setShowBulkEditor(false);
  };

  const validateRange = () => {
    if (!from || !to || to < from) {
      toast.error('Please select a valid date range.');
      return false;
    }
    if (from < startDate || to > endDate) {
      toast.error('Choose dates within the visible 14-day calendar.');
      return false;
    }
    if (dateIsBeforeToday(from)) {
      toast.error('Please select today or a future date.');
      return false;
    }
    return true;
  };

  const validatePatch = () => {
    if (patch.price !== '' && (!Number.isFinite(Number(patch.price)) || Number(patch.price) < 0)) {
      toast.error('Price cannot be negative.');
      return false;
    }
    if (
      patch.totalRooms !== '' &&
      (!Number.isInteger(Number(patch.totalRooms)) ||
        Number(patch.totalRooms) < 0 ||
        Number(patch.totalRooms) > 500)
    ) {
      toast.error('Total rooms must be a whole number from 0 to 500.');
      return false;
    }
    if (
      patch.extraGuestPrice !== '' &&
      (!Number.isFinite(Number(patch.extraGuestPrice)) || Number(patch.extraGuestPrice) < 0)
    ) {
      toast.error('Extra guest price cannot be negative.');
      return false;
    }
    if (
      patch.minNights !== '' &&
      (!Number.isInteger(Number(patch.minNights)) ||
        Number(patch.minNights) < 1 ||
        Number(patch.minNights) > 30)
    ) {
      toast.error('Minimum stay must be a whole number from 1 to 30 nights.');
      return false;
    }
    return true;
  };

  const applyInventory = async (event) => {
    event.preventDefault();
    const targetIds = activeRoomId ? [activeRoomId] : selectedRoomIds;
    if (!targetIds.length) {
      toast.error('Select at least one room type to update.');
      return;
    }
    if (!validateRange() || !validatePatch()) return;

    const payload = { from, to };
    if (patch.price !== '') payload.price = Number(patch.price);
    if (patch.totalRooms !== '') payload.totalRooms = Number(patch.totalRooms);
    if (patch.extraGuestPrice !== '') payload.extraGuestPrice = Number(patch.extraGuestPrice);
    if (patch.minNights !== '') payload.minNights = Number(patch.minNights);
    if (patch.status) payload.status = patch.status;
    if (Object.keys(payload).length === 2) {
      toast.error('Please enter at least one value to update.');
      return;
    }

    setBusy(true);
    setNotice('');
    try {
      const results = await Promise.allSettled(
        targetIds.map((id) => vendorService.bulkUpdateInventory(id, payload)),
      );
      const failures = results.filter((result) => result.status === 'rejected');
      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      const updatedDates = fulfilled.reduce(
        (sum, result) => sum + Number(result.value?.updated || 0),
        0,
      );
      const rejectedDates = fulfilled.reduce(
        (sum, result) => sum + (result.value?.rejected?.length || 0),
        0,
      );

      if (failures.length) {
        const detail = extractError(failures[0].reason);
        toast.error(
          `${fulfilled.length} of ${targetIds.length} room types updated. ${detail}`,
        );
        if (fulfilled.length) setNotice('Some selected room types were updated; review the error message.');
      } else if (rejectedDates) {
        toast.error(
          `${updatedDates} dates updated. ${rejectedDates} dates could not be changed because of existing reservations or bookings.`,
        );
        setNotice('Inventory was partially updated; some dates have existing reservations or bookings.');
      } else {
        toast.success('Inventory and rates updated successfully.');
        setNotice(`${targetIds.length} room type${targetIds.length === 1 ? '' : 's'} updated successfully.`);
      }

      setPatch(EMPTY_PATCH);
      calendarState.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  const updateBlocks = async (unblock) => {
    if (!activeRoomId) {
      toast.error('Select one room type before managing maintenance blocks.');
      return;
    }
    if (!validateRange()) return;
    if (
      !unblock &&
      blockRooms &&
      (!Number.isInteger(Number(blockRooms)) || Number(blockRooms) < 1)
    ) {
      toast.error('Enter a valid number of rooms to block.');
      return;
    }

    setBusy(true);
    setNotice('');
    try {
      if (unblock) {
        await vendorService.unblockInventory(activeRoomId, { from, to });
        toast.success('Blocked inventory released successfully.');
        setNotice('Maintenance blocks released successfully.');
      } else {
        await vendorService.blockInventory(activeRoomId, {
          from,
          to,
          ...(blockRooms ? { rooms: Number(blockRooms) } : {}),
        });
        toast.success('Rooms blocked successfully.');
        setNotice('Maintenance blocks saved successfully.');
      }
      calendarState.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  const closeEditor = () => {
    setActiveRoomId('');
    setShowBulkEditor(false);
  };

  const editorOpen = Boolean(activeRoomId || showBulkEditor);
  const selectedTargetCount = activeRoomId ? 1 : selectedRoomIds.length;

  return (
    <div className="vendor-inventory-page">
      <PageHeader
        eyebrow="PROPERTY OPERATIONS"
        title="Inventory & rates"
        description="A clear nightly view of rooms, rates and sell status across your property."
        actions={
          <button
            type="button"
            className="v-btn secondary"
            onClick={() => calendarState.reload()}
            disabled={!hotelId || calendarState.loading}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        }
      />

      {propertiesState.loading ? (
        <Loading message="Loading your properties..." />
      ) : propertiesState.error ? (
        <ErrorBox message={propertiesState.error} onRetry={propertiesState.reload} />
      ) : properties.length === 0 ? (
        <Card>
          <Empty
            icon={Hotel}
            title="Add a property first"
            description="Your inventory calendar will appear after you add a property and create room types."
          />
        </Card>
      ) : (
        <>
          <Card className="vi-filter-card">
            <CardBody>
              <div className="vi-filter-row">
                <Field
                  label="Property"
                  value={hotelId}
                  onChange={selectProperty}
                  options={properties.map((property) => ({
                    value: recordId(property),
                    label: property.hotelName || property.name || 'Property',
                  }))}
                  required
                />
                <Field
                  label="Room type"
                  value={filterRoomId}
                  onChange={chooseRoomFilter}
                  options={rooms.map((room) => ({
                    value: recordId(room),
                    label: roomName(room),
                  }))}
                  disabled={!hotelId || roomsState.loading || !rooms.length}
                />
                <div className="vi-window-control" aria-label="Inventory date range">
                  <span className="vi-control-label">Date range</span>
                  <div className="vi-window-actions">
                    <button
                      type="button"
                      aria-label="Previous 14 days"
                      onClick={() => setStartDate((value) => addDays(value, -14))}
                    >
                      <ArrowLeft size={16} />
                    </button>
                    <div className="vi-window-range">
                      <CalendarDays size={16} />
                      <strong>{formatDate(startDate)} – {formatDate(endDate, { day: 'numeric', month: 'short', year: 'numeric' })}</strong>
                    </div>
                    <button
                      type="button"
                      aria-label="Next 14 days"
                      onClick={() => setStartDate((value) => addDays(value, 14))}
                    >
                      <ArrowRight size={16} />
                    </button>
                    <button
                      type="button"
                      className="vi-today-button"
                      onClick={() => setStartDate(todayISO())}
                    >
                      Today
                    </button>
                  </div>
                </div>
              </div>
              {selectedProperty && (
                <div className="vi-property-context">
                  <Hotel size={15} />
                  <span>{selectedProperty.hotelName || selectedProperty.name}</span>
                  <span className="vi-context-separator">·</span>
                  <span>{rooms.length} room types</span>
                </div>
              )}
              {roomsState.loading && <p className="vi-inline-message">Loading room types…</p>}
              {roomsState.error && (
                <div className="v-alert error" role="alert">{roomsState.error}</div>
              )}
            </CardBody>
          </Card>

          {hotelId && !roomsState.loading && !roomsState.error && !rooms.length && (
            <Card>
              <Empty
                icon={BedDouble}
                title="No room types yet"
                description="Create a room type for this property to start managing availability and rates."
              />
            </Card>
          )}

          {hotelId && rooms.length > 0 && (
            <>
              <section className="vi-snapshot" aria-label={`Inventory snapshot for ${formatDate(startDate, { day: 'numeric', month: 'long', year: 'numeric' })}`}>
                <div className="vi-snapshot-heading">
                  <span>INVENTORY SNAPSHOT</span>
                  <b>{formatDate(startDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b>
                </div>
                <div className="vi-metrics">
                  <div className="vi-metric">
                    <span className="vi-metric-icon navy"><BedDouble size={17} /></span>
                    <div><small>Total rooms</small><strong>{snapshot.records ? snapshot.total : '—'}</strong></div>
                  </div>
                  <div className="vi-metric">
                    <span className="vi-metric-icon green"><Check size={17} /></span>
                    <div><small>Available</small><strong>{snapshot.records ? snapshot.available : '—'}</strong></div>
                  </div>
                  <div className="vi-metric">
                    <span className="vi-metric-icon orange"><Users size={17} /></span>
                    <div><small>Booked</small><strong>{snapshot.records ? snapshot.booked : '—'}</strong></div>
                  </div>
                  <div className="vi-metric vi-occupancy">
                    <span className="vi-metric-icon blue"><CalendarDays size={17} /></span>
                    <div>
                      <small>Occupancy</small>
                      <strong>{snapshot.records && snapshot.total
                        ? `${Math.round(((snapshot.booked + snapshot.reserved) / snapshot.total) * 100)}%`
                        : '—'}</strong>
                    </div>
                  </div>
                </div>
                <p className="vi-snapshot-note">Occupancy includes booked and reserved rooms. Counts reflect the selected room filter.</p>
              </section>

              <Card className="vi-calendar-card">
                <div className="vi-calendar-heading">
                  <div>
                    <span className="vi-section-kicker">DAILY INVENTORY</span>
                    <h2>Availability calendar</h2>
                    <p>Click a date to adjust that room type. Select rows to make a bulk update.</p>
                  </div>
                  <div className="vi-bulk-actions">
                    {selectedRoomIds.length > 0 && (
                      <>
                        <span className="vi-selected-count">{selectedRoomIds.length} selected</span>
                        <button
                          type="button"
                          className="v-btn"
                          onClick={() => {
                            setActiveRoomId('');
                            setShowBulkEditor(true);
                            setFrom(startDate);
                            setTo(startDate);
                          }}
                        >
                          <Settings2 size={14} />
                          Bulk update
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="vi-legend" aria-label="Availability statuses">
                  <span><i className="available" />Available</span>
                  <span><i className="limited" />Limited</span>
                  <span><i className="sold-out" />Sold out</span>
                  <span><i className="closed" />Closed</span>
                </div>

                {calendarState.loading ? (
                  <Loading message="Loading 14-day room inventory…" />
                ) : calendarState.error ? (
                  <ErrorBox message={calendarState.error} onRetry={calendarState.reload} />
                ) : !visibleRows.length ? (
                  <div className="vi-empty-filter">
                    <Empty
                      icon={BedDouble}
                      title="No room types match this filter"
                      description="Choose another room type to see its daily inventory."
                    />
                  </div>
                ) : (
                  <div className="vi-calendar-scroll" role="region" aria-label="Scrollable room inventory calendar" tabIndex="0">
                    <table className="vi-calendar-table">
                      <thead>
                        <tr>
                          <th className="vi-sticky-room vi-room-heading">
                            <label className="vi-select-all">
                              <input
                                type="checkbox"
                                checked={allVisibleSelected}
                                onChange={toggleAllVisible}
                                aria-label="Select all visible room types"
                              />
                              <span>Room type</span>
                            </label>
                          </th>
                          {days.map((day) => (
                            <th key={day} className={day === todayISO() ? 'is-today' : ''}>
                              <span>{formatWeekday(day)}</span>
                              <b>{formatDate(day, { day: 'numeric' })}</b>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleRows.map((row) => {
                          const roomId = recordId(row.room);
                          const selected = selectedRoomIds.includes(roomId);
                          return (
                            <tr key={roomId} className={selected ? 'is-row-selected' : ''}>
                              <td className="vi-sticky-room vi-room-label">
                                <label className="vi-room-select">
                                  <input
                                    type="checkbox"
                                    checked={selected}
                                    onChange={() => toggleRoom(roomId)}
                                    aria-label={`Select ${roomName(row.room)}`}
                                  />
                                  <span className="vi-room-info">
                                    <b>{roomName(row.room)}</b>
                                    <small>{row.room.totalRooms ?? '—'} rooms · {row.room.maxGuests || row.room.capacity || '—'} guests</small>
                                  </span>
                                </label>
                              </td>
                              {days.map((day) => {
                                const entry = entryFor(row, day);
                                const status = entry ? getAvailabilityStatus(entry) : 'unknown';
                                const past = dateIsBeforeToday(day);
                                const active = activeRoomId === roomId && from === day && to === day;
                                return (
                                  <td key={day}>
                                    <button
                                      type="button"
                                      disabled={!entry || past}
                                      className={`vi-day-cell status-${status}${past ? ' is-past' : ''}${active ? ' is-selected' : ''}`}
                                      onClick={() => entry && selectCalendarDate(row.room, entry)}
                                      title={entry
                                        ? `${day} · ${entry.availableRooms ?? '—'} available · ${money(entry.price)} · ${getStatusLabel(status)}`
                                        : `${day} · No inventory record`}
                                      aria-label={entry
                                        ? `${roomName(row.room)}, ${formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}: ${entry.availableRooms ?? '—'} available, ${money(entry.price)}, ${getStatusLabel(status)}`
                                        : `${roomName(row.room)}, ${day}: no inventory record`}
                                    >
                                      {entry ? (
                                        <>
                                          <span className={`vi-status-label ${status}`}>{getStatusLabel(status)}</span>
                                          <b className="vi-available-count">{entry.availableRooms ?? '—'} <small>avail.</small></b>
                                          <span className="vi-day-price">{money(entry.price)}</span>
                                          {Number(entry.blockedRooms || 0) > 0 && (
                                            <small className="vi-blocked-count">{entry.blockedRooms} blocked</small>
                                          )}
                                        </>
                                      ) : <span className="vi-no-data">—</span>}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="vi-calendar-footer">
                  <span>Availability shown as rooms available per night</span>
                  <span>Rates shown in INR · Past dates are read-only</span>
                </div>
              </Card>

              {editorOpen && (
                <Card className="vi-editor-card">
                  <div className="vi-editor-heading">
                    <div>
                      <span className="vi-section-kicker">INVENTORY MANAGEMENT</span>
                      <h2>{activeRoomId ? roomName(selectedRoom) : `Bulk update · ${selectedTargetCount} room types`}</h2>
                      <p>{activeRoomId ? 'Update this room type across the selected date range.' : 'Apply the same rate and availability changes to each selected room type.'}</p>
                    </div>
                    <button type="button" className="vi-close-editor" onClick={closeEditor} aria-label="Close inventory editor">
                      <X size={17} />
                    </button>
                  </div>

                  {notice && <div className="vi-success-notice" role="status"><Check size={15} />{notice}</div>}

                  <CardBody>
                    <form onSubmit={applyInventory}>
                      <div className="vi-editor-fields">
                        <Field
                          label="From"
                          type="date"
                          value={from}
                          min={startDate}
                          max={endDate}
                          onChange={setFrom}
                          required
                        />
                        <Field
                          label="To"
                          type="date"
                          value={to}
                          min={from || startDate}
                          max={endDate}
                          onChange={setTo}
                          required
                        />
                        <Field
                          label="Nightly rate (₹)"
                          type="number"
                          min="0"
                          step="0.01"
                          value={patch.price}
                          onChange={(value) => updatePatch('price', value)}
                          placeholder="No change"
                        />
                        <Field
                          label="Total rooms"
                          type="number"
                          min="0"
                          max="500"
                          value={patch.totalRooms}
                          onChange={(value) => updatePatch('totalRooms', value)}
                          placeholder="No change"
                        />
                        <Field
                          label="Extra guest rate (₹)"
                          type="number"
                          min="0"
                          step="0.01"
                          value={patch.extraGuestPrice}
                          onChange={(value) => updatePatch('extraGuestPrice', value)}
                          placeholder="No change"
                        />
                        <Field
                          label="Minimum stay (nights)"
                          type="number"
                          min="1"
                          max="30"
                          value={patch.minNights}
                          onChange={(value) => updatePatch('minNights', value)}
                          placeholder="No change"
                        />
                        <Field
                          label="Sales status"
                          value={patch.status}
                          onChange={(value) => updatePatch('status', value)}
                          options={[
                            { value: 'open', label: 'Reopen for sale' },
                            { value: 'closed', label: 'Stop sell' },
                          ]}
                        />
                      </div>
                      <div className="vi-editor-actions">
                        <span>Leave fields blank to keep their current values.</span>
                        <button type="submit" className="v-btn" disabled={busy || !selectedTargetCount}>
                          <Save size={15} />
                          {busy ? 'Saving…' : 'Save inventory'}
                        </button>
                      </div>
                    </form>

                    {activeRoomId && (
                      <div className="vi-block-section">
                        <div>
                          <b>Maintenance blocks</b>
                          <p>Reduce rooms for maintenance, or release blocks for this date range.</p>
                        </div>
                        <div className="vi-block-controls">
                          <Field
                            label="Rooms to block"
                            type="number"
                            min="1"
                            max={selectedRoom?.totalRooms || 500}
                            value={blockRooms}
                            onChange={setBlockRooms}
                            placeholder="All available rooms"
                          />
                          <div className="vi-block-buttons">
                            <button
                              type="button"
                              className="v-btn secondary"
                              disabled={busy}
                              onClick={() => updateBlocks(true)}
                            >
                              Release blocks
                            </button>
                            <button
                              type="button"
                              className="v-btn navy"
                              disabled={busy}
                              onClick={() => updateBlocks(false)}
                            >
                              <CircleOff size={14} />
                              Block rooms
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardBody>
                </Card>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
