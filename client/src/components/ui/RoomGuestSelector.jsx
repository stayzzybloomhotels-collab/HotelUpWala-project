import { ChevronDown, Minus, Plus, Users } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { getRoomGuestTotals, isValidRoomGuests } from '../../customer/utils/roomGuests.js';

export default function RoomGuestSelector({ roomGuests, onChange, compact = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const id = useId();
  const totals = getRoomGuestTotals(roomGuests);
  const guestCount = totals.adults + totals.children;
  const summary = `${roomGuests.length} ${roomGuests.length === 1 ? 'Room' : 'Rooms'}, ${guestCount} ${guestCount === 1 ? 'Guest' : 'Guests'}`;

  useEffect(() => {
    const onOutside = (event) => {
      if (open && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const updateRoom = (index, field, delta) => {
    const next = roomGuests.map((room, roomIndex) => {
      if (roomIndex !== index) return room;
      const value = room[field] + delta;
      return { ...room, [field]: value };
    });
    if (isValidRoomGuests(next)) onChange(next);
  };

  return (
    <div className={`search-field guest-field room-guest-selector${compact ? ' compact' : ''}`} ref={rootRef}>
      <label id={`${id}-label`}>Rooms &amp; guests</label>
      <button
        type="button"
        className="search-guests-trigger"
        aria-labelledby={`${id}-label`}
        aria-expanded={open}
        aria-controls={`${id}-dialog`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="search-guests-summary">
          <Users size={16} className="search-field-icon" aria-hidden="true" />
          <span>{summary}</span>
        </span>
        <ChevronDown size={15} />
      </button>

      {open && (
        <div className="search-dropdown guests-dropdown" id={`${id}-dialog`} role="dialog" aria-label="Select rooms and guests">
          {roomGuests.map((room, index) => (
            <section className="guest-room-section" key={index} aria-label={`Room ${index + 1}`}>
              <div className="guest-room-heading">
                <strong>Room {index + 1}</strong>
                {roomGuests.length > 1 && (
                  <button
                    type="button"
                    className="guest-remove-room"
                    onClick={() => onChange(roomGuests.filter((_, roomIndex) => roomIndex !== index))}
                  >
                    Remove room
                  </button>
                )}
              </div>
              {['adults', 'children'].map((field) => {
                const title = field === 'adults' ? 'Adults' : 'Children';
                const minimum = field === 'adults' ? 1 : 0;
                const atCapacity = room.adults + room.children >= 3;
                return (
                  <div className="guest-stepper-row" key={field}>
                    <div>
                      <strong>{title}</strong>
                      <small>{field === 'adults' ? 'Ages 13+' : 'Ages 0–12'}</small>
                    </div>
                    <div className="guest-stepper-controls">
                      <button
                        type="button"
                        aria-label={`Decrease ${title.toLowerCase()} in room ${index + 1}`}
                        disabled={room[field] <= minimum}
                        onClick={() => updateRoom(index, field, -1)}
                      >
                        <Minus size={14} />
                      </button>
                      <span>{room[field]}</span>
                      <button
                        type="button"
                        aria-label={`Increase ${title.toLowerCase()} in room ${index + 1}`}
                        disabled={atCapacity || (field === 'adults' && room.adults >= 3) || (field === 'children' && room.children >= 2)}
                        onClick={() => updateRoom(index, field, 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
          {roomGuests.length < 4 && (
            <button type="button" className="guest-add-room" onClick={() => onChange([...roomGuests, { adults: 1, children: 0 }])}>
              <Plus size={14} /> Add Room
            </button>
          )}
          <button type="button" className="guests-done-btn" onClick={() => setOpen(false)}>
            Done
          </button>
        </div>
      )}
    </div>
  );
}
