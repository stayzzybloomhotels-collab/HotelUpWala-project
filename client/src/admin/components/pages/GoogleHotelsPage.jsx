import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import StatusPill from '../components/ui/StatusPill.jsx';
import { AdminEmpty, AdminError, AdminLoading } from '../components/ui/AdminStates.jsx';
import { adminService } from '../../../services/adminService.js';
import { extractError, inr } from '../../../utils/format.js';

const TABS = [
  ['overview', 'Overview'], ['account', 'Google account & connectivity'], ['properties', 'Property mapping'], ['rooms', 'Room & rate mapping'],
  ['sync', 'Price & availability sync'], ['history', 'Sync history'], ['errors', 'Error logs'], ['settings', 'Integration settings'],
];
const card = 'border border-admin-border rounded-lg bg-admin-white p-4 flex flex-col gap-3 min-w-0';
const btn = 'min-h-[34px] px-3 rounded-md border border-admin-border bg-admin-white text-admin-text cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const primary = 'min-h-[34px] px-3 rounded-md border border-admin-ink bg-admin-ink text-admin-white cursor-pointer disabled:opacity-50';
const input = 'min-h-[34px] px-2 rounded-md border border-admin-border bg-admin-white text-admin-ink';

function useLoad(fn, deps) {
  const [state, setState] = useState({ loading: true });
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    fn().then((data) => setState({ data })).catch((e) => setState({ error: extractError(e, 'Request failed') }));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}
const Gate = ({ q, children }) => (q.error ? <AdminError message={q.error} onRetry={q.reload} /> : !q.data ? <AdminLoading /> : children(q.data));
const run = async (promise, message, after) => {
  try { await promise; toast.success(message); after?.(); } catch (e) { toast.error(extractError(e, 'Action failed')); }
};
const Table = ({ head, rows }) => (rows.length ? (
  <div className="overflow-x-auto"><table className="w-full border-collapse [&_th]:text-left [&_th]:p-2 [&_td]:p-2 [&_td]:border-t [&_td]:border-admin-border [&_td]:align-top">
    <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(([key, cells]) => <tr key={key}>{cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
  </table></div>
) : <AdminEmpty />);
const Pager = ({ meta, setPage }) => (meta?.totalPages > 1 ? (
  <div className="flex gap-2 items-center justify-end">
    <button type="button" className={btn} disabled={meta.page <= 1} onClick={() => setPage(meta.page - 1)}>Previous</button>
    <span>Page {meta.page} of {meta.totalPages}</span>
    <button type="button" className={btn} disabled={meta.page >= meta.totalPages} onClick={() => setPage(meta.page + 1)}>Next</button>
  </div>
) : null);

function Overview({ full }) {
  const q = useLoad(adminService.googleOverview, []);
  return <Gate q={q}>{(d) => (
    <div className={card}>
      <div className="flex gap-2 items-center"><strong>Current status</strong><StatusPill value={d.status} /></div>
      <p className="m-0 text-admin-muted">No data is being sent to Google. The live connector is not built yet; it needs Google partner approval and certification.</p>
      {full ? (
        <Table head={['Requirement', 'State']} rows={[
          ['approval', ['Connectivity partner approval (recorded by admin)', <StatusPill key="a" value={d.partnerApproval} />]],
          ['account', ['Hotel Center account ID', d.hotelCenterAccountId || 'Missing']],
          ['key', ['GOOGLE_HOTELS_PARTNER_KEY on server', d.partnerKeyConfigured ? 'Set' : 'Missing']],
          ['connector', ['ARI connector and Google certification', 'Pending']],
        ]} />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Object.entries({ Hotels: d.counts.total, Eligible: d.counts.eligible, Ineligible: d.counts.ineligible, Mapped: d.counts.mapped, 'Eligible, unmapped': d.counts.unmapped, 'Failed checks': d.counts.failedRuns }).map(([k, v]) => (
            <div key={k} className="border border-admin-border rounded-md p-3"><div className="text-admin-muted">{k}</div><strong className="text-xl">{v}</strong></div>
          ))}
        </div>
      )}
    </div>
  )}</Gate>;
}

function Settings() {
  const q = useLoad(adminService.googleOverview, []);
  return <Gate q={q}>{(d) => <SettingsForm initial={d} reload={q.reload} />}</Gate>;
}
function SettingsForm({ initial, reload }) {
  const [form, setForm] = useState({ enabled: initial.enabled, hotelCenterAccountId: initial.hotelCenterAccountId, partnerApproval: initial.partnerApproval, approvalReference: initial.approvalReference });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <form className={`${card} max-w-xl`} onSubmit={(e) => { e.preventDefault(); run(adminService.googleSaveSettings(form), 'Settings saved', reload); }}>
      <div className="flex gap-2">Status <StatusPill value={initial.status} /></div>
      <label className="flex gap-2"><input type="checkbox" checked={form.enabled} onChange={set('enabled')} /> Integration enabled</label>
      <label className="flex flex-col gap-1">Hotel Center account ID<input className={input} value={form.hotelCenterAccountId} onChange={set('hotelCenterAccountId')} /></label>
      <label className="flex flex-col gap-1">Google partner approval
        <select className={input} value={form.partnerApproval} onChange={set('partnerApproval')}>
          <option value="not_applied">Not applied</option><option value="pending">Applied, pending</option><option value="approved">Approved by Google</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">Approval email / case reference<input className={input} value={form.approvalReference} onChange={set('approvalReference')} /></label>
      <small className="text-admin-muted">Secrets are never entered here. Set them as server environment variables. “Live” cannot be selected.</small>
      <button type="submit" className={primary}>Save</button>
    </form>
  );
}

