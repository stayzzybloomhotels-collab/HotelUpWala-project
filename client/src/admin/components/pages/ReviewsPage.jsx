import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { statusFilter } from "../utils/adminManagement.js";

export function ReviewsPage() {
  const actions = [
    { label: 'Approve', confirm: true, run: (row) => adminService.approveReview(row._id || row.id) },
    { label: 'Reject', tone: 'danger', confirm: true, run: (row) => { const note = window.prompt('Optional moderation note'); return adminService.rejectReview(row._id || row.id, note || undefined); } },
  ];
  return <AdminResourcePage title="Reviews" subtitle="Moderate guest-submitted property reviews." fetcher={adminService.listReviews} searchable={false} filters={statusFilter(['pending', 'approved', 'rejected'])} columns={[{ key: 'customerId.name', label: 'Guest' }, { key: 'hotelId.hotelName', label: 'Hotel' }, { key: 'rating', label: 'Rating' }, { key: 'comment', label: 'Review' }, { key: 'status', label: 'Status', status: true }, { key: 'createdAt', label: 'Submitted', date: true }]} actions={actions} />;
}
