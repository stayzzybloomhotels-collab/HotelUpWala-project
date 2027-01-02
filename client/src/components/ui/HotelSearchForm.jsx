import { CalendarDays, ChevronDown, MapPin, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDays, todayISO } from '../../utils/format.js';
import { dayAfter, openDatePicker } from '../../utils/datePicker.js';
import { publicApi } from '../../services/publicService.js';
import { parseRoomGuests, roomGuestSearchParams } from '../../customer/utils/roomGuests.js';
import RoomGuestSelector from './RoomGuestSelector.jsx';
import toast from 'react-hot-toast';

export default function HotelSearchForm({ destinations = [], locations, compact = false, initial = {} }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(() => ({
    city: initial.city || '',
    checkIn: initial.checkIn || '',
    checkOut: initial.checkOut || '',
    q: initial.q || '',
    roomGuests: parseRoomGuests(initial.roomGuests, initial),
  }));
  const [fetchedLocations, setFetchedLocations] = useState([]);
  const [locationError, setLocationError] = useState('');
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const locationRef = useRef(null);
  const checkInRef = useRef(null);
  const checkOutRef = useRef(null);

  useEffect(() => {
    if (Array.isArray(locations)) {
      setLocationError('');
      setLocationLoading(false);
      return undefined;
    }
    let active = true;
    setLocationLoading(true);
    publicApi.cities()
      .then((cities) => {
        if (active) setFetchedLocations(Array.isArray(cities) ? cities : []);
      })
      .catch(() => {
        if (active) setLocationError('Locations could not be loaded. You can still enter a city.');
      })
      .finally(() => {
        if (active) setLocationLoading(false);
      });
    return () => { active = false; };
  }, [locations]);

  const locationOptions = useMemo(() => {
    const map = new Map();
    [...(Array.isArray(locations) ? locations : fetchedLocations), ...(Array.isArray(destinations) ? destinations : [])]
      .forEach((item) => {
        if (!item?.name) return;
        const key = String(item.key || item.name).trim().toLowerCase();
        const previous = map.get(key);
        const hotels = Number(item.hotels ?? previous?.hotels ?? 0);
        if (!previous || hotels > previous.hotels) {
          map.set(key, {
            key,
            name: item.name,
            state: item.state || previous?.state || '',
            hotels: Number.isFinite(hotels) ? hotels : 0,
          });
        }
      });
    return [...map.values()].sort((a, b) => b.hotels - a.hotels || a.name.localeCompare(b.name));
  }, [destinations, fetchedLocations, locations]);

  const filteredLocations = useMemo(() => {
    const needle = form.city.trim().toLowerCase();
    if (!needle) return locationOptions.slice(0, 8);
    return locationOptions
      .filter((loc) => loc.name.toLowerCase().includes(needle) || loc.state.toLowerCase().includes(needle))
      .slice(0, 8);
  }, [form.city, locationOptions]);

  useEffect(() => {
    const onOutside = (event) => {
      if (locationOpen && !locationRef.current?.contains(event.target)) setLocationOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [locationOpen]);

  const submit = (event) => {
    event.preventDefault();
    if (Boolean(form.checkIn) !== Boolean(form.checkOut)) {
      toast.error('Choose both check-in and check-out dates, or leave both blank.');
      return;
    }
    if (form.checkIn && form.checkOut <= form.checkIn) {
      toast.error('Check-out must be after check-in.');
      return;
    }
    const params = new URLSearchParams();
    if (form.city.trim()) params.set('city', form.city.trim());
    if (form.q.trim()) params.set('q', form.q.trim());
    if (form.checkIn) params.set('checkIn', form.checkIn);
    if (form.checkOut) params.set('checkOut', form.checkOut);
    Object.entries(roomGuestSearchParams(form.roomGuests)).forEach(([key, value]) => params.set(key, value));
    params.set('page', '1');
    setLocationOpen(false);
    navigate(`/hotels?${params.toString()}`);
  };

  return (
    <form className={`search-panel huw-search-bar${compact ? ' search-panel-compact' : ''}`} onSubmit={submit}>
      <div className="search-field destination-field" ref={locationRef}>
        <label htmlFor="search-location-input">Select Location</label>
        <div className="search-input-wrap">
          <MapPin size={17} className="search-field-icon" aria-hidden="true" />
          <input
            id="search-location-input"
            name="city"
            value={form.city}
            onFocus={() => setLocationOpen(true)}
            onChange={(event) => {
              setForm((current) => ({ ...current, city: event.target.value }));
              setLocationOpen(true);
            }}
            placeholder="Where would you like to stay?"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={locationOpen}
            aria-controls="search-location-options"
          />
          <button
            type="button"
            className="search-chevron-btn"
            aria-label="Toggle location suggestions"
            aria-expanded={locationOpen}
            onClick={() => setLocationOpen((value) => !value)}
          >
            <ChevronDown size={15} />
          </button>
        </div>
        {locationOpen && (
          <div className="search-dropdown location-dropdown" id="search-location-options" role="listbox" aria-label="Available destinations">
            {filteredLocations.map((loc) => (
              <button
                type="button"
                role="option"
                key={loc.key}
                className="location-option"
                aria-selected={form.city === loc.name}
                onClick={() => {
                  setForm((current) => ({ ...current, city: loc.name }));
                  setLocationOpen(false);
                  openDatePicker(checkInRef.current);
                }}
              >
                <span className="location-option-main">
                  <MapPin size={14} />
                  <span>
                    <strong>{loc.name}</strong>
                    {loc.state && <small>{loc.state}</small>}
                  </span>
                </span>
                <span className="location-option-count">
                  {loc.hotels > 0
                    ? `${loc.hotels} ${loc.hotels === 1 ? 'hotel' : 'hotels'}`
                    : 'Coming soon'}
                </span>
              </button>
            ))}
            {!filteredLocations.length && (
              <p className="location-empty" role="status">
                {locationError || (locationLoading ? 'Loading available locations…' : 'No matching locations. You can search this city by name.')}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="search-field">
        <label htmlFor="search-checkin-input">Check In</label>
        <div className="search-input-wrap">
          <CalendarDays size={16} className="search-field-icon" aria-hidden="true" />
          <input
            ref={checkInRef}
            id="search-checkin-input"
            type="date"
            name="checkIn"
            min={todayISO()}
            value={form.checkIn}
            onClick={(event) => openDatePicker(event.currentTarget)}
            onChange={(event) => {
              const checkIn = event.target.value;
              setForm((current) => ({
                ...current,
                checkIn,
                checkOut: current.checkOut && current.checkOut <= checkIn ? '' : current.checkOut,
              }));
              if (checkOutRef.current) checkOutRef.current.min = dayAfter(checkIn);
              openDatePicker(checkOutRef.current);
            }}
          />
        </div>
      </div>

      <div className="search-field">
        <label htmlFor="search-checkout-input">Check Out</label>
        <div className="search-input-wrap">
          <CalendarDays size={16} className="search-field-icon" aria-hidden="true" />
          <input
            ref={checkOutRef}
            id="search-checkout-input"
            type="date"
            name="checkOut"
            min={form.checkIn ? dayAfter(form.checkIn) : addDays(1)}
            value={form.checkOut}
            onClick={(event) => openDatePicker(event.currentTarget)}
            onChange={(event) => setForm((current) => ({ ...current, checkOut: event.target.value }))}
          />
        </div>
      </div>

      <RoomGuestSelector
        roomGuests={form.roomGuests}
        onChange={(roomGuests) => setForm((current) => ({ ...current, roomGuests }))}
      />

      <button className="huw-btn search-submit search-gold-btn" type="submit">
        <Search size={17} /> <span>Search Hotels</span>
      </button>
    </form>
  );
}
