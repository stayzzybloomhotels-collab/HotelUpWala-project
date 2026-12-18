import { useCallback, useState } from 'react';
import { Download, FileBarChart, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminService } from '../../../services/adminService.js';
import AdminResourcePage from '../components/resources/AdminResourcePage.jsx';
import { extractError, toISODate } from '../../../utils/format.js';
import { getRows, labelize } from '../utils/adminUtils.js';

const reportTypes = [
  ['bookings', 'Bookings'], ['revenue', 'Revenue'], ['commission', 'Commission'], ['refunds', 'Refunds'], ['payouts', 'Payouts'],
];

export default function AdminReportsPage() {
  const [type, setType] = useState('bookings');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [revision, setRevision] = useState(0);
  const [loadingDownload, setLoadingDownload] = useState(false);
  const fetcher = useCallback(async () => {
    const params = {};
    if (from) params.from = toISODate(from);
    if (to) params.to = toISODate(to);
    const result = await adminService.getReport(type, params);
    if (Array.isArray(result) || getRows(result).length || Array.isArray(result?.rows)) return result;
    return result && typeof result === 'object' ? [result] : [];
  }, [type, from, to]);
  async function downloadCsv() {
    setLoadingDownload(true);
    try {
      const params = {};
      if (from) params.from = toISODate(from);
      if (to) params.to = toISODate(to);
      const response = await adminService.downloadReportCsv(type, params);
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `hotelupwala-${type}-report.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractError(err, 'Could not download report.'));
    } finally { setLoadingDownload(false); }
  }
  return <section className="admin-page">
    <div className="admin-page-heading"><div><span className="admin-eyebrow">INSIGHTS</span><h1>Reports</h1><p>Review operational and financial performance using live platform data.</p></div><button className="admin-button secondary" onClick={downloadCsv} disabled={loadingDownload}><Download size={16} />{loadingDownload ? 'Preparing…' : 'Export CSV'}</button></div>
    <div className="admin-report-controls"><label>Report type<select value={type} onChange={(e) => { setType(e.target.value); setRevision((value) => value + 1); }}>{reportTypes.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label><label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label><button className="admin-button primary" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={16} />Run report</button></div>
    <div className="admin-report-note"><FileBarChart size={17} /> Reports are generated from the current backend records. Choose a period to narrow the results.</div>
    <AdminResourcePage key={`${type}-${revision}`} title={`${labelize(type)} report`} subtitle="Report rows returned by the reporting API." fetcher={fetcher} searchable={false} />
  </section>;
}
