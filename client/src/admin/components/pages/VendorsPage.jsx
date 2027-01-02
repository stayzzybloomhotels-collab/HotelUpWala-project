import { useCallback, useEffect, useState } from "react";
import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";
import { reason, statusFilter } from "../utils/adminManagement.js";
import toast from "react-hot-toast";
import { extractError } from "../../../utils/format.js";
import { flattenChangedValues } from "../../../utils/propertyChangeDiff.js";

const bankFields = [
  ["Account holder", "accountHolderName"],
  ["Bank", "bankName"],
  ["Branch", "branch"],
  ["Account number", "accountNumber"],
  ["IFSC", "ifsc"],
  ["UPI ID", "upiId"],
  ["PAN", "pan"],
];

function BankDetails({ title, bank = {} }) {
  return <div className="rounded bg-admin-surface p-3">
    <strong>{title}</strong>
    <dl className="mb-0 mt-2 grid gap-1">
      {bankFields.map(([label, key]) => <div key={key} className="grid grid-cols-[minmax(100px,0.7fr)_1fr] gap-2">
        <dt className="text-admin-muted">{label}</dt><dd className="m-0 break-words">{bank[key] || "—"}</dd>
      </div>)}
    </dl>
  </div>;
}

function profileChangeSummary(changes) {
  const label = (path) => path.split(".").map((part) => part
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())).join(" · ");
  const value = (item) => item === null || item === undefined || item === ""
    ? "—"
    : typeof item === "boolean" ? (item ? "Yes" : "No") : String(item);
  return flattenChangedValues({}, changes).map((field) => `${label(field.key)}: ${value(field.after)}`).join("\n");
}

