import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { reason, statusFilter } from "../utils/adminManagement.js";

export function VendorsPage() {
  const actions = [
    { label: 'View KYC', disabled: (row) => row.kycStatus !== 'submitted' && row.kycStatus !== 'verified', run: async (row) => {
      const vendorId = row._id || row.id;
      const details = await adminService.getVendor(vendorId);
      const doc = details?.vendor?.kycDocuments?.[0];
      if (!doc?._id && !doc?.id) { window.alert('No KYC document is available for this vendor.'); return false; }
      const response = await adminService.getVendorKycDocument(vendorId, doc._id || doc.id);
      const blob = response.data instanceof Blob ? response.data : new Blob([response.data]);
      if (blob.type.includes('application/json')) {
        const signed = JSON.parse(await blob.text());
        if (signed.url) window.open(signed.url, '_blank', 'noopener,noreferrer');
        else throw new Error('The KYC document could not be opened.');
      } else {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener,noreferrer');
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } },
    { label: 'View bank', run: async (row) => {
      const b = await adminService.getVendorBank(row._id || row.id);
      window.alert(`Account Holder: ${b.accountHolderName}\nBank: ${b.bankName}${b.branch ? ` (${b.branch})` : ''}\nAccount: ${b.accountNumber}\nIFSC: ${b.ifsc}${b.upiId ? `\nUPI: ${b.upiId}` : ''}${b.pan ? `\nPAN: ${b.pan}` : ''}`);
      return false;
    } },
    { label: 'Approve', confirm: true, disabled: (row) => !['pending', 'under_review', 'rejected'].includes(row.approvalStatus), run: (row) => adminService.approveVendor(row._id || row.id, row.kycStatus !== 'verified') },
    { label: 'Verify KYC', tone: 'success', confirm: true, disabled: (row) => row.kycStatus !== 'submitted', run: (row) => adminService.reviewVendorKyc(row._id || row.id, { status: 'verified' }) },
    { label: 'Reject KYC', tone: 'danger', confirm: true, disabled: (row) => row.kycStatus !== 'submitted', run: (row) => { const remarks = reason('Reason for rejecting KYC'); return remarks ? adminService.reviewVendorKyc(row._id || row.id, { status: 'rejected', remarks }) : false; } },
    { label: 'Reject', tone: 'danger', confirm: true, disabled: (row) => !['pending', 'under_review'].includes(row.approvalStatus), run: (row) => { const remarks = reason('Reason for rejecting vendor'); return remarks ? adminService.rejectVendor(row._id || row.id, remarks) : false; } },
    { label: 'Suspend', tone: 'danger', confirm: true, disabled: (row) => row.approvalStatus !== 'approved', run: (row) => { const note = reason('Reason for suspension'); return note ? adminService.suspendVendor(row._id || row.id, note) : false; } },
    { label: 'Reactivate', confirm: true, disabled: (row) => row.approvalStatus !== 'suspended', run: (row) => adminService.reactivateVendor(row._id || row.id) },
    { label: 'Commission', confirm: true, run: (row) => { const percent = Number(window.prompt('Enter custom commission percent (0–100)')); if (!Number.isFinite(percent) || percent < 0 || percent > 100) return false; return adminService.setVendorCommission(row._id || row.id, { mode: 'custom', percent }); } },
  ];
  return <AdminResourcePage title="Vendors & KYC" subtitle="Review partner onboarding, verify KYC and manage marketplace access." fetcher={adminService.listVendors} filters={statusFilter(['pending', 'under_review', 'approved', 'suspended', 'rejected'])} columns={[{ key: 'businessName', label: 'Business' }, { key: 'ownerName', label: 'Owner' }, { key: 'businessEmail', label: 'Email' }, { key: 'businessMobile', label: 'Phone' }, { key: 'kycStatus', label: 'KYC status', status: true }, { key: 'approvalStatus', label: 'Status', status: true }, { key: 'createdAt', label: 'Joined', date: true }]} actions={actions} />;
}
