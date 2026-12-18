import { useState } from 'react';
import AdminResourcePage from '../components/resources/AdminResourcePage.jsx';
import { adminService } from '../../../services/adminService.js';
import { inr } from '../../../utils/format.js';

const WINDOWS = [7, 14, 30, 60, 90];

export function InventoryMonitorPage() {
  const [days, setDays] = useState(30);
  const fetcher = (params) => adminService.inventoryOverview({ ...params, days });

  return (
    <div className="admin-page">
      <div className="admin-panel" style={{ marginBottom: 16, padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong>Monitoring window</strong>
        {WINDOWS.map((value) => (
          <button
            key={value}
            type="button"
            className={`admin-button ${days === value ? 'primary' : 'secondary'}`}
            onClick={() => setDays(value)}
          >
            Next {value} nights
          </button>
        ))}
        <small className="admin-muted">Read-only. Partners are the only ones who change inventory and rates.</small>
      </div>
      <AdminResourcePage
        key={days}
        title="Inventory monitor"
        subtitle="Room-type availability, pricing and anomalies across every property. Use search to find a property, partner or room type."
        fetcher={fetcher}
        filters={[{ key: 'status', label: 'View', options: [{ value: 'issues', label: 'Only rows with issues' }] }]}
        columns={[
          { key: 'hotelName', label: 'Property' },
          { key: 'city', label: 'City', muted: true },
          { key: 'vendorName', label: 'Partner', muted: true },
          { key: 'roomName', label: 'Room type' },
          { key: 'totalRooms', label: 'Rooms' },
          { key: 'bookedRoomNights', label: 'Booked nights' },
          { key: 'reservedRoomNights', label: 'Held nights' },
          { key: 'blockedRoomNights', label: 'Blocked nights' },
          { key: 'occupiedPercent', label: 'Sold %', render: (row) => `${row.occupiedPercent ?? 0}%` },
          { key: 'closedNights', label: 'Stop-sell nights' },
          { key: 'price', label: 'Rate (min–max)', render: (row) => (row.minPrice === row.maxPrice ? inr(row.minPrice) : `${inr(row.minPrice)} – ${inr(row.maxPrice)}`) },
          { key: 'lastChangedAt', label: 'Last change', date: true },
          { key: 'issues', label: 'Issues', render: (row) => (row.issues?.length ? row.issues.join(' · ') : 'None') },
        ]}
      />
    </div>
  );
}