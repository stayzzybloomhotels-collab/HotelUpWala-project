import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import VendorAuthPage from './VendorAuthPage.jsx';

vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => ({ login: vi.fn(), user: null }),
}));
vi.mock('../../services/authService.js', () => ({
  authApi: { verificationOptions: vi.fn(() => new Promise(() => {})) },
}));

const html = (mode) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <VendorAuthPage mode={mode} />
    </MemoryRouter>,
  );

describe('partner register page', () => {
  const page = html('register');
  it('no longer has account holder or owner name fields', () => {
    expect(page).not.toMatch(/account holder/i);
    expect(page).not.toMatch(/owner name/i);
  });
  it('goes straight from the short form to a single submit button', () => {
    expect(page).toMatch(/Hotel \/ property name/);
    expect(page).toMatch(/Register Your Hotel<\/button>/);
  });
});

describe('partner login page', () => {
  const page = html('login');
  it('uses the new partner login layout', () => {
    expect(page).toMatch(/Hotel Partner Login/);
    expect(page).toMatch(/Login to manage your hotel, bookings &amp; rates/);
    expect(page).toMatch(/Mobile Number \/ Email/);
    expect(page).toMatch(/Your Business\./);
    expect(page).toMatch(/aria-label="Show password"/);
    expect(page).toMatch(/Forgot Password\?/);
    expect(page).toMatch(/New Partner\?/);
  });
});