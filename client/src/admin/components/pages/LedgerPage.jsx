import { useCallback, useEffect, useState } from "react";
import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";

export function LedgerPage() {
  const [vendors, setVendors] = useState([]);
  const [vendorId, setVendorId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  useEffect(() => {
    adminService.listVendors({ page: 1, limit: 100 }).then((res) => setVendors(res?.data || [])).catch(() => {});
  }, []);
  const fetcher = useCallback((params) => {
    if (!selectedId) return Promise.resolve([]);
    return adminService.vendorLedger(selectedId, params);
  }, [selectedId]);
  return <section className="admin-page"><div className="admin-page-heading"><div><span className="admin-eyebrow">FINANCE</span><h1>Vendor ledger</h1><p>Inspect a vendor’s settlement and transaction history.</p></div></div><form className="admin-ledger-search" onSubmit={(e) => { e.preventDefault(); setSelectedId(vendorId.trim()); }}>{vendors.length > 0 ? <label>Select vendor<select value={vendorId} onChange={(e) => { setVendorId(e.target.value); setSelectedId(e.target.value); }}><option value="">Choose a vendor…</option>{vendors.map((v) => <option key={v.id || v._id} value={v.id || v._id}>{v.businessName} ({v.approvalStatus})</option>)}</select></label> : <label>Vendor ID<input required value={vendorId} onChange={(e) => setVendorId(e.target.value)} placeholder="Paste vendor record ID" /></label>}<button className="admin-button primary">Load ledger</button></form>{selectedId && <AdminResourcePage key={selectedId} title="Ledger entries" subtitle={`Ledger history for vendor ${selectedId}`} fetcher={fetcher} searchable={false} columns={[{ key: 'type', label: 'Entry' }, { key: 'description', label: 'Description' }, { key: 'grossAmount', label: 'Gross amount', currency: true }, { key: 'availableDelta', label: 'Available Δ', currency: true }, { key: 'pendingDelta', label: 'Pending Δ', currency: true }, { key: 'entryKey', label: 'Reference' }, { key: 'createdAt', label: 'Date', date: true }]} />}</section>;
}
