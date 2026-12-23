import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router-dom';
import AdminRoutes from '../admin/components/routes/AdminRoutes.jsx';
import CustomerRoutes from '../customer/routes/CustomerRoutes.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import VendorAuthPage from '../vendor/pages/VendorAuthPage.jsx';

const routes = [
  ...AdminRoutes,
  ...CustomerRoutes,
  { path: '*', element: <NotFoundPage /> },
];

function matchedLeaf(pathname) {
  const matches = matchRoutes(routes, pathname);
  return matches?.[matches.length - 1]?.route;
}

describe('application routes', () => {
  it.each([
    ['/admin/login', '/admin/login'],
    ['/hotels/a-hotel', 'hotels/:idOrSlug'],
  ])('matches %s to its intended route', (pathname, expectedPath) => {
    expect(matchedLeaf(pathname)?.path).toBe(expectedPath);
  });

  it('serves the vendor registration page without exposing vendor login', () => {
    const registrationRoute = matchedLeaf('/vendor/register');
    expect(registrationRoute?.path).toBe('/vendor/register');
    expect(registrationRoute?.element.type).toBe(VendorAuthPage);
    expect(registrationRoute?.element.props.mode).toBe('register');
    expect(matchedLeaf('/vendor/login')?.element.type).toBe(NotFoundPage);
  });

  it('uses the not-found page only for unmatched paths', () => {
    expect(matchedLeaf('/not-a-route')?.element.type).toBe(NotFoundPage);
  });
});
