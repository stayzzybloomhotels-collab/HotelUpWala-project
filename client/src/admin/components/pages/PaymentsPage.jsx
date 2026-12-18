import { useState } from "react";
import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { statusFilter } from "../utils/adminManagement.js";

export function PaymentsPage() {
  const [search, setSearch] = useState('payments');
  const paymentColumns = [{ key: 'gatewayOrderId', label: 'Order ID' }, { key: 'gatewayPaymentId', label: 'Payment ID' }, { key: 'bookingId', label: 'Booking' }, { key: 'amount', label: 'Amount', currency: true }, { key: 'paymentMethod', label: 'Method' }, { key: 'status', label: 'Status', status: true }, { key: 'createdAt', label: 'Created', date: true }];
  const refundColumns = [{ key: 'gatewayRefundId', label: 'Refund ID' }, { key: 'bookingId', label: 'Booking' }, { key: 'type', label: 'Type' }, { key: 'amount', label: 'Amount', currency: true }, { key: 'status', label: 'Status', status: true }, { key: 'createdAt', label: 'Created', date: true }];
  const fetcher = search === 'payments' ? adminService.listPayments : adminService.listRefunds;
  const actions = search === 'refunds' ? [{ label: 'Retry refund', tone: 'danger', confirm: true, disabled: (row) => row.status !== 'failed', run: (row) => adminService.retryRefund(row._id || row.id) }] : [];
  return <div className="admin-page"><div className="admin-segmented"><button className={search === 'payments' ? 'selected' : ''} onClick={() => setSearch('payments')}>Payments</button><button className={search === 'refunds' ? 'selected' : ''} onClick={() => setSearch('refunds')}>Refunds</button></div><AdminResourcePage key={search} title={search === 'payments' ? 'Payments' : 'Refunds'} subtitle="Track payment collection and refund processing across all bookings." fetcher={fetcher} searchable={false} columns={search === 'payments' ? paymentColumns : refundColumns} actions={actions} filters={statusFilter(search === 'payments' ? ['created', 'authorized', 'captured', 'failed', 'refunded'] : ['pending', 'processing', 'processed', 'failed'])} headerActions={search === 'payments' ? [{ label: 'Reconcile payments', tone: 'secondary', success: 'Payment reconciliation completed', run: () => { if (!window.confirm('Run payment reconciliation now?')) return false; return adminService.reconcilePayments(); } }] : []} /></div>;
}
