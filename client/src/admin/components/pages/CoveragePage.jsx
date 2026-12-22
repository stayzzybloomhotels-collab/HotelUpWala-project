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
    <section className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5">
      <div className="[&>div:first-child]:min-w-0 [&_[data-tw-admin-eyebrow]+h1]:mt-0 flex items-end justify-between gap-4 flex-wrap [&_h1]:m-0 [&_h1]:text-admin-ink [&_h1]:text-2xl [&_h1]:font-[650] [&_h1]:tracking-[-.35px] [&_h1]:leading-[1.25] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:max-w-[70ch] [&_p]:text-admin-muted [&_p]:text-[13px] max-[640px]:items-start max-[640px]:flex-col max-[640px]:gap-2.5">
        <div><h1>Module coverage</h1><p>What the admin panel can do today, measured against the redesign brief. Nothing marked “Not available” has a placeholder screen.</p></div>
      </div>
      <div className="grid grid-cols-2 gap-4 items-start max-[1200px]:grid-cols-1">
        {modules.map(([group, items]) => (
          <section key={group} className="min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] pt-4 px-4.5 pb-3 [&_[data-tw-admin-table-wrap]]:my-0 [&_[data-tw-admin-table-wrap]]:-mx-4.5 [&_[data-tw-admin-table-wrap]]:w-[calc(100%_+_36px)]">
            <header className="flex items-center justify-between gap-3 mb-2.5 [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-sm [&_h2]:font-[650]"><h2>{group}</h2></header>
            <ul className="list-none m-0 p-0 [&_li]:grid [&_li]:grid-cols-[118px_1fr] [&_li]:gap-3 [&_li]:py-2.5 [&_li]:px-0 [&_li]:border-t [&_li]:border-admin-border-muted [&_li>[data-tw-admin-status]]:self-start [&_li>[data-tw-admin-status]]:justify-self-start [&_strong]:text-admin-ink [&_strong]:font-medium [&_a:hover]:text-admin-ink [&_a:hover]:underline [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:text-admin-muted [&_p]:text-[12.5px] max-[640px]:[&_li]:grid-cols-1 max-[640px]:[&_li]:gap-1.5">
              {items.map(([label, state, to, note]) => {
                const meta = STATUS[state];
                const Icon = meta.icon;
                return (
                  <li key={label}>
                    <span className={`inline-flex items-center gap-1.5 py-0.5 pr-[9px] pl-2 rounded-full text-admin-text-gray bg-admin-border-muted text-xs font-medium capitalize whitespace-nowrap [&>i]:w-1.5 [&>i]:h-1.5 [&>i]:flex-[0_0_6px] [&>i]:rounded-full [&>i]:bg-current [&.tone-good]:text-admin-success [&.tone-good]:bg-admin-success-bg [&.tone-warn]:text-admin-warning [&.tone-warn]:bg-admin-warning-bg [&.tone-bad]:text-admin-danger [&.tone-bad]:bg-admin-danger-bg [&.tone-info]:text-admin-purple [&.tone-info]:bg-admin-purple-bg ${meta.cls}`} data-tw-admin-status="" ><i /><Icon size={12} /> {meta.label}</span>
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
