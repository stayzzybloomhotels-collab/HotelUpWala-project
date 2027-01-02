import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router-dom';
import NotFoundPage from '../../app/NotFoundPage.jsx';
import VendorRoutes from './VendorRoutes.jsx';

const routes = [...VendorRoutes, { path: '*', element: <NotFoundPage /> }];

function matchedLeaf(pathname) {
  const matches = matchRoutes(routes, pathname);
  return matches?.[matches.length - 1]?.route;
}

describe('vendor portal routes', () => {
  it.each([
    ['/vendor/login', '/vendor/login'],
    ['/vendor/register', '/vendor/register'],
    ['/vendor/dashboard', 'dashboard'],
    ['/vendor/analytics', 'analytics'],
    ['/vendor/account-settings', 'account-settings'],
    ['/vendor/hotels', 'hotels'],
    ['/vendor/properties', 'properties'],
    ['/vendor/properties/new', 'properties/new'],
    ['/vendor/properties/abc123/edit', 'properties/:hotelId/edit'],
    ['/vendor/properties/abc123', 'properties/:hotelId'],
    ['/vendor/rooms', 'rooms'],
    ['/vendor/inventory', 'inventory'],
    ['/vendor/bulk-update', 'bulk-update'],
    ['/vendor/stop-sell', 'stop-sell'],
    ['/vendor/bookings', 'bookings'],
    ['/vendor/bookings/b1', 'bookings/:bookingId'],
    ['/vendor/upcoming-bookings', 'upcoming-bookings'],
    ['/vendor/cancelled-bookings', 'cancelled-bookings'],
    ['/vendor/check-in', 'check-in'],
    ['/vendor/check-out', 'check-out'],
    ['/vendor/guest-management', 'guest-management'],
    ['/vendor/earnings', 'earnings'],
    ['/vendor/booking-transactions', 'booking-transactions'],
    ['/vendor/settlements', 'settlements'],
    ['/vendor/invoices-statements', 'invoices-statements'],
    ['/vendor/commission-details', 'commission-details'],
    ['/vendor/help-centre', 'help-centre'],
    ['/vendor/support/t1', 'support/:ticketId'],
    ['/vendor/profile', 'profile'],
    ['/vendor/staff-management', 'staff-management'],
    ['/vendor/roles-permissions', 'roles-permissions'],
    ['/vendor/promotions', 'promotions'],
    ['/vendor/modules/room-types', 'modules/:moduleKey'],
    ['/vendor/modules/staff-management', 'modules/:moduleKey'],
  ])('matches %s to its intended route', (pathname, expectedPath) => {
    expect(matchedLeaf(pathname)?.path).toBe(expectedPath);
  });

  it('redirects the protected vendor root to the dashboard route', () => {
    const rootRoute = matchedLeaf('/vendor');
    expect(rootRoute?.index).toBe(true);
    expect(rootRoute?.element.props.to).toBe('/vendor/dashboard');
  });

  it('routes legacy duplicate sections through their redirect routes', () => {
    expect(matchedLeaf('/vendor/roles-permissions')?.element.type.name).toBe('VendorRedirect');
    expect(matchedLeaf('/vendor/rooms')?.element.type.name).toBe('VendorRedirect');
    expect(matchedLeaf('/vendor/inventory')?.element.type.name).toBe('InventoryRoute');
  });

  it('returns not found for paths outside the vendor route tree', () => {
    expect(matchedLeaf('/not-a-vendor-route')?.element.type).toBe(NotFoundPage);
  });
});
