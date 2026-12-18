export function getRows(response, depth = 0) {
  if (Array.isArray(response)) return response;
  if (!response || typeof response !== 'object' || depth > 4) return [];
  for (const key of ['data', 'items', 'results', 'rows', 'vendors', 'hotels', 'customers', 'bookings', 'payments', 'refunds', 'payouts', 'reviews', 'messages', 'tickets', 'logs', 'admins']) {
    if (Array.isArray(response[key])) return response[key];
  }
  for (const value of Object.values(response)) {
    if (value && typeof value === 'object') {
      const rows = getRows(value, depth + 1);
      if (rows.length) return rows;
    }
  }
  return [];
}

export function getValue(row, path) {
  return String(path || '').split('.').reduce((value, key) => value?.[key], row);
}

export function labelize(value) {
  return String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function displayValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return value.name || value.title || value.email || value._id || JSON.stringify(value);
  return String(value);
}

export function rowId(row) {
  return row?._id || row?.id || row?.bookingId || row?.ticketId || row?.code || '';
}
