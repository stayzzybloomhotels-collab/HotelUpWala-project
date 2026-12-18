import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { reason, statusFilter } from "../utils/adminManagement.js";

export function CustomersPage() {
  const actions = [
    { label: 'Block', tone: 'danger', confirm: true, disabled: (row) => row.status !== 'active', run: (row) => { const note = reason('Reason for blocking customer'); return note ? adminService.blockCustomer(row._id || row.id, note) : false; } },
    { label: 'Unblock', confirm: true, disabled: (row) => row.status !== 'blocked', run: (row) => adminService.unblockCustomer(row._id || row.id) },
  ];
  return <AdminResourcePage title="Customers" subtitle="Review customer accounts and protect the booking experience." fetcher={adminService.listCustomers} filters={statusFilter(['active', 'blocked', 'suspended'])} columns={[{ key: 'name', label: 'Customer' }, { key: 'email', label: 'Email' }, { key: 'mobile', label: 'Phone' }, { key: 'status', label: 'Status', status: true }, { key: 'createdAt', label: 'Joined', date: true }]} actions={actions} />;
}
