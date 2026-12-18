import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { reason, statusFilter } from "../utils/adminManagement.js";

export function BookingsPage() {
  const actions = [
    { label: 'Cancel', tone: 'danger', confirm: true, disabled: (row) => ['cancelled', 'refunded', 'failed', 'expired'].includes(row.bookingStatus), run: (row) => { const note = reason('Reason for cancelling booking'); return note ? adminService.cancelBooking(row._id || row.id, { reason: note }) : false; } },
    { label: 'Approve cancel', confirm: true, disabled: (row) => row.cancellationRequest !== 'requested', run: (row) => adminService.decideCancellationRequest(row._id || row.id, { approve: true, refundPercent: 100 }) },
    { label: 'Decline cancel', tone: 'danger', confirm: true, disabled: (row) => row.cancellationRequest !== 'requested', run: (row) => { const note = reason('Note for declining cancellation'); return note ? adminService.decideCancellationRequest(row._id || row.id, { approve: false, note }) : false; } },
    { label: 'Manual refund', tone: 'danger', confirm: true, disabled: (row) => !['paid', 'partially_refunded'].includes(row.paymentStatus), run: (row) => { const amount = Number(window.prompt('Refund amount in INR')); if (!Number.isFinite(amount) || amount <= 0) return false; const note = reason('Reason for refund'); return note ? adminService.manualRefund(row._id || row.id, { amount, reason: note }) : false; } },
  ];
  return <AdminResourcePage title="Bookings" subtitle="Monitor stays, booking status and cancellation requests." fetcher={adminService.listBookings} filters={statusFilter(['payment_pending', 'pending', 'confirmed', 'cancelled', 'completed', 'refund_pending', 'refunded'])} columns={[{ key: 'bookingNumber', label: 'Booking' }, { key: 'guest', label: 'Customer' }, { key: 'hotel', label: 'Hotel' }, { key: 'checkIn', label: 'Check-in', date: true }, { key: 'totalAmount', label: 'Amount', currency: true }, { key: 'bookingStatus', label: 'Status', status: true }, { key: 'cancellationRequest', label: 'Cancellation', status: true }]} actions={actions} />;
}
