import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { inr } from '../../utils/format.js';
import { Card, CardBody } from './shared.jsx';

const NAVY = '#244d70';
const ORANGE = '#f28a4b';
const COLORS = [NAVY, ORANGE, '#2e8b6e', '#7a67b8', '#c94f4f', '#9aa8b8'];
const tip = { border: '1px solid #e8edf3', borderRadius: 10, fontSize: 12 };
const center = { minHeight: 220, display: 'grid', placeItems: 'center', color: '#6b7a8d', textAlign: 'center' };

export function RevenueChart({ entries }) {
  const days = Object.values(entries.reduce((all, e) => {
    const day = all[e.date] || (all[e.date] = { date: e.date, gross: 0, net: 0 });
    day.gross += e.gross;
    day.net += e.net;
    return all;
  }, {}));
  if (!days.length) return <div style={center}>No transactions yet. Revenue will appear here.</div>;
  return (
    <>
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={days} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#edf1f5" vertical={false} />
          <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11 }} width={56}
            tickFormatter={(v) => (Math.abs(v) >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)} />
          <Tooltip formatter={(v) => inr(v)} contentStyle={tip} />
          <Area type="monotone" dataKey="gross" name="Gross booking" stroke={NAVY} strokeWidth={2} fill={NAVY} fillOpacity={0.12} dot />
          <Area type="monotone" dataKey="net" name="Net change" stroke={ORANGE} strokeWidth={2} fill={ORANGE} fillOpacity={0.18} dot />
        </AreaChart>
      </ResponsiveContainer>
      <small style={{ color: '#6b7a8d' }}>Latest 10 transactions. Navy: gross booking. Orange: net change.</small>
    </>
  );
}

function Donut({ title, data, empty }) {
  const rows = data.filter((d) => d.value > 0);
  const total = rows.reduce((sum, d) => sum + d.value, 0);
  return (
    <Card title={title} className="partner-dashboard-card">
      <CardBody>
        {!total ? <div style={center}>{empty}</div> : (
          <>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={rows} dataKey="value" nameKey="name" innerRadius={55} outerRadius={80} paddingAngle={2}>
                  {rows.map((d, i) => <Cell key={d.name} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={tip} />
              </PieChart>
            </ResponsiveContainer>
            {rows.map((d, i) => (
              <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '4px 0' }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: COLORS[i % COLORS.length] }} />
                <span style={{ flex: 1, textTransform: 'capitalize' }}>{d.name}</span>
                <b>{d.value}</b>
              </div>
            ))}
          </>
        )}
      </CardBody>
    </Card>
  );
}

const countBy = (items, key) => Object.entries(items.reduce((all, item) => {
  const name = String(key(item) || 'unknown').replace(/_/g, ' ');
  all[name] = (all[name] || 0) + 1;
  return all;
}, {})).map(([name, value]) => ({ name, value }));

export function InsightCharts({ data, hotels, bookings }) {
  const total = Number(data.totalRoomsToday || 0);
  const free = Number(data.availableRoomsToday || 0);
  return (
    <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, margin: '16px 0' }}>
      <Donut title="Rooms today" empty="No room data for today."
        data={[{ name: 'Not available', value: Math.max(total - free, 0) }, { name: 'Available', value: free }]} />
      <Donut title="Recent booking status" empty="No bookings yet."
        data={countBy(bookings, (b) => b.bookingStatus)} />
      <Donut title="Property status" empty="No properties to show."
        data={countBy(hotels, (h) => (h.approvalStatus === 'approved' && !h.isActive ? 'inactive' : h.approvalStatus))} />
    </section>
  );
}