function Properties({ mode }) {
  const [filter, setFilter] = useState(mode === 'properties' ? 'all' : 'mapped');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const q = useLoad(() => adminService.googleProperties({ filter, page, limit: 20 }), [filter, page]);
  const done = () => { setOpen(null); q.reload(); };
  return (
    <div className={card}>
      {mode === 'properties' && (
        <select className={`${input} self-start`} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          {['all', 'eligible', 'ineligible', 'mapped', 'unmapped'].map((f) => <option key={f}>{f}</option>)}
        </select>
      )}
      <Gate q={q}>{({ data, meta }) => (
        <>
          <Table head={['Property', 'Eligibility', 'Google Hotel ID', 'Actions']} rows={data.map((h) => [h.hotelId, [
            <><strong>{h.hotelName}</strong><div className="text-admin-muted">{h.city}</div></>,
            h.eligible ? <StatusPill value="approved" /> : <span className="text-admin-danger">{h.reasons.join(' · ')}</span>,
            h.googleHotelId || 'Not mapped',
            <div className="flex gap-2 flex-wrap">
              {mode === 'properties' && !h.mapped && <button type="button" className={btn} disabled={!h.eligible} onClick={() => run(adminService.googleSaveMapping(h.hotelId, {}), 'Mapped', done)}>Map</button>}
              {mode === 'properties' && h.mapped && <button type="button" className={btn} onClick={() => window.confirm('Remove this mapping?') && run(adminService.googleRemoveMapping(h.hotelId), 'Removed', done)}>Unmap</button>}
              {mode !== 'properties' && <button type="button" className={btn} onClick={() => setOpen(h)}>{mode === 'rooms' ? 'Edit rooms' : 'Preview rates'}</button>}
              <a className={btn} href={h.landingUrl} target="_blank" rel="noreferrer">Landing page</a>
            </div>,
          ]])} />
          <Pager meta={meta} setPage={setPage} />
        </>
      )}</Gate>
      {open && mode === 'rooms' && <RoomEditor key={open.hotelId} hotel={open} done={done} />}
      {open && mode === 'sync' && <AriPreview key={open.hotelId} hotel={open} />}
    </div>
  );
}

