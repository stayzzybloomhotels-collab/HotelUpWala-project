import { SOCKET_URL } from './constants';

export function inr(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '₹0';
  return '₹' + Math.round(Number(n)).toLocaleString('en-IN');
}

export function inrExact(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '₹0.00';
  return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function toISODate(d) {
  if (!d) return '';
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10);
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
}

export function addDays(n, fromDate = new Date()) {
  const d = new Date(fromDate);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export function todayISO() {
  const now = new Date();
  const offsetMs = 330 * 60 * 1000;
  return new Date(now.getTime() + offsetMs).toISOString().slice(0, 10);
}

export function nightsBetween(ci, co) {
  if (!ci || !co) return 1;
  const diff = Math.round((new Date(co) - new Date(ci)) / 864e5);
  return Math.max(1, diff);
}

export function formatDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/uploads')) return `${SOCKET_URL}${url}`;
  return url;
}

export function extractError(err, fallback = 'Something went wrong') {
  if (!err) return fallback;
  if (['ECONNABORTED', 'ETIMEDOUT'].includes(err.code)) {
    return 'This request is taking longer than expected. Please try again.';
  }
  if (err.code === 'ERR_NETWORK') {
    return 'A network problem prevented this request. Check your connection and try again.';
  }
  const data = err.response?.data;
  if (data?.error) {
    const { message, details } = data.error;
    if (Array.isArray(details) && details.length > 0) {
      const first = details[0];
      if (first?.message) return `${message}: ${first.path ? `${first.path} — ` : ''}${first.message}`;
    }
    if (details?.missing?.length) {
      return `${message}: ${details.missing.join(', ')}`;
    }
    return message || fallback;
  }
  return err.message || fallback;
}

export function uuidKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'huw-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
