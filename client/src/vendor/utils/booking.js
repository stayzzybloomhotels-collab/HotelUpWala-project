
export const pageSize = 15;

export const statuses = ['payment_pending', 'pending', 'confirmed', 'completed', 'cancelled', 'failed', 'refund_pending', 'refunded', 'expired'];

// "Today" for reservations is always the Indian Standard Time calendar day, matching the booking service.
export const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const istTomorrow = () => {
  const next = new Date(`${istToday()}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};
