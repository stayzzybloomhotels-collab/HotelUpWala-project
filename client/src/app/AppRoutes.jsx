import { useRoutes } from 'react-router-dom';
import AdminRoutes from '../admin/components/routes/AdminRoutes.jsx';
import CustomerRoutes from '../customer/routes/CustomerRoutes.jsx';
import NotFoundPage from './NotFoundPage.jsx';

export default function AppRoutes() {
  return useRoutes([
    ...AdminRoutes,
    ...CustomerRoutes,
    { path: '*', element: <NotFoundPage /> },
  ]);
}
