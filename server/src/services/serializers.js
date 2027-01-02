import { toISODate } from '../utils/dates.js';

const stayDates = (b) => ({ checkIn: toISODate(b.checkIn), checkOut: toISODate(b.checkOut) });
export const customerBookingView = (b) => ({
  id: b._id, bookingNumber: b.bookingNumber, bookingStatus: b.bookingStatus, paymentStatus: b.paymentStatus, refundStatus: b.refundStatus,
  hotelId: b.hotelId, roomId: b.roomId, hotel: { name: b.hotelSnapshot?.hotelName, slug: b.hotelSnapshot?.slug, city: b.hotelSnapshot?.city, address: b.hotelSnapshot?.address, image: b.hotelSnapshot?.image, checkInTime: b.hotelSnapshot?.checkInTime, checkOutTime: b.hotelSnapshot?.checkOutTime, managedBy: b.hotelSnapshot?.vendorBusinessName },
  room: { name: b.priceSnapshot?.roomName, mealPlan: b.priceSnapshot?.mealPlan, bedType: b.priceSnapshot?.bedType },
  ...stayDates(b), nights: b.nights, roomQuantity: b.roomQuantity, adults: b.adults, children: b.children, roomGuests: b.roomGuests, guestDetails: b.guestDetails,
  price: { roomCharges: b.priceSnapshot?.roomCharges, extraGuestCharges: b.priceSnapshot?.extraGuestCharges, subtotal: b.subtotal, discount: b.discount, coupon: b.couponSnapshot?.code, taxes: b.taxes, totalAmount: b.totalAmount, currency: 'INR' },
  cancellationPolicy: b.cancellationPolicySnapshot, cancellation: b.cancellationDetails && { ...b.cancellationDetails, reason: b.cancellationReason }, cancellationRequest: b.cancellationRequest?.status !== 'none' ? b.cancellationRequest : undefined,
  holdExpiresAt: b.bookingStatus === 'payment_pending' ? b.holdExpiresAt : undefined, invoiceNumber: b.invoice?.number, awaitingHotelConfirmation: b.bookingStatus === 'pending', noShow: b.noShow, createdAt: b.createdAt,
});
const showGuest = (b) => ['confirmed', 'pending', 'completed', 'cancelled', 'refund_pending', 'refunded'].includes(b.bookingStatus) && b.paymentStatus !== 'unpaid';
export const vendorBookingView = (b) => ({
  id: b._id, bookingNumber: b.bookingNumber, bookingStatus: b.bookingStatus, paymentStatus: b.paymentStatus, hotelId: b.hotelId, roomId: b.roomId,
  hotelName: b.hotelSnapshot?.hotelName, roomName: b.priceSnapshot?.roomName, ...stayDates(b), nights: b.nights, roomQuantity: b.roomQuantity, adults: b.adults, children: b.children, roomGuests: b.roomGuests,
  guest: showGuest(b) ? { ...b.guestDetails } : { masked: true }, // guest data only once the booking is paid
  pricing: { subtotal: b.subtotal, discount: b.discount, taxes: b.taxes, totalAmount: b.totalAmount },
  commission: b.commissionSnapshot && { percent: b.commissionSnapshot.percent, amount: b.commissionSnapshot.amount, vendorNet: b.commissionSnapshot.vendorNet },
  checkedInAt: b.checkedInAt, checkedOutAt: b.checkedOutAt, noShow: b.noShow,
  statusHistory: b.statusHistory || [],
  invoice: b.invoice?.number ? { number: b.invoice.number, issuedAt: b.invoice.issuedAt } : undefined,
  cancellation: b.cancellationDetails && { ...b.cancellationDetails, reason: b.cancellationReason },
  cancellationDetails: b.cancellationDetails,
  cancellationRequest: b.cancellationRequest?.status !== 'none' ? b.cancellationRequest : undefined,
  awaitingYourConfirmation: b.bookingStatus === 'pending', createdAt: b.createdAt,
});

export function invoiceView(b) {
  const byRate = new Map();
  for (const n of b.taxSnapshot?.perNight || []) { const k = n.ratePercent; const x = byRate.get(k) || { ratePercent: k, taxableAmount: 0, taxAmount: 0 }; x.taxableAmount += n.taxableAmount; x.taxAmount += n.amount; byRate.set(k, x); }
  return {
    invoiceNumber: b.invoice.number, issuedAt: b.invoice.issuedAt, bookingNumber: b.bookingNumber, currency: 'INR', bookingStatus: b.bookingStatus,
    seller: { businessName: b.hotelSnapshot?.vendorBusinessName, gstin: b.hotelSnapshot?.vendorGSTIN, property: b.hotelSnapshot?.hotelName, address: b.hotelSnapshot?.address, city: b.hotelSnapshot?.city, state: b.hotelSnapshot?.state },
    buyer: { name: b.guestDetails?.primary?.name, email: b.guestDetails?.primary?.email, mobile: b.guestDetails?.primary?.mobile },
    stay: { ...stayDates(b), nights: b.nights, rooms: b.roomQuantity, roomType: b.priceSnapshot?.roomName, adults: b.adults, children: b.children, roomGuests: b.roomGuests },
    lines: [
      { description: `${b.priceSnapshot?.roomName} x ${b.roomQuantity} room(s) x ${b.nights} night(s)`, amount: b.priceSnapshot?.roomCharges },
      ...(b.priceSnapshot?.extraGuestCharges ? [{ description: 'Extra guest charges', amount: b.priceSnapshot.extraGuestCharges }] : []),
      ...(b.discount ? [{ description: `Discount${b.couponSnapshot?.code ? ` (${b.couponSnapshot.code})` : ''}`, amount: -b.discount }] : []),
    ],
    taxes: [...byRate.values()].map((x) => ({ ratePercent: x.ratePercent, taxableAmount: Math.round(x.taxableAmount * 100) / 100, taxAmount: Math.round(x.taxAmount * 100) / 100 })),
    totalTax: b.taxes, totalAmount: b.totalAmount, paymentStatus: b.paymentStatus, refundStatus: b.refundStatus,
    note: 'Invoice data for display; the legally valid tax invoice format must be confirmed with a tax adviser.',
  };
}
