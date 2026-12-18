import { Link } from 'react-router-dom';
import { CheckCircle2, CircleDashed, CircleDot } from 'lucide-react';

/**
 * Honest status board for the modules in the admin brief.
 * "Available" links to a working page; "Partial" says what is missing; "Not available" means the
 * backend has no endpoint for it today, so no screen has been built (no placeholder data).
 */
const modules = [
  ['Partner management', [
    ['All partners, approvals, suspend / reactivate, commission override', 'available', '/admin/vendors'],
    ['Partner applications queue', 'partial', '/admin/vendors', 'Use the Status filter (pending, under review).'],
    ['KYC verification — view document, verify, reject with reason', 'available', '/admin/vendors'],
    ['Business profile page with PAN / GST / address', 'partial', '/admin/vendors', 'Row details show the saved profile; bank details open from the row menu on the Partners page.'],
    ['Request document resubmission', 'unavailable', null, 'No backend endpoint. Rejecting KYC with a reason is the closest action.'],
    ['DigiLocker verification', 'unavailable', null, 'No integration exists.'],
  ]],
  ['Property management', [
    ['Properties: approve, reject, suspend, reactivate, feature, publish / hide', 'available', '/admin/hotels'],
    ['Categories, property types, amenities, cities', 'available', '/admin/catalogue'],
    ['Room management across all properties', 'unavailable', null, 'Rooms are managed by partners; admin has inventory monitoring only.'],
    ['Request corrections on a property', 'unavailable', null, 'No backend endpoint. Reject with a reason instead.'],
  ]],
  ['Bookings & customers', [
    ['Bookings: cancel, approve / decline cancellation, manual refund', 'available', '/admin/bookings'],
    ['Customers: view, block, unblock', 'available', '/admin/customers'],
    ['Support messages and tickets', 'available', '/admin/inbox'],
    ['Date-range booking filter', 'unavailable', null, 'The bookings list API accepts from/to, but the shared table does not expose it yet.'],
  ]],
  ['Finance & payments', [
    ['Payments, refunds, reconcile, retry failed refund', 'available', '/admin/payments'],
    ['Vendor settlements (payouts): approve, reject, mark paid / failed', 'available', '/admin/payouts'],
    ['Vendor ledger', 'available', '/admin/ledger'],
    ['Commission: per-partner override and platform default', 'partial', '/admin/settings', 'Per-partner from Partners → Commission; default from Platform settings. No commission history screen.'],
    ['Invoices and statements', 'unavailable', null, 'No server-side invoice or statement endpoint for admin.'],
  ]],
  ['Inventory & distribution', [
    ['Inventory monitor (read-only)', 'available', '/admin/inventory'],
    ['OTA providers and channel connections', 'available', '/admin/ota'],
  ]],
  ['Marketing & content', [
    ['Coupons', 'available', '/admin/coupons'],
    ['Homepage sections, banners, CMS pages, FAQs', 'available', '/admin/homepage'],
    ['Review moderation', 'available', '/admin/reviews'],
    ['Broadcast announcements and newsletter', 'available', '/admin/inbox?tab=announcements'],
    ['Targeted campaigns', 'unavailable', null, 'Only broadcast announcements exist in the notification service.'],
  ]],
  ['Reports & analytics', [
    ['Bookings, revenue, commission, refunds and payouts reports with CSV export', 'available', '/admin/reports'],
    ['Occupancy, partner performance and customer analytics reports', 'unavailable', null, 'No aggregate endpoints. Inventory monitor shows sold % per room type.'],
    ['Property performance chart on the dashboard', 'unavailable', null, 'No aggregate endpoint for per-property revenue.'],
  ]],
  ['System', [
    ['Administrators: create, block, activate', 'available', '/admin/admins'],
    ['Roles and permissions editor', 'partial', '/admin/admins', 'Permissions are assigned when an admin is created; there is no separate roles screen.'],
    ['Activity log', 'available', '/admin/audit'],
    ['Platform, commission, tax and cancellation settings', 'available', '/admin/settings'],
    ['Global search across modules', 'unavailable', null, 'No cross-module search endpoint. Each table has its own search.'],
  ]],
];

const STATUS = {
  available: { label: 'Available', icon: CheckCircle2, cls: 'tone-good' },
  partial: { label: 'Partial', icon: CircleDot, cls: 'tone-warn' },
  unavailable: { label: 'Not available', icon: CircleDashed, cls: 'tone-neutral' },
};

export function CoveragePage() {
  return (
    <section className="admin-page">
      <div className="admin-page-heading">
        <div><h1>Module coverage</h1><p>What the admin panel can do today, measured against the redesign brief. Nothing marked “Not available” has a placeholder screen.</p></div>
      </div>
      <div className="admin-coverage">
        {modules.map(([group, items]) => (
          <section key={group} className="admin-panel admin-section">
            <header className="admin-section-head"><h2>{group}</h2></header>
            <ul className="admin-coverage-list">
              {items.map(([label, state, to, note]) => {
                const meta = STATUS[state];
                const Icon = meta.icon;
                return (
                  <li key={label}>
                    <span className={`admin-status ${meta.cls}`}><i /><Icon size={12} /> {meta.label}</span>
                    <div><strong>{to ? <Link to={to}>{label}</Link> : label}</strong>{note && <p>{note}</p>}</div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}
