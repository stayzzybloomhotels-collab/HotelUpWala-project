import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation, BriefcaseBusiness, Landmark, ShoppingBag, Bus, HeartPulse, GraduationCap, PartyPopper } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchNearbyPlaces,
  formatDistance,
  NEARBY_CATEGORIES,
  readNearbyCache,
  writeNearbyCache,
} from '../utils/nearbyPlaces.js';

const categoryIcons = {
  business: BriefcaseBusiness,
  events: PartyPopper,
  attractions: Landmark,
  shopping: ShoppingBag,
  transport: Bus,
  hospitals: HeartPulse,
  education: GraduationCap,
};

export default function NearbyPlaces({ latitude, longitude, hotelName }) {
  const mapElement = useRef(null);
  const mapInstance = useRef(null);
  const [places, setPlaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('all');
  const [expanded, setExpanded] = useState(false);
  const [leaflet, setLeaflet] = useState(null);

  useEffect(() => {
    let active = true;
    import('leaflet')
      .then((module) => {
        if (active) setLeaflet(module.default);
      })
      .catch(() => {
        if (active) setLeaflet(null);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (typeof latitude !== 'number' || typeof longitude !== 'number') {
      setLoading(false);
      setError('Map coordinates are not available for this stay.');
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setPlaces([]);
    setCategory('all');
    setExpanded(false);
    const cached = readNearbyCache(latitude, longitude);
    if (cached) {
      setPlaces(cached);
      setLoading(false);
      return () => controller.abort();
    }
    fetchNearbyPlaces(latitude, longitude, controller.signal)
      .then((data) => {
        writeNearbyCache(latitude, longitude, data);
        setPlaces(data);
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') setError('Nearby places could not be loaded right now.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [latitude, longitude]);

  const filtered = useMemo(
    () => category === 'all' ? places : places.filter((place) => place.category === category),
    [category, places]
  );
  const visible = expanded ? filtered : filtered.slice(0, 6);
  const availableCategories = NEARBY_CATEGORIES.filter((item) =>
    item.id === 'all' || places.some((place) => place.category === item.id)
  );

  useEffect(() => {
    if (!leaflet || !mapElement.current || typeof latitude !== 'number' || typeof longitude !== 'number') return undefined;
    if (!mapInstance.current) {
      mapInstance.current = leaflet.map(mapElement.current, { scrollWheelZoom: false });
      leaflet.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapInstance.current);
    }
    const map = mapInstance.current;
    map.setView([latitude, longitude], 13);
    map.eachLayer((layer) => {
      if (layer instanceof leaflet.Marker) map.removeLayer(layer);
    });
    const hotelIcon = leaflet.divIcon({
      className: 'hotel-map-marker-wrap',
      html: '<span class="hotel-map-marker">H</span>',
      iconSize: [34, 34],
      iconAnchor: [17, 34],
    });
    leaflet.marker([latitude, longitude], { icon: hotelIcon })
      .addTo(map)
      .bindPopup(`<strong>${hotelName}</strong>`);

    filtered.slice(0, 30).forEach((place) => {
      const placeIcon = leaflet.divIcon({
        className: 'place-map-marker-wrap',
        html: `<span class="place-map-marker place-${place.category}"></span>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const popup = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = place.name;
      const distance = document.createElement('div');
      distance.textContent = `Approx. ${formatDistance(place.distance)} straight-line`;
      popup.append(name, distance);
      leaflet.marker([place.latitude, place.longitude], { icon: placeIcon })
        .addTo(map)
        .bindPopup(popup);
    });
    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => window.clearTimeout(timer);
  }, [leaflet, latitude, longitude, hotelName, filtered]);

  useEffect(() => () => {
    if (mapInstance.current) {
      mapInstance.current.remove();
      mapInstance.current = null;
    }
  }, []);

  return (
    <section className="detail-section nearby-section mt-0 rounded-[18px] border border-[#e3e8ee] bg-white p-6 shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)] max-[640px]:px-[14px] max-[640px]:py-[18px]" id="nearby">
      <div className="nearby-heading">
        <div><span className="eyebrow">Around the neighbourhood</span><h2>Nearby places</h2></div>
        <span className="nearby-radius"><Navigation size={14} /> Within 10 km</span>
      </div>
      <div className="nearby-layout">
        <div className="nearby-content">
          <div className="nearby-filters" role="group" aria-label="Filter nearby places">
            {availableCategories.map((item) => (
              <button
                type="button"
                key={item.id}
                className={category === item.id ? 'active' : ''}
                onClick={() => { setCategory(item.id); setExpanded(false); }}
              >
                {item.label}
              </button>
            ))}
          </div>
          {loading && <div className="nearby-state min-h-0 rounded-[14px] border-0 bg-[#f6f8fb] px-4 py-[22px] text-[13px] text-slate-500" role="status">Finding places close to this stay…</div>}
          {!loading && error && <div className="nearby-state nearby-error min-h-0 rounded-[14px] border-0 bg-[#fdf1ef] px-4 py-[22px] text-[13px] text-[#9b4e45]" role="alert">{error}</div>}
          {!loading && !error && filtered.length === 0 && (
            <div className="nearby-state min-h-0 rounded-[14px] border-0 bg-[#f6f8fb] px-4 py-[22px] text-[13px] text-slate-500">No {category === 'all' ? 'nearby places' : category} found within 10 km.</div>
          )}
          {!loading && !error && visible.length > 0 && (
            <>
              <div className="nearby-list">
                {visible.map((place) => {
                  const Icon = categoryIcons[place.category] || Landmark;
                  const categoryLabel = NEARBY_CATEGORIES.find((item) => item.id === place.category)?.label;
                  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
                  return (
                    <article className="nearby-place-card" key={place.id}>
                      <span className={`nearby-place-icon place-${place.category}`}><Icon size={18} /></span>
                      <div>
                        <h3>{place.name}</h3>
                        {categoryLabel && <span className="nearby-place-category">{categoryLabel}</span>}
                        {place.address && <p>{place.address}</p>}
                        <span>Approx. {formatDistance(place.distance)} straight-line</span>
                      </div>
                      <div className="nearby-place-actions">
                        <a href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=16/${place.latitude}/${place.longitude}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${place.name} on map`}><MapPin size={14} /></a>
                        <a href={directionsUrl} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${place.name}`}><Navigation size={14} /></a>
                      </div>
                    </article>
                  );
                })}
              </div>
              {filtered.length > 6 && (
                <button type="button" className="nearby-show-more" onClick={() => setExpanded((current) => !current)}>
                  {expanded ? 'Show less' : `Show more (${filtered.length - 6})`}
                </button>
              )}
            </>
          )}
        </div>
        <div className="nearby-map-wrap">
          <div ref={mapElement} className="nearby-map" aria-label={`Map of ${hotelName} and nearby places`} />
          {typeof latitude === 'number' && typeof longitude === 'number' && (
            <a
              className="nearby-map-link"
              href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=15/${latitude}/${longitude}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPin size={15} /> Open location
            </a>
          )}
        </div>
      </div>
      <small className="nearby-attribution">Place data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></small>
    </section>
  );
}
