import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays, CircleDollarSign, CircleHelp, KeyRound, LifeBuoy, MessageSquareText,
  PackageOpen, Search, UsersRound, Building2,
} from 'lucide-react';
import { Card, CardBody, Empty, PageHeader, useWithProperty } from '../components/shared.jsx';

// Every answer below describes behaviour that exists in this portal today.
const topics = [
  {
    id: 'properties',
    title: 'Properties & approval',
    icon: Building2,
    links: [{ to: '/vendor/properties', label: 'My Properties' }, { to: '/vendor/profile', label: 'Business Profile' }],
    questions: [
      {
        q: 'How do I get my property approved?',
        a: 'Complete your Business Profile and KYC, then add your property. Before you submit it for review it needs a description of at least 50 characters, at least 3 photos, one active room type and map coordinates. The checklist on the property page shows what is still missing.',
      },
      {
        q: 'Why can’t I add a property yet?',
        a: 'Adding properties opens once your KYC is verified and your partner account is approved. Until then you can finish your Business Profile from the onboarding page.',
      },
      {
        q: 'What if my property was rejected?',
        a: 'Open the property: the review feedback is shown on the page. Update the details, then use “Submit for review” again.',
      },
      {
        q: 'How do I pause a property without deleting it?',
        a: 'In My Properties use Pause. A paused property can be activated again at any time, whereas deleting cannot be undone.',
      },
    ],
  },
  {
    id: 'bookings',
    title: 'Bookings & front desk',
    icon: CalendarDays,
    links: [{ to: '/vendor/bookings', label: 'All Bookings' }, { to: '/vendor/check-in', label: 'Check-in' }, { to: '/vendor/check-out', label: 'Check-out' }],
    questions: [
      {
        q: 'How do I accept or reject a booking request?',
        a: 'Open the booking from All Bookings. Pending reservations show Accept and Reject; rejecting asks you for a reason.',
      },
      {
        q: 'How do I check a guest in or out?',
        a: 'Use the Check-in or Check-out pages for today’s arrivals and departures. A guest can be checked in on or after the arrival date, and must be checked in before they can be checked out.',
      },
      {
        q: 'What happens when I mark a no-show?',
        a: 'The booking is cancelled and this cannot be undone, so you are asked to confirm first.',
      },
      {
        q: 'Why can’t I see the guest’s contact details?',
        a: 'Guest name and contact details are revealed only after the booking is paid. Until then the booking shows that the details are locked.',
      },
    ],
  },
  {
    id: 'inventory',
    title: 'Inventory & rates',
    icon: PackageOpen,
    links: [{ to: '/vendor/inventory', label: 'Inventory Calendar' }, { to: '/vendor/modules/room-types', label: 'Room Types & Rooms' }],
    questions: [
      {
        q: 'How do I change rates or availability?',
        a: 'Open Inventory Calendar, choose a property and room type, then select a date. Set the nightly price, total rooms or open/closed status for a date range and save.',
      },
      {
        q: 'How do I close dates or block rooms for maintenance?',
        a: 'In the editor choose a date range, then either close the dates for booking or block a number of rooms (leave the number empty to block all available rooms). Release blocks puts them back on sale.',
      },
      {
        q: 'Why were some dates not updated?',
        a: 'Dates that already have reservations cannot be changed. You will see how many dates were updated and how many were skipped. Past dates cannot be edited.',
      },
    ],
  },
  {
    id: 'payments',
    title: 'Earnings & payouts',
    icon: CircleDollarSign,
    links: [{ to: '/vendor/earnings', label: 'Earnings Overview' }, { to: '/vendor/settlements', label: 'Settlements' }, { to: '/vendor/invoices-statements', label: 'Statements' }],
    questions: [
      {
        q: 'How do I request a payout?',
        a: 'Go to Earnings Overview and use Request a payout. It needs an approved account, verified KYC and saved bank details. The server checks your available balance and the minimum amount.',
      },
      {
        q: 'Can I cancel a payout request?',
        a: 'Yes, while its status is still “requested”. Use Cancel request next to it in Recent payouts.',
      },
      {
        q: 'Where can I download my statement?',
        a: 'Open Invoices & Statements and choose Download CSV, or use Download statement on Earnings Overview.',
      },
      {
        q: 'Where do I see the commission on a booking?',
        a: 'Commission Details lists the gross amount, platform commission and your net change for every booking ledger entry. The booking page also shows commission once it is available.',
      },
    ],
  },
  {
    id: 'team',
    title: 'Account & team',
    icon: UsersRound,
    links: [{ to: '/vendor/staff-management', label: 'Staff Management' }, { to: '/vendor/account-settings', label: 'Account Settings' }],
    questions: [
      {
        q: 'How do I give a team member access?',
        a: 'In Staff Management choose Add staff, set a temporary password, then tick the permissions and the properties they may work with. You can edit their access later.',
      },
      {
        q: 'What happens when I remove a staff member?',
        a: 'Their account is blocked and they can no longer sign in to the partner portal.',
      },
      {
        q: 'How do I change my password?',
        a: 'Open Account Settings and use Change password. Your new password must be at least 8 characters.',
      },
    ],
  },
];

