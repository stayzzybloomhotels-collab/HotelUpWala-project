import { useEffect, useState } from "react";
import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";

export function AdminsPage() {
  const [permissionCodes, setPermissionCodes] = useState([]);
  useEffect(() => {
    let active = true;
    adminService.listPermissions().then((items) => { if (active && Array.isArray(items)) setPermissionCodes(items); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const permissionHelp = permissionCodes.length ? `Available: ${permissionCodes.join(', ')}` : 'Use permission codes such as dashboard.view, vendors.view. Leave blank for a restricted account.';
  const create = { label: 'Add administrator', submit: ({ permissions, ...payload }) => adminService.createAdmin({ ...payload, permissions: String(permissions || '').split(',').map((item) => item.trim()).filter(Boolean) }), fields: [{ name: 'name', label: 'Full name' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'mobile', label: 'Mobile number', required: false }, { name: 'password', label: 'Temporary password (12+ characters)', type: 'password', minLength: 12 }, { name: 'permissions', label: 'Permission codes (comma-separated)', type: 'textarea', required: false, description: permissionHelp }] };
  const actions = [{ label: 'Block access', tone: 'danger', confirm: true, disabled: (row) => row.status !== 'active', run: (row) => adminService.updateAdmin(row._id || row.id, { status: 'blocked' }) }, { label: 'Activate', confirm: true, disabled: (row) => row.status === 'active', run: (row) => adminService.updateAdmin(row._id || row.id, { status: 'active' }) }];
  return <AdminResourcePage title="Administrators" subtitle="Manage secure admin access and team accounts." fetcher={adminService.listAdmins} searchable={false} columns={[{ key: 'name', label: 'Administrator' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role' }, { key: 'isSuperAdmin', label: 'Super admin' }, { key: 'status', label: 'Status', status: true }, { key: 'createdAt', label: 'Created', date: true }]} actions={actions} create={create} />;
}