function RoomEditor({ hotel, done }) {
  const [rooms, setRooms] = useState(() => hotel.rooms.map((r) => ({ ...r, googleRoomId: r.googleRoomId || r.roomId, ratePlanId: r.ratePlanId || `${r.roomId}-${r.mealPlan}` })));
  const change = (i, k, v) => setRooms(rooms.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (
    <div className={card}>
      <strong>{hotel.hotelName}: rooms & rate plans</strong>
      <Table head={['Room', 'Meal plan', 'Google room ID', 'Rate plan ID']} rows={rooms.map((r, i) => [r.roomId, [
        r.roomName, r.mealPlan,
        <input className={input} value={r.googleRoomId} onChange={(e) => change(i, 'googleRoomId', e.target.value)} />,
        <input className={input} value={r.ratePlanId} onChange={(e) => change(i, 'ratePlanId', e.target.value)} />,
      ]])} />
      <button type="button" className={`${primary} self-start`} onClick={() => run(adminService.googleSaveMapping(hotel.hotelId, { rooms: rooms.map(({ roomId, googleRoomId, ratePlanId }) => ({ roomId, googleRoomId, ratePlanId })) }), 'Room mapping saved', done)}>Save room mapping</button>
    </div>
  );
}

function AriPreview({ hotel }) {
  const q = useLoad(() => adminService.googleAri(hotel.hotelId), [hotel.hotelId]);
  return <Gate q={q}>{(d) => (
    <div className={card}>
      <strong>{d.hotelName}: next 30 nights (preview only)</strong>
      <a href={d.sampleLandingUrl} target="_blank" rel="noreferrer">Test booking landing URL</a>
      {d.rooms.map((room) => (
        <details key={room.roomId}><summary>{room.roomName}</summary>
          <Table head={['Date', 'State', 'Rooms', 'Rate', 'With tax', 'Min nights']} rows={room.days.map((x) => [x.date, [x.date, x.state.replace('_', ' '), x.available, x.price ? inr(x.price) : '—', x.priceWithTax ? inr(x.priceWithTax) : '—', x.minNights || '—']])} />
        </details>
      ))}
    </div>
  )}</Gate>;
}

function Logs({ status }) {
  const [page, setPage] = useState(1);
  const q = useLoad(() => adminService.googleLogs({ page, limit: 20, status }), [page, status]);
  return (
    <div className={card}>
      <Gate q={q}>{({ data, meta }) => (
        <>
          <Table head={['Time', 'Hotel', 'Type', 'Result', 'Open nights', 'Errors']} rows={data.map((l) => [l._id, [
            new Date(l.createdAt).toLocaleString('en-IN'), l.hotelId?.hotelName || '—', l.type.replace('_', ' '),
            <StatusPill value={l.status === 'passed' ? 'completed' : 'failed'} />, `${l.availableNights}/${l.nights}`, l.errorMessages.join(' · ') || 'None',
          ]])} />
          <Pager meta={meta} setPage={setPage} />
        </>
      )}</Gate>
    </div>
  );
}

export function GoogleHotelsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const [busy, setBusy] = useState(false);
  const dryRun = async () => {
    setBusy(true);
    await run(adminService.googleDryRun(), 'Readiness check finished. See Sync history. Nothing was sent to Google.');
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-4 min-w-0">
      <h1 className="m-0 text-xl text-admin-ink">Google Hotels integration</h1>
      <div className="flex gap-2 flex-wrap">
        {TABS.map(([id, label]) => <button type="button" key={id} className={tab === id ? primary : btn} onClick={() => setParams({ tab: id })}>{label}</button>)}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'account' && <Overview full />}
      {['properties', 'rooms'].includes(tab) && <Properties key={tab} mode={tab} />}
      {tab === 'sync' && (
        <>
          <button type="button" className={`${primary} self-start`} disabled={busy} onClick={dryRun}>{busy ? 'Checking…' : 'Run readiness check (dry run)'}</button>
          <Properties key="sync" mode="sync" />
        </>
      )}
      {tab === 'history' && <Logs key="all" />}
      {tab === 'errors' && <Logs key="failed" status="failed" />}
      {tab === 'settings' && <Settings />}
    </div>
  );
}