function PendingBankChanges() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setItems(await adminService.listVendorBankChangeRequests()); }
    catch (requestError) { setError(extractError(requestError, 'Could not load bank change requests.')); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const viewProof = async (item) => {
    const response = await adminService.getVendorBankChangeProof(item.vendorId, item.requestId);
    const blob = response.data instanceof Blob ? response.data : new Blob([response.data]);
    if (blob.type.includes('application/json')) {
      const signed = JSON.parse(await blob.text());
      if (!signed.url) throw new Error('The bank proof could not be opened.');
      window.open(signed.url, '_blank', 'noopener,noreferrer');
    } else {
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  };
  const decide = async (item, decision) => {
    const note = decision === 'reject' ? reason('Reason for rejecting this bank change') : undefined;
    if (decision === 'reject' && !note) return;
    try {
      await adminService.decideVendorBankChange(item.vendorId, item.requestId, decision, note);
      toast.success(decision === 'approve' ? 'Bank change approved and verified.' : 'Bank change rejected.');
      await load();
    } catch (requestError) { toast.error(extractError(requestError)); }
  };

  return <section className="min-w-0 border border-admin-border rounded-lg bg-admin-white p-4 shadow-[0_1px_2px_rgb(16_24_40_/_5%)]">
    <header className="mb-3 flex items-start justify-between gap-3">
      <div><h2 className="m-0 text-base font-semibold text-admin-ink">Bank account changes</h2><p className="mt-1 mb-0 text-[13px] text-admin-muted">Review submitted proof before switching payout details.</p></div>
      <button type="button" className="min-h-[34px] rounded-md border border-admin-border px-3 text-[13px] text-admin-text" onClick={load}>Refresh</button>
    </header>
    {loading ? <p className="text-[13px] text-admin-muted">Loading requests…</p>
      : error ? <p role="alert" className="text-[13px] text-admin-danger">{error}</p>
        : items.length === 0 ? <p className="text-[13px] text-admin-muted">No bank changes are awaiting review.</p>
          : <div className="grid gap-3">{items.map((item) => <article key={`${item.vendorId}-${item.requestId}`} className="rounded-lg border border-admin-border-muted p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><strong className="text-[14px] text-admin-ink">{item.businessName}</strong><p className="m-0 text-[12.5px] text-admin-muted">Submitted {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : 'recently'}</p></div>
              <div className="flex gap-2">
                <button type="button" className="rounded-md border border-admin-border px-3 py-1.5 text-[12.5px] text-admin-text" onClick={() => viewProof(item).catch((e) => toast.error(extractError(e)))}>View proof</button>
                <button type="button" className="rounded-md bg-admin-ink px-3 py-1.5 text-[12.5px] text-white" onClick={() => decide(item, 'approve')}>Verify &amp; approve</button>
                <button type="button" className="rounded-md border border-admin-danger-border bg-admin-danger-bg px-3 py-1.5 text-[12.5px] text-admin-danger" onClick={() => decide(item, 'reject')}>Reject</button>
              </div>
            </div>
            <div className="mt-3 grid gap-2 text-xs md:grid-cols-2">
              <BankDetails title="Current account" bank={item.oldBank} />
              <div><BankDetails title="Proposed account" bank={item.newBank} /><p className="mb-0 mt-2 text-admin-muted">{item.proofName || 'Proof uploaded'}</p></div>
            </div>
          </article>)}</div>}
  </section>;
}

export function VendorsPage() {
  const pendingProfileChange = async (row) => {
    const vendorId = row._id || row.id;
    const details = await adminService.getVendor(vendorId);
    const request = details?.vendor?.profileChangeRequests?.find((item) => item.status === 'pending');
    if (!request) {
      window.alert('There is no pending business profile change request.');
      return null;
    }
    return { vendorId, request };
  };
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
      return { view: { businessName: row.businessName, bankDetails: { accountHolderName: b.accountHolderName, bankName: b.bankName, branch: b.branch, accountNumber: b.accountNumber, ifsc: b.ifsc, upiId: b.upiId, pan: b.pan } } };
    } },
    { label: 'Approve profile changes', disabled: (row) => !row.profileChangePending, run: async (row) => {
      const pending = await pendingProfileChange(row);
      const summary = pending ? profileChangeSummary(pending.request.changes) : "";
      if (!pending || !window.confirm(`Review and approve these proposed business profile changes?\n\n${summary || "No changed fields were provided."}`)) return false;
      return adminService.decideVendorProfileChange(pending.vendorId, pending.request._id, 'approve');
    } },
    { label: 'Reject profile changes', tone: 'danger', disabled: (row) => !row.profileChangePending, run: async (row) => {
      const pending = await pendingProfileChange(row);
      if (!pending) return false;
      window.alert(`Proposed changes:\n\n${profileChangeSummary(pending.request.changes) || "No changed fields were provided."}`);
      const note = reason('Reason for rejecting profile changes');
      return note ? adminService.decideVendorProfileChange(pending.vendorId, pending.request._id, 'reject', note) : false;
    } },
    { label: 'Approve', confirm: true, disabled: (row) => !['pending', 'under_review', 'rejected'].includes(row.approvalStatus), run: (row) => adminService.approveVendor(row._id || row.id, row.kycStatus !== 'verified') },
    { label: 'Verify KYC', tone: 'success', confirm: true, disabled: (row) => row.kycStatus !== 'submitted', run: (row) => adminService.reviewVendorKyc(row._id || row.id, { status: 'verified' }) },
    { label: 'Reject KYC', tone: 'danger', confirm: true, disabled: (row) => row.kycStatus !== 'submitted', run: (row) => { const remarks = reason('Reason for rejecting KYC'); return remarks ? adminService.reviewVendorKyc(row._id || row.id, { status: 'rejected', remarks }) : false; } },
    { label: 'Reject', tone: 'danger', confirm: true, disabled: (row) => !['pending', 'under_review'].includes(row.approvalStatus), run: (row) => { const remarks = reason('Reason for rejecting vendor'); return remarks ? adminService.rejectVendor(row._id || row.id, remarks) : false; } },
    { label: 'Suspend', tone: 'danger', confirm: true, disabled: (row) => row.approvalStatus !== 'approved', run: (row) => { const note = reason('Reason for suspension'); return note ? adminService.suspendVendor(row._id || row.id, note) : false; } },
    { label: 'Reactivate', confirm: true, disabled: (row) => row.approvalStatus !== 'suspended', run: (row) => adminService.reactivateVendor(row._id || row.id) },
    { label: 'Commission', confirm: true, run: (row) => { const percent = Number(window.prompt('Enter custom commission percent (0–100)')); if (!Number.isFinite(percent) || percent < 0 || percent > 100) return false; return adminService.setVendorCommission(row._id || row.id, { mode: 'custom', percent }); } },
  ];
  return <div className="grid gap-4.5"><PendingBankChanges /><AdminResourcePage title="Vendors & KYC" subtitle="Review partner onboarding, verify KYC and manage marketplace access." fetcher={adminService.listVendors} filters={statusFilter(['pending', 'under_review', 'approved', 'suspended', 'rejected'])} columns={[{ key: 'businessName', label: 'Business' }, { key: 'ownerName', label: 'Owner' }, { key: 'businessEmail', label: 'Email' }, { key: 'businessMobile', label: 'Phone' }, { key: 'kycStatus', label: 'KYC status', status: true }, { key: 'approvalStatus', label: 'Status', status: true }, { key: 'profileChangePending', label: 'Profile changes', render: (row) => row.profileChangePending ? 'Awaiting review' : '—' }, { key: 'bankChangePending', label: 'Bank changes', render: (row) => row.bankChangePending ? 'Awaiting review' : '—' }, { key: 'createdAt', label: 'Joined', date: true }]} actions={actions} /></div>;
}