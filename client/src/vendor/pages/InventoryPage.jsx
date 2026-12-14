
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  CircleOff,
  Hotel,
  RefreshCw,
  Save,
  Settings2,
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

function localISO(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function monthBounds(monthValue) {
  const [year, month] = monthValue.split('-').map(Number);
  return {
    from: localISO(year, month - 1, 1),
    to: localISO(year, month - 1, new Date(year, month, 0).getDate()),
  };
}

function shiftMonth(value, amount) {
  const [year, month] = value.split('-').map(Number);
  const date = new Date(year, month - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonth(value) {
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function formatDay(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
  });
}

function dateIsBeforeToday(date) {
  const today = new Date();
  const todayValue = localISO(today.getFullYear(), today.getMonth(), today.getDate());
  return date < todayValue;
}

export default function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const propertyId = searchParams.get('propertyId') || '';
  const mode = searchParams.get('mode') || '';
  const initialMonth = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  })();

  const [month, setMonth] = useState(initialMonth);
  const [hotelId, setHotelId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [patch, setPatch] = useState({
    price: '',
    totalRooms: '',
    status: '',
  });
  const [blockRooms, setBlockRooms] = useState('');
  const [busy, setBusy] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  useEffect(() => {
    setHotelId(propertyId);
    setRoomId('');
  }, [propertyId]);

  const bounds = useMemo(() => monthBounds(month), [month]);

  const propertiesState = useRemote(
    () => vendorService.listHotels({ page: 1, limit: 50 }),
    [],
  );

  const roomsState = useRemote(
    () => (hotelId ? vendorService.listRooms(hotelId) : Promise.resolve([])),
    [hotelId],
  );

  const properties = rowsFrom(propertiesState.data);
  const rooms = rowsFrom(roomsState.data);

  const calendarState = useRemote(async () => {
    if (!hotelId || !rooms.length) return [];

    return Promise.all(
      rooms.map(async (room) => ({
        room,
        entries: rowsFrom(
          await vendorService.getCalendar(
            recordId(room),
            bounds.from,
            bounds.to,
          ),
        ),
      })),
    );
  }, [hotelId, bounds.from, bounds.to, roomsState.loading, rooms.length]);

  const calendarRows = rowsFrom(calendarState.data);
  const selectedRoom = rooms.find((room) => recordId(room) === roomId);

  const days = useMemo(() => {
    const [year, monthNumber] = month.split('-').map(Number);
    const totalDays = new Date(year, monthNumber, 0).getDate();

    return Array.from({ length: totalDays }, (_, index) => ({
      date: localISO(year, monthNumber - 1, index + 1),
      day: index + 1,
    }));
  }, [month]);

  const updatePatch = (key, value) => {
    setPatch((current) => ({ ...current, [key]: value }));
  };

  const selectProperty = (id) => {
    setHotelId(id);
    setRoomId('');
    setFrom('');
    setTo('');
    setShowEditor(false);
    const next = new URLSearchParams(searchParams);
    if (id) next.set('propertyId', id);
    else next.delete('propertyId');
    setSearchParams(next, { replace: true });
  };

  const selectCalendarDate = (room, entry) => {
    if (dateIsBeforeToday(entry.date)) {
      toast.error('Past dates cannot be edited from this calendar.');
      return;
    }

    setRoomId(recordId(room));
    setFrom(entry.date);
    setTo(entry.date);
    setShowEditor(true);
  };

  const selectRoom = (id) => {
    setRoomId(id);
    setShowEditor(Boolean(id));
  };

  const validateRange = () => {
    if (!roomId) {
      toast.error('Please select a room type.');
      return false;
    }

    if (!from || !to || to < from) {
      toast.error('Please select a valid date range.');
      return false;
    }

    if (dateIsBeforeToday(from)) {
      toast.error('Please select today or a future date.');
      return false;
    }

    return true;
  };

  const applyInventory = async (event) => {
    event.preventDefault();
    if (!validateRange()) return;

    const payload = { from, to };

    if (patch.price !== '') payload.price = Number(patch.price);
    if (patch.totalRooms !== '') payload.totalRooms = Number(patch.totalRooms);
    if (patch.status) payload.status = patch.status;

    if (Object.keys(payload).length === 2) {
      toast.error('Please enter at least one value to update.');
      return;
    }

    if (patch.price !== '' && Number(patch.price) < 0) {
      toast.error('Price cannot be negative.');
      return;
    }

    if (
      patch.totalRooms !== '' &&
      (!Number.isInteger(Number(patch.totalRooms)) ||
        Number(patch.totalRooms) < 0)
    ) {
      toast.error('Total rooms must be a valid non-negative whole number.');
      return;
    }

    setBusy(true);
    try {
      const result = await vendorService.bulkUpdateInventory(roomId, payload);

      const updated = result?.updated;
      const rejected = result?.rejected?.length || 0;

      if (rejected) {
        toast.error(
          `${updated ?? 0} dates updated. ${rejected} dates could not be changed because of existing reservations or bookings.`,
        );
      } else {
        toast.success('Inventory and rates updated successfully.');
      }

      setPatch({ price: '', totalRooms: '', status: '' });
      calendarState.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  const updateBlocks = async (unblock) => {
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
    try {
      if (unblock) {
        await vendorService.unblockInventory(roomId, { from, to });
        toast.success('Blocked inventory released successfully.');
      } else {
        await vendorService.blockInventory(roomId, {
          from,
          to,
          ...(blockRooms ? { rooms: Number(blockRooms) } : {}),
        });
        toast.success('Rooms blocked successfully.');
      }

      calendarState.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  const selectedEntries =
    calendarRows.find(({ room }) => recordId(room) === roomId)?.entries || [];

  const selectedSummary = selectedEntries.filter(
    (entry) => entry.date >= bounds.from && entry.date <= bounds.to,
  );

  const activeDays = selectedSummary.filter(
    (entry) => entry.status === 'open',
  ).length;

  const closedDays = selectedSummary.filter(
    (entry) => entry.status === 'closed',
  ).length;

  const selectedProperty = properties.find(
    (property) => recordId(property) === hotelId,
  );

  return (
    <div className="vendor-inventory-page">
      <PageHeader
        eyebrow="PROPERTY OPERATIONS"
        title={{
          availability: 'Room Availability',
          rates: 'Rates & Pricing',
          'rate-plans': 'Rate Plans',
          bulk: 'Bulk Updates',
          'stop-sell': 'Stop Sell & Closed Dates',
        }[mode] || 'Inventory & rates'}
        description={{
          availability: 'Review open, booked and blocked room availability.',
          rates: 'Update nightly rates for selected date ranges.',
          'rate-plans': 'Maintain the room rate plan through inventory updates.',
          bulk: 'Apply availability or rate changes across a date range.',
          'stop-sell': 'Close or reopen selected dates for sale.',
        }[mode] || 'Manage daily room availability, prices and blocked inventory.'}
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
        <ErrorBox
          message={propertiesState.error}
          onRetry={propertiesState.reload}
        />
      ) : properties.length === 0 ? (
        <Card>
          <Empty
            icon={Hotel}
            title="Add a property first"
            description="Your room inventory calendar will appear after you add a property and create room types."
          />
        </Card>
      ) : (
        <>
          <Card className="vi-filter-card">
            <CardBody>
              <div className="vi-filter-grid">
                <Field
                  label="Select property"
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
                  value={roomId}
                  onChange={selectRoom}
                  options={rooms.map((room) => ({
                    value: recordId(room),
                    label: room.roomName || 'Room type',
                  }))}
                  disabled={!hotelId || roomsState.loading || !rooms.length}
                />

                <div className="vi-month-control">
                  <span>Calendar month</span>
                  <div>
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => setMonth((value) => shiftMonth(value, -1))}
                    >
                      <ArrowLeft size={16} />
                    </button>
                    <strong>{formatMonth(month)}</strong>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => setMonth((value) => shiftMonth(value, 1))}
                    >
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              </div>

              {selectedProperty && (
                <div className="vi-property-context">
                  <Hotel size={15} />
                  <span>{selectedProperty.hotelName || selectedProperty.name}</span>
                  <span className="vi-context-separator">/</span>
                  <span>{rooms.length} room types</span>
                </div>
              )}

              {roomsState.loading && (
                <p className="vi-inline-message">Loading room types...</p>
              )}

              {roomsState.error && (
                <div className="v-alert error">{roomsState.error}</div>
              )}

              {hotelId && !roomsState.loading && !rooms.length && (
                <div className="v-alert">
                  No room types found. Please add room types to this property first.
                </div>
              )}
            </CardBody>
          </Card>

          {hotelId && rooms.length > 0 && (
            <>
              <div className="vi-summary-grid">
                <div className="vi-summary-card">
                  <span className="vi-summary-icon blue">
                    <CalendarDays size={18} />
                  </span>
                  <div>
                    <small>Calendar period</small>
                    <b>{days.length} days</b>
                  </div>
                </div>
                <div className="vi-summary-card">
                  <span className="vi-summary-icon green">
                    <Check size={18} />
                  </span>
                  <div>
                    <small>Open dates</small>
                    <b>{roomId ? activeDays : '—'}</b>
                  </div>
                </div>
                <div className="vi-summary-card">
                  <span className="vi-summary-icon orange">
                    <CircleOff size={18} />
                  </span>
                  <div>
                    <small>Closed dates</small>
                    <b>{roomId ? closedDays : '—'}</b>
                  </div>
                </div>
                <div className="vi-summary-card">
                  <span className="vi-summary-icon purple">
                    <Hotel size={18} />
                  </span>
                  <div>
                    <small>Room types</small>
                    <b>{rooms.length}</b>
                  </div>
                </div>
              </div>

              <Card className="vi-calendar-card">
                <div className="vi-calendar-heading">
                  <div>
                    <h2>Monthly availability calendar</h2>
                    <p>
                      Select any date cell to edit its rate and availability.
                    </p>
                  </div>
                  <span className="vi-calendar-month">
                    <CalendarDays size={15} />
                    {formatMonth(month)}
                  </span>
                </div>

                <div className="vi-legend">
                  <span><i className="open" /> Open</span>
                  <span><i className="closed" /> Closed</span>
                  <span><i className="blocked" /> Blocked rooms</span>
                  <span><i className="past" /> Past date</span>
                </div>

                {calendarState.loading ? (
                  <Loading message="Loading monthly room inventory..." />
                ) : calendarState.error ? (
                  <ErrorBox
                    message={calendarState.error}
                    onRetry={calendarState.reload}
                  />
                ) : (
                  <div className="vi-calendar-scroll">
                    <table className="vi-calendar-table">
                      <thead>
                        <tr>
                          <th className="vi-sticky-room">Room type</th>
                          {days.map((day) => (
                            <th key={day.date}>
                              <span>{formatDay(day.date).split(',')[0]}</span>
                              <b>{day.day}</b>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {calendarRows.map(({ room, entries }) => {
                          const entryMap = new Map(
                            entries.map((entry) => [entry.date, entry]),
                          );

                          return (
                            <tr key={recordId(room)}>
                              <td className="vi-sticky-room vi-room-label">
                                <b>{room.roomName || 'Room type'}</b>
                                <span>{room.totalRooms ?? 0} rooms</span>
                              </td>

                              {days.map((day) => {
                                const entry = entryMap.get(day.date);
                                const past = dateIsBeforeToday(day.date);
                                const closed = entry?.status === 'closed';
                                const blocked = Number(entry?.blockedRooms || 0) > 0;
                                const selected =
                                  roomId === recordId(room) &&
                                  from === day.date &&
                                  to === day.date;

                                return (
                                  <td key={day.date}>
                                    <button
                                      type="button"
                                      disabled={!entry || past}
                                      className={[
                                        'vi-day-cell',
                                        closed ? 'is-closed' : 'is-open',
                                        blocked ? 'has-blocked' : '',
                                        past ? 'is-past' : '',
                                        selected ? 'is-selected' : '',
                                      ].filter(Boolean).join(' ')}
                                      onClick={() =>
                                        entry && selectCalendarDate(room, entry)
                                      }
                                      title={
                                        entry
                                          ? `${day.date} | ${entry.availableRooms} available | ${money(entry.price)}`
                                          : 'No inventory record'
                                      }
                                    >
                                      {entry ? (
                                        <>
                                          <b>{entry.availableRooms ?? 0}</b>
                                          <span>{money(entry.price)}</span>
                                          {blocked && (
                                            <small>{entry.blockedRooms} blocked</small>
                                          )}
                                          {closed && <em>Closed</em>}
                                        </>
                                      ) : (
                                        <span className="vi-no-data">—</span>
                                      )}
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
                  <span>Availability shown as rooms available per night.</span>
                  <span>Rates shown in INR.</span>
                </div>
              </Card>

              {roomId && (
                <Card className="vi-editor-card">
                  <div className="vi-editor-heading">
                    <div>
                      <span className="vi-editor-eyebrow">
                        INVENTORY MANAGEMENT
                      </span>
                      <h2>
                        {showEditor ? 'Update room availability & rates' : 'Manage selected room'}
                      </h2>
                      <p>
                        {selectedRoom?.roomName || 'Selected room type'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="vi-collapse-button"
                      onClick={() => setShowEditor((value) => !value)}
                    >
                      <Settings2 size={15} />
                      {showEditor ? 'Hide editor' : 'Open editor'}
                      <ChevronDown
                        size={15}
                        className={showEditor ? 'vi-chevron-up' : ''}
                      />
                    </button>
                  </div>

                  {showEditor && (
                    <CardBody>
                      <div className="vi-edit-range">
                        <Field
                          label="From date"
                          type="date"
                          value={from}
                          min={bounds.from}
                          max={bounds.to}
                          onChange={setFrom}
                          required
                        />
                        <Field
                          label="To date"
                          type="date"
                          value={to}
                          min={from || bounds.from}
                          max={bounds.to}
                          onChange={setTo}
                          required
                        />
                      </div>

                      <form onSubmit={applyInventory}>
                        <div className="vi-editor-fields">
                          <Field
                            label="Nightly price (₹)"
                            type="number"
                            min="0"
                            step="0.01"
                            value={patch.price}
                            onChange={(value) => updatePatch('price', value)}
                            placeholder="No change"
                          />
                          <Field
                            label="Total room inventory"
                            type="number"
                            min="0"
                            max="500"
                            value={patch.totalRooms}
                            onChange={(value) => updatePatch('totalRooms', value)}
                            placeholder="No change"
                          />
                          <Field
                            label="Availability status"
                            value={patch.status}
                            onChange={(value) => updatePatch('status', value)}
                            options={[
                              { value: 'open', label: 'Open for booking' },
                              { value: 'closed', label: 'Close for booking' },
                            ]}
                          />
                        </div>

                        <div className="vi-editor-actions">
                          <button
                            type="submit"
                            className="v-btn"
                            disabled={busy}
                          >
                            <Save size={15} />
                            {busy ? 'Saving...' : 'Save changes'}
                          </button>
                        </div>
                      </form>

                      <div className="vi-block-section">
                        <div>
                          <b>Block rooms for maintenance</b>
                          <p>
                            Block a specific number of rooms or all available
                            rooms for the selected date range.
                          </p>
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
                    </CardBody>
                  )}
                </Card>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
