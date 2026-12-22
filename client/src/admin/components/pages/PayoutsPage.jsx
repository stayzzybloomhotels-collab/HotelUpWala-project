import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { inr } from "../../../utils/format.js";
import { reason, statusFilter } from "../utils/adminManagement.js";

export function PayoutsPage() {
  const actions = [
    { label: 'Approve', confirm: true, disabled: (row) => row.status !== 'requested', run: (row) => adminService.approvePayout(row._id || row.id) },
    { label: 'Reject', tone: 'danger', confirm: true, disabled: (row) => row.status !== 'requested', run: (row) => { const note = reason('Reason for rejecting payout'); return note ? adminService.rejectPayout(row._id || row.id, note) : false; } },
    { label: 'Mark paid', tone: 'success', confirm: true, disabled: (row) => row.status !== 'approved', run: (row) => { const ref = window.prompt('Enter the bank / payment reference'); if (!ref || ref.trim().length < 4) return false; if (!window.confirm(`Confirm payout of ${inr(row.amount)} with reference ${ref.trim()}?`)) return false; return adminService.markPayoutPaid(row._id || row.id, { paymentReference: ref.trim(), paymentMode: 'bank_transfer' }); } },
    { label: 'Mark failed', tone: 'danger', confirm: true, disabled: (row) => !['requested', 'approved'].includes(row.status), run: (row) => { const note = reason('Reason payout failed'); return note ? adminService.markPayoutFailed(row._id || row.id, note) : false; } },
  ];
  return <div className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5"><AdminResourcePage title="Payouts" subtitle="Approve partner disbursements and track settlement progress." fetcher={adminService.listPayouts} searchable={false} filters={statusFilter(['requested', 'approved', 'rejected', 'paid', 'failed'])} columns={[{ key: 'payoutNumber', label: 'Payout' }, { key: 'vendorId.businessName', label: 'Vendor' }, { key: 'amount', label: 'Amount', currency: true }, { key: 'status', label: 'Status', status: true }, { key: 'paymentReference', label: 'Payment ref' }, { key: 'createdAt', label: 'Requested', date: true }]} actions={actions} /></div>;
}
