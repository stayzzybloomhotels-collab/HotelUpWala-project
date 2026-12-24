const CACHE_PREFIX = 'hotelupwala-nearby-v3';

export const NEARBY_CATEGORIES = [
  { id: 'all', label: 'All places' },
  { id: 'business', label: 'Business' },
  { id: 'events', label: 'Events' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'hospitals', label: 'Hospitals' },
  { id: 'transport', label: 'Transport' },
  { id: 'attractions', label: 'Attractions' },
  { id: 'education', label: 'Education' },
];

export function haversineKm(from, to) {
  const toRadians = (degrees) => degrees * (Math.PI / 180);
  const earthRadiusKm = 6371;
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) * Math.sin(latitudeDelta / 2) +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) *
      Math.sin(longitudeDelta / 2);
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function categoryForTags(tags = {}) {
  if (tags.office || tags.industrial || tags.landuse === 'industrial' ||
      tags.amenity === 'office' || tags.craft === 'software') return 'business';
  if (tags.amenity === 'conference_centre' || tags.amenity === 'exhibition_centre' ||
      tags.amenity === 'convention_centre' || tags.amenity === 'events_venue' ||
      tags.amenity === 'community_centre' || tags.amenity === 'banquet') return 'events';
  if (tags.shop || tags.amenity === 'marketplace' || tags.tourism === 'mall') return 'shopping';
  if (tags.amenity === 'bus_station' || tags.amenity === 'taxi' ||
      tags.railway === 'station' || tags.aeroway === 'aerodrome') return 'transport';
  if (tags.amenity === 'hospital' || tags.amenity === 'clinic' ||
      tags.amenity === 'pharmacy' || tags.amenity === 'doctors') return 'hospitals';
  if (tags.amenity === 'university' || tags.amenity === 'college' ||
      tags.amenity === 'school' || tags.amenity === 'training') return 'education';
  return 'attractions';
}

// OpenStreetMap ke `image` ya `wikimedia_commons` tag se photo ka link (agar ho)
export function imageForTags(tags = {}) {
  const direct = String(tags.image || '').trim();
  if (/^https:\/\/\S+\.(jpe?g|png|webp)(\?\S*)?$/i.test(direct)) return direct;
  const file = [tags.wikimedia_commons, direct]
    .map((value) => String(value || '').trim())
    .find((value) => /^File:.+\.(jpe?g|png|webp)$/i.test(value));
  return file
    ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.slice(5))}?width=480`
    : '';
}

export function formatDistance(distanceKm) {
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} m`;
  return `${distanceKm.toFixed(distanceKm < 10 ? 1 : 0)} km`;
}

export function normalizeNearbyElements(elements = [], latitude, longitude) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return [];
  return elements
    .map((element) => {
      const tags = element?.tags || {};
      const name = [tags.name, tags['name:en']]
        .find((candidate) => typeof candidate === 'string' && candidate.trim());
      const id = element?.id;
      if (id === undefined || id === null || !String(id).trim() || !Number.isSafeInteger(Number(id)) ||
          Number(id) < 0 || !['node', 'way', 'relation'].includes(element?.type)) return null;
      const placeLatitude = typeof element?.lat === 'number' ? element.lat : element?.center?.lat;
      const placeLongitude = typeof element?.lon === 'number' ? element.lon : element?.center?.lon;
      if (!name || !Number.isFinite(placeLatitude) || !Number.isFinite(placeLongitude) ||
          placeLatitude < -90 || placeLatitude > 90 || placeLongitude < -180 || placeLongitude > 180) return null;
      const distance = haversineKm(
        { latitude, longitude },
        { latitude: placeLatitude, longitude: placeLongitude }
      );
      if (distance > 10) return null;
      return {
        id: `${element.type}-${id}`,
        name: name.trim(),
        category: categoryForTags(tags),
        latitude: placeLatitude,
        longitude: placeLongitude,
        distance,
        address: tags['addr:full'] || tags['addr:street'] || tags['addr:city'] || '',
        image: imageForTags(tags),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.distance - b.distance)
    .filter((place, index, all) => all.findIndex((item) => item.name === place.name) === index);
}

export function nearbyCacheKey(latitude, longitude) {
  return `${CACHE_PREFIX}:${latitude.toFixed(4)}:${longitude.toFixed(4)}`;
}

export function readNearbyCache(latitude, longitude) {
  try {
    const raw = sessionStorage.getItem(nearbyCacheKey(latitude, longitude));
    if (!raw) return null;
    const cached = JSON.parse(raw);
    return Date.now() - cached.savedAt < 30 * 60 * 1000 ? cached.places : null;
  } catch {
    return null;
  }
}

export function writeNearbyCache(latitude, longitude, places) {
  try {
    sessionStorage.setItem(
      nearbyCacheKey(latitude, longitude),
      JSON.stringify({ savedAt: Date.now(), places })
    );
  } catch {
    // Session storage can be unavailable; the live result still remains usable.
  }
}

export async function fetchNearbyPlaces(latitude, longitude, signal) {
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  const query = `[out:json][timeout:10];(nwr(around:10000,${latitude},${longitude})["office"];nwr(around:10000,${latitude},${longitude})["industrial"];nwr(around:10000,${latitude},${longitude})["landuse"="industrial"];nwr(around:10000,${latitude},${longitude})["amenity"~"conference_centre|exhibition_centre|convention_centre|events_venue|community_centre|banquet|marketplace|bus_station|taxi|hospital|clinic|pharmacy|doctors|university|college|school"];nwr(around:10000,${latitude},${longitude})["shop"];nwr(around:10000,${latitude},${longitude})["tourism"];nwr(around:10000,${latitude},${longitude})["leisure"~"park|garden|museum"];nwr(around:10000,${latitude},${longitude})["railway"="station"];nwr(around:10000,${latitude},${longitude})["aeroway"="aerodrome"];);out center tags;`;
  let lastError;

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const abortParent = () => controller.abort();
    signal?.addEventListener('abort', abortParent, { once: true });
    if (signal?.aborted) abortParent();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Nearby place provider returned ${response.status}`);
      const data = await response.json();
      return normalizeNearbyElements(data.elements, latitude, longitude);
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abortParent);
    }
  }
  throw lastError || new Error('Nearby places are unavailable.');
}