export default function HelpCentrePage() {
  const scoped = useWithProperty();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();

  const visibleTopics = useMemo(() => topics
    .map((topic) => ({
      ...topic,
      questions: needle
        ? topic.questions.filter((item) => `${item.q} ${item.a} ${topic.title}`.toLowerCase().includes(needle))
        : topic.questions,
    }))
    .filter((topic) => topic.questions.length > 0), [needle]);

  return (
    <>
      <PageHeader
        eyebrow="Help & support"
        title="Help Centre"
        description="Quick answers about running your properties on HotelUpWala."
        actions={<Link className="v-btn" to={scoped('/vendor/support')}><MessageSquareText size={15} /> Contact support</Link>}
      />

      <Card>
        <CardBody>
          <label className="v-field" style={{ margin: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Search size={14} /> Search help topics</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try “payout”, “check-in” or “photos”"
              maxLength={80}
            />
          </label>
        </CardBody>
      </Card>

      <div className="v-grid-two" style={{ marginTop: 16 }}>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          {visibleTopics.length === 0 ? (
            <Card>
              <Empty
                icon={CircleHelp}
                title="No matching help topics"
                description="Try a different word, or raise a support request and our partner team will help."
                action={<Link className="v-btn" to={scoped('/vendor/support')}>Create a support ticket</Link>}
              />
            </Card>
          ) : visibleTopics.map((topic) => {
            const Icon = topic.icon;
            return (
              <Card key={topic.id} title={topic.title} action={<span className="v-stat-icon"><Icon size={16} /></span>}>
                <CardBody>
                  <div style={{ display: 'grid', gap: 4 }}>
                    {topic.questions.map((item) => (
                      <details key={item.q} open={Boolean(needle)} style={{ borderBottom: '1px solid #edf1f4', padding: '10px 0' }}>
                        <summary style={{ cursor: 'pointer', color: '#26394d', fontSize: 12.5, fontWeight: 600 }}>{item.q}</summary>
                        <p style={{ margin: '8px 0 0', color: '#637286', fontSize: 12, lineHeight: 1.65 }}>{item.a}</p>
                      </details>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                    {topic.links.map((link) => (
                      <Link key={link.to} className="v-btn secondary small" to={scoped(link.to)}>{link.label}</Link>
                    ))}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>

        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <Card title="Still need help?">
            <CardBody>
              <p style={{ margin: '0 0 14px', color: '#637286', fontSize: 12, lineHeight: 1.65 }}>
                Raise a request and the partner team will reply in the conversation. You can follow every request under Support Tickets.
              </p>
              <div style={{ display: 'grid', gap: 10 }}>
                <Link className="v-btn" to={scoped('/vendor/support')}><LifeBuoy size={15} /> Create a support ticket</Link>
                <Link className="v-btn secondary" to={scoped('/vendor/support?view=tickets')}><MessageSquareText size={15} /> View my tickets</Link>
              </div>
            </CardBody>
          </Card>
          <Card title="Account tools">
            <CardBody>
              <div style={{ display: 'grid', gap: 10 }}>
                <Link className="v-btn secondary" to="/vendor/account-settings"><KeyRound size={15} /> Change password</Link>
                <Link className="v-btn secondary" to="/vendor/profile"><Building2 size={15} /> Business profile &amp; KYC</Link>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
