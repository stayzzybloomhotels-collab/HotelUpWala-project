import { useState } from 'react';
import AdminResourcePage from '../components/resources/AdminResourcePage.jsx';
import { adminService } from '../../../services/adminService.js';
import { inr } from '../../../utils/format.js';

const WINDOWS = [7, 14, 30, 60, 90];

export function InventoryMonitorPage() {
  const [days, setDays] = useState(30);
  const fetcher = (params) => adminService.inventoryOverview({ ...params, days });

  return (
    <div className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5">
      <div className="min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] mb-4 p-4 flex gap-3 items-center flex-wrap">
        <strong>Monitoring window</strong>
        {WINDOWS.map((value) => (
          <button
            key={value}
            type="button"
            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] ${days === value ? 'primary' : 'secondary'}`}
            onClick={() => setDays(value)}
           data-tw-admin-button="" >
            Next {value} nights
          </button>
        ))}
        <small className="text-admin-muted">Read-only. Partners are the only ones who change inventory and rates.</small>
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