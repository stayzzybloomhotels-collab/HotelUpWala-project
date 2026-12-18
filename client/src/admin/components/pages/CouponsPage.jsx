import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";

export function CouponsPage() {
  const create = { label: 'Create coupon', confirm: true, submit: (payload) => adminService.coupons.create(payload), fields: [
    { name: 'code', label: 'Coupon code' }, { name: 'title', label: 'Offer title', required: false }, { name: 'discountType', label: 'Discount type', type: 'select', options: [{ value: 'percentage', label: 'Percentage' }, { value: 'flat', label: 'Fixed amount' }] }, { name: 'value', label: 'Discount value', type: 'number', min: 0.01 }, { name: 'minBookingAmount', label: 'Minimum booking amount (INR)', type: 'number', min: 0, required: false }, { name: 'validFrom', label: 'Starts on', type: 'date', required: false }, { name: 'validTill', label: 'Expires on', type: 'date', required: false }, { name: 'usageLimit', label: 'Usage limit', type: 'number', required: false, min: 1 },
  ] };
  const edit = { label: 'Edit coupon', confirm: true, submit: (id, payload) => adminService.coupons.update(id, payload), fields: create.fields.slice(1) };
  const actions = [
    { label: 'Deactivate', tone: 'danger', confirm: true, disabled: (row) => row.active === false, run: (row) => adminService.coupons.update(row._id || row.id, { active: false }) },
    { label: 'Activate', disabled: (row) => row.active === true, run: (row) => adminService.coupons.update(row._id || row.id, { active: true }) },
    { label: 'Delete', tone: 'danger', confirm: true, run: (row) => adminService.coupons.remove(row._id || row.id) },
  ];
  return <AdminResourcePage title="Coupons" subtitle="Create and maintain guest offers and redemption rules." fetcher={adminService.coupons.list} columns={[{ key: 'code', label: 'Code' }, { key: 'title', label: 'Offer' }, { key: 'discountType', label: 'Type' }, { key: 'value', label: 'Discount' }, { key: 'validFrom', label: 'Starts', date: true }, { key: 'validTill', label: 'Expires', date: true }, { key: 'active', label: 'Active' }, { key: 'usageLimit', label: 'Usage limit' }]} actions={actions} create={create} edit={edit} />;
}
