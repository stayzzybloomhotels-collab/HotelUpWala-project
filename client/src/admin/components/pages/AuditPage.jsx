import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";

export function AuditPage() {
  return <AdminResourcePage title="Audit log" subtitle="Review administrator actions recorded by the platform." fetcher={adminService.listAuditLogs} searchable={false} columns={[{ key: 'action', label: 'Action' }, { key: 'actorId.name', label: 'Administrator' }, { key: 'entityType', label: 'Resource' }, { key: 'entityId', label: 'Record' }, { key: 'summary', label: 'Summary' }, { key: 'createdAt', label: 'Timestamp', date: true }]} />;
}
