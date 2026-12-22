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
  return <section className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5">
    <div className="[&>div:first-child]:min-w-0 [&_[data-tw-admin-eyebrow]+h1]:mt-0 flex items-end justify-between gap-4 flex-wrap [&_h1]:m-0 [&_h1]:text-admin-ink [&_h1]:text-2xl [&_h1]:font-[650] [&_h1]:tracking-[-.35px] [&_h1]:leading-[1.25] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:max-w-[70ch] [&_p]:text-admin-muted [&_p]:text-[13px] max-[640px]:items-start max-[640px]:flex-col max-[640px]:gap-2.5"><div><span className="inline-flex items-center mb-[5px] text-admin-accent text-[10.5px] leading-[1.2] font-bold tracking-[.09em] uppercase" data-tw-admin-eyebrow="" >INSIGHTS</span><h1>Reports</h1><p>Review operational and financial performance using live platform data.</p></div><button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" onClick={downloadCsv} disabled={loadingDownload} data-tw-admin-button="" ><Download size={16} />{loadingDownload ? 'Preparing…' : 'Export CSV'}</button></div>
    <div className="[&_select]:h-[34px] [&_select]:py-0 [&_select]:px-2.5 [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:text-admin-text [&_select]:bg-admin-white [&_select]:text-[13px] [&_input]:h-[34px] [&_input]:py-0 [&_input]:px-2.5 [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:text-admin-text [&_input]:bg-admin-white [&_input]:text-[13px] [&_select:focus]:border-admin-ink [&_select:focus]:outline-none [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_input:focus]:border-admin-ink [&_input:focus]:outline-none [&_input:focus]:shadow-[0_0_0_3px_#142a431f] flex items-end gap-2.5 flex-wrap p-3.5 border border-admin-border rounded-lg bg-admin-white [&_label]:flex [&_label]:flex-col [&_label]:gap-[5px] [&_label]:text-admin-muted [&_label]:text-[12.5px] [&_label]:font-medium max-[640px]:items-stretch max-[640px]:flex-col max-[640px]:[&_select]:w-full max-[640px]:[&_input]:w-full"><label>Report type<select value={type} onChange={(e) => { setType(e.target.value); setRevision((value) => value + 1); }}>{reportTypes.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label><label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label><button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" onClick={() => setRevision((value) => value + 1)} data-tw-admin-button="" ><RefreshCw size={16} />Run report</button></div>
    <div className="flex items-center gap-2 text-admin-muted text-[12.5px] [&_svg]:text-admin-accent"><FileBarChart size={17} /> Reports are generated from the current backend records. Choose a period to narrow the results.</div>
    <AdminResourcePage key={`${type}-${revision}`} title={`${labelize(type)} report`} subtitle="Report rows returned by the reporting API." fetcher={fetcher} searchable={false} />
  </section>;
}
