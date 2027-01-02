function normalizeLocation(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s-]+/g, ' ');
}

export function isComingSoonDestination(city, destinations) {
  const key = normalizeLocation(city);
  if (!key) return false;
  const destination = destinations.find((item) => normalizeLocation(item.name) === key);
  return !destination || Number(destination.hotels) === 0;
}
