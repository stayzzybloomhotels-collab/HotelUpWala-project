import { Outlet } from 'react-router-dom';
import { ProtectedRoute } from '../../../app/routes/ProtectedRoute.jsx';
import AdminLayout from '../layouts/AdminLayout.jsx';

export default function AdminGate() {
  return (
    <ProtectedRoute audience="admin" loginPath="/admin/login" requiredRole="admin">
      <AdminLayout><Outlet /></AdminLayout>
    </ProtectedRoute>
  );
}
