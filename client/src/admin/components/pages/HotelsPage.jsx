import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { reason, statusFilter } from "../utils/adminManagement.js";
import toast from "react-hot-toast";

const hotelImagePreview = (row) => row.images?.[0]?.url
  ? <img className="w-14 h-[38px] block object-cover rounded bg-admin-surface" src={row.images[0].url} alt={`${row.hotelName} preview`} loading="lazy" />
  : <span className="text-admin-muted">No image</span>;

export function HotelsPage() {
  const actions = [
    { label: 'Approve', confirm: true, disabled: (row) => row.approvalStatus !== 'pending', run: (row) => adminService.approveHotel(row._id || row.id) },
    { label: 'Reject', tone: 'danger', confirm: true, disabled: (row) => row.approvalStatus !== 'pending', run: (row) => { const note = reason('Reason for rejection'); return note ? adminService.rejectHotel(row._id || row.id, note) : false; } },
    { label: 'Suspend', tone: 'danger', confirm: true, disabled: (row) => row.approvalStatus !== 'approved', run: (row) => { const note = reason('Reason for suspension'); return note ? adminService.suspendHotel(row._id || row.id, note) : false; } },
    { label: 'Reactivate', confirm: true, disabled: (row) => row.approvalStatus !== 'suspended', run: (row) => adminService.reactivateHotel(row._id || row.id) },
    { label: 'Feature', disabled: (row) => row.featured || row.approvalStatus !== 'approved' || !row.isActive || !row.vendorActive || row.publiclyVisible === false, run: (row) => adminService.setHotelFeatured(row._id || row.id, true) },
    { label: 'Unfeature', disabled: (row) => !row.featured, run: (row) => adminService.setHotelFeatured(row._id || row.id, false) },
    { label: 'Set order', disabled: (row) => !row.featured, run: (row) => {
      const input = window.prompt('Featured display order (0 appears first)', String(row.featuredOrder ?? 0));
      if (input === null) return false;
      const order = Number(input);
      if (!Number.isInteger(order) || order < 0) {
        toast.error('Enter a non-negative whole number.');
        return false;
      }
      return adminService.setHotelFeatured(row._id || row.id, true, order);
    } },
    { label: 'Hide from site', disabled: (row) => row.publiclyVisible === false, run: (row) => adminService.setHotelPublicVisibility(row._id || row.id, false) },
    { label: 'Make public', disabled: (row) => row.publiclyVisible !== false || row.approvalStatus !== 'approved' || !row.isActive || !row.vendorActive, run: (row) => adminService.setHotelPublicVisibility(row._id || row.id, true) },
    { label: 'Clear flag', run: (row) => adminService.clearHotelReviewFlag(row._id || row.id) },
  ];
  return <AdminResourcePage title="Hotel moderation" subtitle="Approve listings and keep the guest-facing catalogue accurate." fetcher={adminService.listHotels} filters={statusFilter(['pending', 'approved', 'suspended', 'rejected'])} columns={[{ key: 'hotelName', label: 'Property' }, { key: 'images.0.url', label: 'Image', render: hotelImagePreview }, { key: 'cityKey', label: 'City' }, { key: 'vendorId.businessName', label: 'Vendor' }, { key: 'approvalStatus', label: 'Status', status: true }, { key: 'publiclyVisible', label: 'Public', render: (row) => row.publiclyVisible === false ? 'Hidden' : 'Visible' }, { key: 'featured', label: 'Featured' }, { key: 'featuredOrder', label: 'Order' }, { key: 'reviewFlag', label: 'Review flag' }]} actions={actions} />;
}
